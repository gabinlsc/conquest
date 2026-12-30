'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AttackResult,
  AttackStartResponse,
  ChoiceGameId,
  ChoiceParams,
  City,
  MemoryParams,
  MiniGameId,
  QuizParams,
  ReflexParams,
  Supply,
} from '@conquest/shared';
import { CHOICE_GAME_IDS, CHOICE_RULES, QUIZ } from '@conquest/shared';
import { ApiError, startAttack, submitAttack } from '@/lib/api';
import { refreshProgress } from '@/lib/progress';
import { sfx } from '@/lib/sound';
import { useAuth } from './AuthProvider';
import { ChoiceGame } from './ChoiceGame';
import { MemoryGame } from './MemoryGame';
import { QuizGame } from './QuizGame';
import { ReflexGame } from './ReflexGame';
import { General, Hoist, Seal } from './Pieces';
import { TRIALS } from './Trials';

type Choice = MiniGameId | 'random';

type Phase =
  | { kind: 'choose' }
  | { kind: 'starting' }
  | { kind: 'playing'; attack: AttackStartResponse }
  | { kind: 'submitting' }
  | { kind: 'result'; result: AttackResult }
  | { kind: 'error'; message: string };

const GAME_ORDER: MiniGameId[] = [
  'reflex',
  'quiz',
  'memory',
  'flags',
  'math',
  'colors',
  'compass',
  'count',
];
const isChoice = (id: MiniGameId): id is ChoiceGameId =>
  (CHOICE_GAME_IDS as readonly string[]).includes(id);

function EffectLine({
  result,
  cityName,
  color,
}: {
  result: AttackResult;
  cityName: string;
  color: string;
}) {
  const fx = result.effect;
  if (!fx) {
    return (
      <p className="outcome">
        Score enregistré : l’effet sur la carte sera appliqué dès que le monde sera de nouveau
        disponible.
      </p>
    );
  }
  if (fx.captured) {
    return (
      <div className="taken">
        <b>{cityName} est à toi !</b>
        <p>+{fx.gain} d’influence</p>
        <Hoist color={color} />
      </div>
    );
  }
  if (fx.defended) {
    return (
      <p className="outcome outcome-held">
        <b>Défense renforcée : +{fx.gain}</b>
        <br />
        Ta faction tient la ville avec {fx.ownerInfluence} d’influence.
      </p>
    );
  }
  return (
    <p className="outcome">
      <b>+{fx.gain} d’influence</b>
      <br />
      L’occupant en a {fx.ownerInfluence} : dépasse-le pour prendre la ville.
      {fx.shielded ? ' Elle vient de tomber, elle est protégée pour l’instant.' : ''}
    </p>
  );
}

/** XP gagnée et effet du ravitaillement sur l'influence de cette partie. */
function RewardLine({ result, supply }: { result: AttackResult; supply: Supply | null }) {
  const penalty = supply && supply.factor < 1;
  if (!result.xp && !penalty) return null;
  return (
    <div>
      {!!result.xp && (
        <p>
          <b>+{result.xp} XP</b>
        </p>
      )}
      {penalty && (
        <p>Trop loin de tes villes : influence {supply.factor === 0.5 ? '÷ 2' : '÷ 4'}.</p>
      )}
    </div>
  );
}

