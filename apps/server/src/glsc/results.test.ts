import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fileResultSink, isRandomGuestName, type GameRecord } from './results';

const record = (won: boolean): GameRecord => ({
  v: 1,
  t: 1_800_000_000,
  game: 'conquest',
  mode: 'quiz',
  players: [{ name: 'Gabin', pid: '0123456789abcdef', bot: false, rank: 1, won, score: 12 }],
});

describe('résultats pour games.glsc.fr', () => {
  it('ajoute une ligne JSON par attaque, dans l’ordre', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'conquest-results-'));
    const file = join(dir, 'results.jsonl');
    const sink = fileResultSink(file);
    sink(record(false));
    sink(record(true));
    await expect
      .poll(async () => (await readFile(file, 'utf8').catch(() => '')).split('\n').length)
      .toBe(3);
    const lines = (await readFile(file, 'utf8'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as GameRecord);
    expect(lines.map((l) => l.players[0]!.won)).toEqual([false, true]);
    await rm(dir, { recursive: true });
  });

  it('journalise une erreur d’écriture sans la propager', async () => {
    const logs: string[] = [];
    fileResultSink('/dossier/inexistant/results.jsonl', (m) => logs.push(m))(record(true));
    await expect.poll(() => logs.length).toBe(1);
    expect(logs[0]).toContain('résultat non enregistré');
  });

  it('reconnaît les pseudos d’invité tirés au hasard', () => {
    expect(isRandomGuestName('Joueur-3fa2b1')).toBe(true);
    expect(isRandomGuestName('Joueur')).toBe(false);
    expect(isRandomGuestName('Gabin')).toBe(false);
  });
});
