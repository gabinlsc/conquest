import { z } from 'zod';

/**
 * ÉPREUVES À CHOIX — moteur commun de plusieurs mini-jeux (drapeaux, calcul, couleurs, boussole, comptage) :
 * une série de questions en 30 s, une réponse parmi quelques options. Comme pour le quiz géo, la clé des
 * réponses reste sur le serveur (apps/server/src/minigames/choice.ts) : le client n'envoie que ses choix et
 * leurs instants, le serveur corrige.
 */

export const CHOICE_GAME_IDS = ['flags', 'math', 'colors', 'compass', 'count'] as const;
export type ChoiceGameId = (typeof CHOICE_GAME_IDS)[number];

export interface ChoiceRules {
  questions: number;
  options: number;
  /** Sous ce délai de lecture + réponse, aucun humain : partie rejetée. */
  minAnswerMs: number;
  /** Bonus de rapidité maximal si la réponse arrive avant `speedWindowMs`. */
  speedWindowMs: number;
}

export const CHOICE = {
  durationMs: 30_000,
  correctPoints: 100,
  speedBonusMax: 50,
  wrongPenalty: 35,
  /** Bornes du schéma d'entrée (tous jeux confondus). */
  maxQuestions: 20,
  maxOptions: 6,
} as const;

export const CHOICE_RULES: Record<ChoiceGameId, ChoiceRules> = {
  flags: { questions: 12, options: 4, minAnswerMs: 350, speedWindowMs: 4_000 },
  math: { questions: 14, options: 4, minAnswerMs: 450, speedWindowMs: 4_000 },
  colors: { questions: 16, options: 4, minAnswerMs: 300, speedWindowMs: 2_500 },
  compass: { questions: 10, options: 4, minAnswerMs: 500, speedWindowMs: 5_000 },
  count: { questions: 10, options: 4, minAnswerMs: 600, speedWindowMs: 5_000 },
};

/** Plafond théorique : tout juste et tout très vite. */
export const choiceMaxScore = (id: ChoiceGameId): number =>
  CHOICE_RULES[id].questions * (CHOICE.correctPoints + CHOICE.speedBonusMax);

/** Ce qui s'affiche au-dessus des options (toujours public). */
export type ChoiceDisplay =
  | { type: 'flag'; code: string }
  | { type: 'expression'; text: string }
  /** Mot écrit dans une autre couleur que celle qu'il nomme (effet Stroop). */
  | { type: 'stroop'; word: string; ink: string }
  /** Points de couleur à compter (coordonnées 0..1). */
  | { type: 'dots'; dots: { x: number; y: number; color: string }[] };

export interface ChoiceQuestion {
  prompt: string;
  display?: ChoiceDisplay;
  options: string[];
}

export interface ChoiceParams {
  durationMs: number;
  questions: ChoiceQuestion[];
}

export const choiceInputSchema = z.object({
  answers: z
    .array(
      z.object({
        q: z
          .number()
          .int()
          .min(0)
          .max(CHOICE.maxQuestions - 1),
        a: z
          .number()
          .int()
          .min(0)
          .max(CHOICE.maxOptions - 1),
        t: z
          .number()
          .finite()
          .min(0)
          .max(CHOICE.durationMs + 2_000),
      }),
    )
    .max(CHOICE.maxQuestions),
});
export type ChoiceInput = z.infer<typeof choiceInputSchema>;

/** Les couleurs des épreuves « Couleurs » et « Comptage » (nom affiché -> teinte, lisibles sur fond clair). */
export const PALETTE: Record<string, string> = {
  Rouge: '#e5484d',
  Bleu: '#2f6fed',
  Vert: '#22a35a',
  Jaune: '#f0b400',
  Violet: '#8e4ec6',
  Orange: '#f76b15',
};
