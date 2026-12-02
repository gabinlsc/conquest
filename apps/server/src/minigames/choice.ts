import {
  CHOICE,
  CHOICE_RULES,
  PALETTE,
  choiceInputSchema,
  choiceMaxScore,
  createRng,
  type ChoiceGameId,
  type ChoiceInput,
  type ChoiceParams,
  type ChoiceQuestion,
  type MiniGame,
  type Rng,
  type ValidationResult,
} from '@conquest/shared';
import { timeFingerprint } from './quiz';
import { COUNTRIES } from './quizData';
import { COMPASS_CITIES } from './compassData';

/**
 * Moteur des épreuves à choix (serveur). Chaque jeu fournit un générateur de questions à partir de la graine ;
 * le barème, les contrôles anti-triche et la clé de réponses sont communs et ne quittent jamais le serveur.
 */
interface Built {
  question: ChoiceQuestion;
  /** Index de la bonne réponse dans `question.options` : jamais envoyé au client. */
  correct: number;
}

/** Mélange de Fisher-Yates avec le PRNG de la graine (déterministe). */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;

/** Options mélangées avec la bonne réponse, et son index. */
function withAnswer(
  rng: Rng,
  correct: string,
  wrong: string[],
): { options: string[]; correct: number } {
  const options = shuffle(rng, [correct, ...wrong]);
  return { options, correct: options.indexOf(correct) };
}

// ---------------------------------------------------------------- Drapeaux

function buildFlags(rng: Rng): Built[] {
  const n = CHOICE_RULES.flags.questions;
  const countries = shuffle(rng, COUNTRIES).slice(0, n);
  return countries.map(([code, name, , continent]) => {
    // Distracteurs du même continent d'abord : on ne confond pas le Japon avec le Brésil.
    const near = shuffle(
      rng,
      COUNTRIES.filter((c) => c[3] === continent && c[1] !== name).map((c) => c[1]),
    );
    const far = shuffle(
      rng,
      COUNTRIES.filter((c) => c[1] !== name && !near.includes(c[1])).map((c) => c[1]),
    );
    const { options, correct } = withAnswer(rng, name, [...near, ...far].slice(0, 3));
    return {
      question: {
        prompt: 'À quel pays est ce drapeau ?',
        display: { type: 'flag', code },
        options,
      },
      correct,
    };
  });
}

// ---------------------------------------------------------------- Calcul mental

function buildMath(rng: Rng): Built[] {
  const out: Built[] = [];
  for (let i = 0; i < CHOICE_RULES.math.questions; i++) {
    // Difficulté croissante : additions, puis soustractions, puis multiplications.
    const level = i < 5 ? 0 : i < 10 ? 1 : 2;
    let a: number, b: number, value: number;
    const op = level === 0 ? '+' : level === 1 ? pick(rng, ['+', '−']) : pick(rng, ['×', '−', '+']);
    if (op === '×') {
      a = 3 + Math.floor(rng() * 10);
      b = 3 + Math.floor(rng() * 9);
      value = a * b;
    } else if (op === '−') {
      a = 20 + Math.floor(rng() * 80);
      b = 5 + Math.floor(rng() * (a - 5));
      value = a - b;
    } else {
      a = 8 + Math.floor(rng() * (level === 0 ? 40 : 90));
      b = 6 + Math.floor(rng() * (level === 0 ? 40 : 90));
      value = a + b;
    }
    const text = `${a} ${op} ${b}`;
    // Erreurs typiques : à une unité, à une dizaine, ou un chiffre inversé.
    const candidates = new Set<number>([
      value + 1,
      value - 1,
      value + 10,
      value - 10,
      value + 2,
      value - 2,
    ]);
    if (value >= 10) candidates.add(Number(String(value).split('').reverse().join('')));
    candidates.delete(value);
    const wrong = shuffle(
      rng,
      [...candidates].filter((v) => v >= 0),
    )
      .slice(0, 3)
      .map(String);
    const { options, correct } = withAnswer(rng, String(value), wrong);
    out.push({
      question: { prompt: 'Combien font…', display: { type: 'expression', text }, options },
      correct,
    });
  }
  return out;
}

