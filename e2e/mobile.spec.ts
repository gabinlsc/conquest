import { expect, test } from '@playwright/test';
import { joinAsGuest } from './helpers';

test('sur téléphone, l’accueil tient dans l’écran et le jeu est jouable', async ({ page }) => {
  await page.goto('/');
  const modal = page.locator('.card').filter({ hasText: 'Rejoins la' });
  await expect(modal).toBeVisible();
  const box = (await modal.boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  // Pas de défilement horizontal.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  await joinAsGuest(page);
});
