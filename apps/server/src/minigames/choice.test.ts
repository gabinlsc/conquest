import { describe, expect, it } from 'vitest';
import {
  CHOICE_GAME_IDS,
  CHOICE_RULES,
  PALETTE,
  choiceMaxScore,
  evaluateAttempt,
  ratingFor,
  type ChoiceGameId,
  type ChoiceInput,
} from '@conquest/shared';
import { __choiceKey, makeChoiceGame } from './choice';
import { COMPASS_CITIES } from './compassData';
import { GAMES, MINIGAME_IDS_SERVER } from './registry';

const seeds = Array.from({ length: 40 }, (_, i) => `graine-${i}`);

/** Réponses d'un humain : une toutes les ~1,2 s, justes sauf `wrong`. */
function play(
  id: ChoiceGameId,
  seed: string,
  opts: { wrong?: number; gapMs?: number } = {},
): ChoiceInput {
  const key = __choiceKey(id, seed);
  const gap = opts.gapMs ?? 1_200;
  return {
    answers: key.map((correct, q) => ({
      q,
      a: q < (opts.wrong ?? 0) ? (correct + 1) % CHOICE_RULES[id].options : correct,
      t: (q + 1) * gap + ((q * 37) % 90),
    })),
  };
}

describe.each(CHOICE_GAME_IDS)('épreuve « %s »', (id) => {
  const game = makeChoiceGame(id);
  const rules = CHOICE_RULES[id];

  it('est déterministe, complète, et ne livre jamais la réponse', () => {
    for (const seed of seeds) {
      const p = game.generate(seed);
      expect(p).toEqual(game.generate(seed));
      expect(p.questions).toHaveLength(rules.questions);
      for (const q of p.questions) {
        expect(q.options).toHaveLength(rules.options);
        expect(new Set(q.options).size).toBe(rules.options); // options toutes différentes
      }
      expect(JSON.stringify(p)).not.toMatch(/correct/);
      const key = __choiceKey(id, seed);
      expect(key.every((k) => k >= 0 && k < rules.options)).toBe(true);
    }
    expect(game.generate('a')).not.toEqual(game.generate('b'));
  });

  it('récompense un humain juste et rapide, pénalise les erreurs', () => {
    const seed = seeds[0]!;
    const perfect = evaluateAttempt(game, seed, play(id, seed), 31_000);
    expect(perfect.valid).toBe(true);
    expect(perfect.stats['correct']).toBe(rules.questions);
    expect(ratingFor(perfect.score, perfect.maxScore)).toMatch(/S|A/);
    expect(perfect.maxScore).toBe(choiceMaxScore(id));
    const sloppy = evaluateAttempt(game, seed, play(id, seed, { wrong: 4 }), 31_000);
    expect(sloppy.valid).toBe(true);
    expect(sloppy.score).toBeLessThan(perfect.score);
    expect(sloppy.stats['wrong']).toBe(4);
  });

  it('rejette les réponses inhumaines, hors d’ordre ou datées dans le futur', () => {
    const seed = seeds[1]!;
    const bot = evaluateAttempt(
      game,
      seed,
      play(id, seed, { gapMs: rules.minAnswerMs - 100 }),
      31_000,
    );
    expect(bot).toMatchObject({ valid: false, score: 0 });
    const shuffled = play(id, seed);
    shuffled.answers[0] = { ...shuffled.answers[0]!, q: 1 };
    expect(game.validate(seed, shuffled).valid).toBe(false);
    // Toutes les questions répondues en 4 s de temps réel alors qu'elles sont datées jusqu'à 15 s : impossible.
    expect(evaluateAttempt(game as never, seed, play(id, seed), 4_000).valid).toBe(false);
  });

  it('est enregistrée côté serveur', () => {
    expect(MINIGAME_IDS_SERVER).toContain(id);
    expect(GAMES[id].durationMs).toBe(30_000);
  });
});

describe('justesse des questions', () => {
  const answerOf = (id: ChoiceGameId, seed: string) => {
    const p = makeChoiceGame(id).generate(seed);
    const key = __choiceKey(id, seed);
    return p.questions.map((q, i) => ({ q, answer: q.options[key[i]!]! }));
  };

  it('Calcul : la réponse est le vrai résultat', () => {
    for (const seed of seeds) {
      for (const { q, answer } of answerOf('math', seed)) {
        const text = q.display?.type === 'expression' ? q.display.text : '';
        const [a, op, b] = text.split(' ');
        const x = Number(a);
        const y = Number(b);
        const value = op === '+' ? x + y : op === '−' ? x - y : x * y;
        expect(Number(answer)).toBe(value);
        expect(value).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('Couleurs : la réponse est la couleur de l’encre, pas le mot', () => {
    for (const seed of seeds) {
      for (const { q, answer } of answerOf('colors', seed)) {
        expect(q.display?.type).toBe('stroop');
        if (q.display?.type === 'stroop') expect(PALETTE[answer]).toBe(q.display.ink);
      }
    }
  });

  it('Comptage : la réponse est le nombre de ronds de la couleur demandée', () => {
    for (const seed of seeds) {
      for (const { q, answer } of answerOf('count', seed)) {
        const name = Object.keys(PALETTE).find((n) => q.prompt.includes(`${n.toLowerCase()}s`))!;
        const dots = q.display?.type === 'dots' ? q.display.dots : [];
        expect(dots.filter((d) => d.color === PALETTE[name]).length).toBe(Number(answer));
        // Aucun rond ne déborde du cadre.
        expect(dots.every((d) => d.x > 0.07 && d.x < 0.93 && d.y > 0.07 && d.y < 0.93)).toBe(true);
      }
    }
  });

  it('Boussole : la bonne ville est nettement la plus au nord / sud / est / ouest', () => {
    const coords = new Map(COMPASS_CITIES.map(([n, lat, lon]) => [n, { lat, lon }]));
    for (const seed of seeds) {
      for (const { q, answer } of answerOf('compass', seed)) {
        const dir = /plus (?:au |à l’)(nord|sud|est|ouest)/.exec(q.prompt)![1];
        const v = (name: string) => {
          const c = coords.get(name)!;
          return dir === 'nord' ? c.lat : dir === 'sud' ? -c.lat : dir === 'est' ? c.lon : -c.lon;
        };
        for (const other of q.options)
          if (other !== answer) expect(v(answer) - v(other)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('Drapeaux : codes ISO valides et pays différents dans une partie', () => {
    for (const seed of seeds) {
      const qs = makeChoiceGame('flags').generate(seed).questions;
      const codes = qs.map((q) => (q.display?.type === 'flag' ? q.display.code : ''));
      expect(codes.every((c) => /^[A-Z]{2}$/.test(c))).toBe(true);
      expect(new Set(codes).size).toBe(codes.length);
    }
  });
});