/** Détail de la partie, propre à chaque épreuve (les statistiques viennent du serveur). */
function GameStats({ result }: { result: AttackResult }) {
  const s = result.stats;
  if (result.minigame === 'quiz' || isChoice(result.minigame)) {
    const total = isChoice(result.minigame)
      ? CHOICE_RULES[result.minigame].questions
      : QUIZ.questions;
    const answered = total - (s['unanswered'] ?? 0);
    const mask = s['mask'] ?? 0;
    const seconds = ((s['avgAnswerMs'] ?? 0) / 1000).toFixed(1).replace('.', ',');
    return (
      <>
        {/* Une barre par question : haute et verte = juste, basse et rouge = fausse, trait gris = sans réponse. */}
        <div
          className="review"
          role="img"
          aria-label={`${s['correct']} justes, ${answered - (s['correct'] ?? 0)} fausses, ${total - answered} sans réponse`}
        >
          {Array.from({ length: total }, (_, i) => (
            <i
              key={i}
              className={i >= answered ? undefined : mask & (1 << i) ? 'right' : 'wrong'}
            />
          ))}
        </div>
        <p>
          {s['correct']} bonnes réponses sur {total}, {seconds} s en moyenne.
        </p>
      </>
    );
  }
  if (result.minigame === 'memory') {
    const many = (s['rounds'] ?? 0) > 1 ? 's' : '';
    return (
      <p>
        {s['rounds']} manche{many} réussie{many}, jusqu’à {s['longest']} pastilles à la suite.
        {s['failed'] ? ' Une erreur a mis fin à la partie.' : ''}
      </p>
    );
  }
  return (
    <p>
      {s['hits']} cibles touchées, {s['misses']} ratés. Réaction moyenne : {s['avgReactionMs']} ms.
    </p>
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Envoi de la preuve avec reprises : l'endpoint est idempotent, réessayer ne peut pas créer de doublon. */
async function submitWithRetry(attackId: string, input: unknown): Promise<AttackResult> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await submitAttack(attackId, input);
    } catch (err) {
      // Une erreur 4xx est définitive (partie abandonnée, forme invalide…) : inutile de réessayer.
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) throw err;
      lastError = err;
      await sleep(500 * 2 ** attempt);
    }
  }
  throw lastError;
}