// ---------------------------------------------------------------- Couleurs (effet Stroop)

const COLOR_NAMES = Object.keys(PALETTE);

function buildColors(rng: Rng): Built[] {
  const out: Built[] = [];
  for (let i = 0; i < CHOICE_RULES.colors.questions; i++) {
    const word = pick(rng, COLOR_NAMES);
    // Trois fois sur quatre, l'encre contredit le mot : c'est tout le piège.
    const ink =
      rng() < 0.75
        ? pick(
            rng,
            COLOR_NAMES.filter((c) => c !== word),
          )
        : word;
    const others = shuffle(
      rng,
      COLOR_NAMES.filter((c) => c !== ink && c !== word),
    ).slice(0, ink === word ? 3 : 2);
    const wrong = ink === word ? others : [word, ...others];
    const { options, correct } = withAnswer(rng, ink, wrong);
    out.push({
      question: {
        prompt: 'De quelle couleur est l’encre ?',
        display: { type: 'stroop', word, ink: PALETTE[ink]! },
        options,
      },
      correct,
    });
  }
  return out;
}

// ---------------------------------------------------------------- Boussole

type Direction = 'nord' | 'sud' | 'est' | 'ouest';
/** Écart minimal entre la bonne réponse et la suivante : la question doit être nette, pas un pinaillage. */
const COMPASS_MARGIN_DEG = 3;

function buildCompass(rng: Rng): Built[] {
  const out: Built[] = [];
  const used = new Set<string>();
  while (out.length < CHOICE_RULES.compass.questions) {
    const dir = pick<Direction>(rng, ['nord', 'sud', 'est', 'ouest']);
    const value = ([, lat, lon]: (typeof COMPASS_CITIES)[number]) =>
      dir === 'nord' ? lat : dir === 'sud' ? -lat : dir === 'est' ? lon : -lon;
    const four = shuffle(
      rng,
      COMPASS_CITIES.filter((c) => !used.has(c[0])),
    ).slice(0, 4);
    const sorted = [...four].sort((x, y) => value(y) - value(x));
    if (value(sorted[0]!) - value(sorted[1]!) < COMPASS_MARGIN_DEG) continue; // trop serré : on retire
    four.forEach((c) => used.add(c[0]));
    const options = four.map((c) => c[0]);
    out.push({
      question: {
        prompt: `Quelle ville est la plus ${dir === 'nord' || dir === 'sud' ? `au ${dir}` : `à l’${dir}`} ?`,
        options,
      },
      correct: options.indexOf(sorted[0]![0]),
    });
    if (used.size > COMPASS_CITIES.length - 4) used.clear();
  }
  return out;
}

// ---------------------------------------------------------------- Comptage

function buildCount(rng: Rng): Built[] {
  const out: Built[] = [];
  const colors = ['Rouge', 'Bleu', 'Vert', 'Jaune'];
  for (let i = 0; i < CHOICE_RULES.count.questions; i++) {
    const target = pick(rng, colors);
    const total = 10 + Math.floor(rng() * 10) + i; // de plus en plus chargé
    const wanted = 3 + Math.floor(rng() * 7);
    const dots: { x: number; y: number; color: string }[] = [];
    // Placement sur une grille 7 x 7 sans recouvrement, légèrement décalé pour ne pas paraître aligné.
    const cells = shuffle(
      rng,
      Array.from({ length: 49 }, (_, k) => k),
    ).slice(0, total);
    cells.forEach((cell, k) => {
      const color =
        k < wanted
          ? target
          : pick(
              rng,
              colors.filter((c) => c !== target),
            );
      dots.push({
        x: 0.08 + (0.84 * ((cell % 7) + 0.5 + (rng() - 0.5) * 0.5)) / 7, // marge : aucun rond ne touche le bord
        y: 0.08 + (0.84 * (Math.floor(cell / 7) + 0.5 + (rng() - 0.5) * 0.5)) / 7,
        color: PALETTE[color]!,
      });
    });
    const wrong = shuffle(
      rng,
      [wanted - 2, wanted - 1, wanted + 1, wanted + 2].filter((v) => v > 0),
    )
      .slice(0, 3)
      .map(String);
    const { options, correct } = withAnswer(rng, String(wanted), wrong);
    out.push({
      question: {
        prompt: `Combien de ronds ${target.toLowerCase()}s ?`,
        display: { type: 'dots', dots: shuffle(rng, dots) },
        options,
      },
      correct,
    });
  }
  return out;
}

