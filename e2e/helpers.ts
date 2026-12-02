import { expect, type Page } from '@playwright/test';

/** Suit les violations de CSP et les erreurs JavaScript de la page : un test les vérifie à la fin. */
export function watchPage(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(`CSP : ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`JS : ${e.message}`));
  return problems;
}

let n = 0;
/** Rejoint la partie en invité (pseudo unique) depuis l'accueil. */
export async function joinAsGuest(page: Page, country = 'FR'): Promise<string> {
  const name = `Testeur${Date.now() % 100000}${n++}`;
  await page.goto('/');
  await page.getByPlaceholder('Pseudo (facultatif)').fill(name);
  await page.locator('select').first().selectOption(country);
  await page.getByRole('button', { name: 'Jouer en invité' }).click();
  await expect(page.getByRole('button', { name: /Niveau 1/ })).toBeVisible();
  return name;
}

export async function openCity(page: Page, name: string): Promise<void> {
  await page.getByPlaceholder(/Rechercher une ville/).fill(name);
  await page
    .getByRole('option', { name: new RegExp(name) })
    .or(page.locator('li', { hasText: name }))
    .first()
    .click();
  await expect(page.locator('aside').getByRole('heading', { name })).toBeVisible();
}

/**
 * Joue une partie de Réflexes comme un humain rapide : chaque cible est cliquée ~300 ms après son apparition
 * (un clic plus rapide qu'un réflexe humain est rejeté par l'anti-triche du serveur, à raison).
 */
export async function playReflex(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Réflexes/ }).click();
  const replay = page.getByRole('button', { name: 'Rejouer' });
  const seen = new Map<string, number>();
  const clicked = new Set<string>();
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline && !(await replay.isVisible())) {
    // Lecture instantanée de toutes les cibles (pas de localisateur indexé : une cible disparue le ferait attendre).
    const targets = await page.$$eval('[class*="bg-coral/30"]', (els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { key: e.getAttribute('style') ?? '', x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }),
    );
    for (const t of targets) {
      if (!t.key || clicked.has(t.key)) continue;
      const first = seen.get(t.key) ?? Date.now();
      seen.set(t.key, first);
      if (Date.now() - first < 300) continue;
      clicked.add(t.key);
      await page.mouse.click(t.x, t.y);
    }
    await page.waitForTimeout(50);
  }
  await expect(replay).toBeVisible();
}
