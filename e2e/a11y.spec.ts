import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { joinAsGuest } from './helpers';

/** Accessibilité (axe-core, WCAG 2.1 A et AA) : aucune violation grave ou critique sur les écrans principaux. */
async function audit(page: Page) {
  const res = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .exclude('.maplibregl-canvas') // la carte est un canvas : son contenu est restitué par la recherche et la fiche de ville
    .analyze();
  return res.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${v.id} (${v.impact}) : ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
    );
}

test('accueil', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Jouer en invité' })).toBeVisible();
  expect(await audit(page)).toEqual([]);
});

test('carte, fiche de ville et progression', async ({ page }) => {
  await joinAsGuest(page);
  await page.getByPlaceholder(/Rechercher une ville/).fill('Lyon');
  await page.locator('li', { hasText: 'Lyon' }).first().click();
  await page.getByRole('button', { name: /Niveau 1/ }).click();
  expect(await audit(page)).toEqual([]);
});

for (const path of ['/regles', '/confidentialite', '/mentions-legales']) {
  test(`page ${path}`, async ({ page }) => {
    await page.goto(path);
    expect(await audit(page)).toEqual([]);
  });
}