const BUILDERS: Record<ChoiceGameId, (rng: Rng) => Built[]> = {
  flags: buildFlags,
  math: buildMath,
  colors: buildColors,
  compass: buildCompass,
  count: buildCount,
};

const build = (id: ChoiceGameId, seed: string): Built[] => BUILDERS[id](createRng(`${id}:${seed}`));

// ---------------------------------------------------------------- Validation commune

function validate(id: ChoiceGameId, seed: string, input: ChoiceInput): ValidationResult {
  const rules = CHOICE_RULES[id];
  const max = choiceMaxScore(id);
  const key = build(id, seed);
  const flags: string[] = [];
  const answers = input.answers;
  // Une question à la fois, dans l'ordre, une seule réponse : rien d'autre n'est possible depuis l'interface.
  if (answers.some((a, i) => a.q !== i) || answers.length > rules.questions)
    flags.push('hard:out_of_order');
  if (answers.some((a) => a.a >= rules.options)) flags.push('hard:bad_option');
  for (let i = 1; i < answers.length; i++) {
    if (answers[i]!.t < answers[i - 1]!.t) {
      flags.push('hard:unsorted');
      break;
    }
  }
  let score = 0;
  let correct = 0;
  let mask = 0;
  let previous = 0;
  const times: number[] = [];
  answers.forEach((a, i) => {
    const answerMs = a.t - previous;
    previous = a.t;
    times.push(answerMs);
    if (answerMs < rules.minAnswerMs) flags.push('hard:inhuman_answer');
    if (key[a.q]?.correct === a.a) {
      correct++;
      mask |= 1 << i;
      score +=
        CHOICE.correctPoints +
        Math.round(CHOICE.speedBonusMax * Math.max(0, 1 - answerMs / rules.speedWindowMs));
    } else {
      score -= CHOICE.wrongPenalty;
    }
  });
  const mean = times.length ? times.reduce((s, x) => s + x, 0) / times.length : 0;
  if (times.length >= 6) {
    const sd = Math.sqrt(times.reduce((s, x) => s + (x - mean) ** 2, 0) / times.length);
    if (sd < 40) flags.push('soft:robotic_timing');
  }
  if (correct === rules.questions && mean < rules.minAnswerMs * 2.5) flags.push('soft:perfect_run');
  const valid = !flags.some((f) => f.startsWith('hard:'));
  return {
    valid,
    score: valid ? Math.min(max, Math.max(0, score)) : 0,
    maxScore: max,
    flags,
    ...(times.length >= 8 ? { fingerprint: timeFingerprint(times) } : {}),
    stats: {
      correct,
      wrong: answers.length - correct,
      unanswered: rules.questions - answers.length,
      avgAnswerMs: Math.round(mean),
      mask,
    },
  };
}

export function makeChoiceGame(id: ChoiceGameId): MiniGame<ChoiceParams, ChoiceInput> {
  return {
    id,
    durationMs: CHOICE.durationMs,
    generate: (seed) => ({
      durationMs: CHOICE.durationMs,
      questions: build(id, seed).map((b) => b.question),
    }),
    parseInput: (raw) => choiceInputSchema.parse(raw),
    validate: (seed, input) => validate(id, seed, input),
    lastInputTime: (input) => input.answers.reduce((m, a) => Math.max(m, a.t), 0),
    endsEarly: (_seed, input) => input.answers.length >= CHOICE_RULES[id].questions,
  };
}

/** Exposé aux tests uniquement. */
export const __choiceKey = (id: ChoiceGameId, seed: string): number[] =>
  build(id, seed).map((b) => b.correct);
