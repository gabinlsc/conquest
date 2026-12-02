import { appendFile } from 'node:fs/promises';

/**
 * Une attaque terminée, au format commun des jeux de glsc.fr (une ligne JSON par partie dans RESULTS_FILE).
 * Lu par la sonde de admin.glsc.fr pour les classements et les succès de games.glsc.fr.
 * Une attaque = une « partie » d'un seul joueur : gagnée si elle a pris la ville.
 */
export interface GameRecord {
  readonly v: 1;
  /** Heure Unix, en secondes. */
  readonly t: number;
  readonly game: 'conquest';
  /** Épreuve jouée (reflex, quiz, memory). */
  readonly mode: string;
  readonly players: readonly {
    readonly name: string;
    /** Identifiant du profil glsc.fr (le classement regroupe les parties par profil). */
    readonly pid?: string;
    readonly bot: false;
    readonly rank: 1;
    readonly won: boolean;
    /** Points de saison gagnés par cette attaque. */
    readonly score: number;
  }[];
}

export type ResultSink = (record: GameRecord) => void;

/** Ajoute chaque enregistrement à `file`, dans l'ordre. Une erreur d'écriture est journalisée, jamais remontée au jeu. */
export function fileResultSink(
  file: string,
  log: (message: string) => void = (m) => console.error(m),
): ResultSink {
  let queue: Promise<void> = Promise.resolve();
  return (record) => {
    const line = `${JSON.stringify(record)}\n`;
    queue = queue
      .then(() => appendFile(file, line, { mode: 0o640 }))
      .catch((e: unknown) =>
        log(`[conquest] résultat non enregistré : ${e instanceof Error ? e.message : String(e)}`),
      );
  };
}

/** Pseudo d'invité tiré au hasard (« Joueur-3fa2b1 ») : sans intérêt dans un classement public. */
export const isRandomGuestName = (name: string): boolean => /^Joueur-[0-9a-f]{6}$/.test(name);