export function AttackOverlay({ city, onClose }: { city: City; onClose: () => void }) {
  const { me } = useAuth();
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });
  const attackIdRef = useRef<string | null>(null);
  // Ravitaillement de la partie en cours (figé au lancement), rappelé sur l'écran de résultat.
  const supplyRef = useRef<Supply | null>(null);
  // Une « manche » = une partie : chaque choix d'épreuve incrémente le compteur et déclenche UN démarrage.
  const [launch, setLaunch] = useState<{ n: number; choice: Choice } | null>(null);

  // Une seule requête de démarrage par lancement, même si React rejoue l'effet (mode strict) :
  // une seconde requête serait refusée par le cooldown serveur et fabriquerait une partie fantôme.
  const requestRef = useRef<{ n: number; promise: Promise<AttackStartResponse> } | null>(null);

  useEffect(() => {
    if (!launch) return;
    let cancelled = false;
    setPhase({ kind: 'starting' });
    if (requestRef.current?.n !== launch.n) {
      requestRef.current = {
        n: launch.n,
        promise: startAttack(city.id, launch.choice === 'random' ? undefined : launch.choice),
      };
    }
    requestRef.current.promise.then(
      (attack) => {
        if (cancelled) return;
        attackIdRef.current = attack.attackId;
        supplyRef.current = attack.supply;
        setPhase({ kind: 'playing', attack });
        void refreshProgress(); // un point d'énergie dépensé
      },
      (err: unknown) => {
        if (cancelled) return;
        setPhase({
          kind: 'error',
          message: err instanceof ApiError ? err.message : 'Impossible de lancer la partie.',
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [city.id, launch]);

  const finish = useCallback((input: unknown) => {
    const id = attackIdRef.current;
    if (!id) return;
    setPhase({ kind: 'submitting' });
    submitWithRetry(id, input).then(
      (result) => {
        if (!result.validated) sfx.defeat();
        else if (result.effect?.captured) sfx.capture();
        else sfx.win();
        setPhase({ kind: 'result', result });
        void refreshProgress(); // XP, énergie et missions ont changé
      },
      (err: unknown) =>
        setPhase({
          kind: 'error',
          message: err instanceof ApiError ? err.message : 'Connexion perdue : résultat non reçu.',
        }),
    );
  }, []);

  const choose = (choice: Choice) => setLaunch((l) => ({ n: (l?.n ?? 0) + 1, choice }));

  const defending = !!me?.faction && city.ownerFactionId === me.faction.id;
  return (
    <div className="trial" role="dialog" aria-modal="true" aria-label={`Épreuve : ${city.name}`}>
      {phase.kind !== 'playing' && <General className="trial-cat" />}
      <div className="trial-in">
        {phase.kind !== 'playing' && (
          <h2>
            {phase.kind !== 'result' && (defending ? 'Défendre ' : 'Attaquer ')}
            {city.name}
          </h2>
        )}

        {phase.kind === 'choose' && (
          <>
            <p className="trial-lead">
              Choisis une épreuve de 30 secondes. Ton score devient de l’influence.
            </p>
            <div className="choices">
              {GAME_ORDER.map((g) => (
                <button key={g} onClick={() => choose(g)}>
                  {TRIALS[g].art}
                  <span>
                    <b>{TRIALS[g].title}</b>
                    <small>{TRIALS[g].text}</small>
                  </span>
                </button>
              ))}
            </div>
            <div className="row">
              <button onClick={() => choose('random')} className="btn btn-main">
                Au hasard
              </button>
              <button onClick={onClose} className="btn">
                Annuler
              </button>
            </div>
          </>
        )}

        {phase.kind === 'starting' && <p className="say">On prépare l’épreuve…</p>}

        {phase.kind === 'playing' &&
          // key : une nouvelle partie remonte un composant neuf (état et horloge remis à zéro).
          (isChoice(phase.attack.minigame) ? (
            <ChoiceGame
              key={phase.attack.attackId}
              params={phase.attack.params as ChoiceParams}
              onFinish={finish}
              onAbort={onClose}
            />
          ) : phase.attack.minigame === 'quiz' ? (
            <QuizGame
              key={phase.attack.attackId}
              params={phase.attack.params as QuizParams}
              onFinish={finish}
              onAbort={onClose}
            />
          ) : phase.attack.minigame === 'memory' ? (
            <MemoryGame
              key={phase.attack.attackId}
              params={phase.attack.params as MemoryParams}
              onFinish={finish}
              onAbort={onClose}
            />
          ) : (
            <ReflexGame
              key={phase.attack.attackId}
              params={phase.attack.params as ReflexParams}
              onFinish={finish}
              onAbort={onClose}
            />
          ))}

        {phase.kind === 'submitting' && <p className="say">Le serveur compte les points…</p>}

        {phase.kind === 'result' && (
          <div className="report">
            {phase.result.validated ? (
              <>
                <div className="report-top">
                  <div className="num">
                    <p className="muted">{TRIALS[phase.result.minigame].title}</p>
                    <strong>{phase.result.score}</strong>
                    <p>points sur {phase.result.maxScore}</p>
                  </div>
                  <Seal note={phase.result.rating} />
                </div>
                <GameStats result={phase.result} />
                <EffectLine
                  result={phase.result}
                  cityName={city.name}
                  color={me?.faction?.color ?? '#B8321F'}
                />
                <RewardLine result={phase.result} supply={supplyRef.current} />
              </>
            ) : (
              <>
                <h3>Partie non validée</h3>
                <p>Le serveur n’a pas pu valider cette partie. Réessaie sans interruption.</p>
              </>
            )}
            <div className="actions">
              <button onClick={() => setPhase({ kind: 'choose' })} className="btn btn-main">
                Rejouer
              </button>
              <button onClick={onClose} className="btn">
                Fermer
              </button>
            </div>
          </div>
        )}

        {phase.kind === 'error' && (
          <div className="report">
            <h3>{phase.message}</h3>
            <div className="actions">
              <button onClick={() => setPhase({ kind: 'choose' })} className="btn btn-main">
                Réessayer
              </button>
              <button onClick={onClose} className="btn">
                Fermer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
