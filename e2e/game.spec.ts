import { expect, test } from '@playwright/test';
import { joinAsGuest, openCity, playReflex, watchPage } from './helpers';

test.describe('partie complète', () => {
  test('un invité rejoint sa nation, défend une ville de son pays et progresse', async ({
    page,
  }) => {
    const problems = watchPage(page);
    await joinAsGuest(page, 'FR');
    const hud = page.getByRole('button', { name: /Niveau 1/ });
    await expect(hud).toHaveAccessibleName(/énergie 20 sur 20/);

    // Lyon est en France : ravitaillement « chez toi », bouton Défendre.
    await openCity(page, 'Lyon');
    await expect(page.getByText('Chez toi')).toBeVisible();
    await page.getByRole('button', { name: /Défendre/ }).click();
    await playReflex(page);

    // Résultat validé par le serveur : note, défense renforcée, XP gagnée.
    await expect(page.getByText(/Défense renforcée/)).toBeVisible();
    await expect(page.getByText(/\+\d+ XP/)).toBeVisible();
    await page
      .getByRole('button', { name: 'Rejouer' })
      .locator('..')
      .getByRole('button', { name: 'Fermer' })
      .click();
    await expect(page.getByRole('button', { name: /énergie 19 sur 20/ })).toBeVisible();

    expect(problems).toEqual([]);
  });

  test('une ville lointaine annonce un ravitaillement réduit', async ({ page }) => {
    await joinAsGuest(page, 'JP');
    await openCity(page, 'Sant Cugat');
    await expect(page.getByText('Très loin du front')).toBeVisible();
    await expect(page.getByText('Influence ÷ 4')).toBeVisible();
  });

  test('les missions du jour s’affichent avec leur progression', async ({ page }) => {
    await joinAsGuest(page);
    await page.getByRole('button', { name: /Niveau 1/ }).click();
    await expect(page.getByText('Missions du jour')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Réclamer' })).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Réclamer' }).first()).toBeDisabled();
    await expect(
      page.getByText(/Nouvelles missions dans \d+ h \d{2}|Nouvelles missions dans \d+ min/),
    ).toBeVisible();
  });
});

test.describe('mes données', () => {
  test('exporte puis supprime son compte', async ({ page }) => {
    const name = await joinAsGuest(page);
    await page.getByRole('button', { name: new RegExp(name) }).click();

    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Télécharger mes données' }).click();
    const file = await (await download).path();
    const fs = await import('node:fs/promises');
    const data = JSON.parse(await fs.readFile(file, 'utf8')) as {
      account: { display_name: string };
    };
    expect(data.account.display_name).toBe(name);

    await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
    const confirm = page.getByRole('button', { name: 'Supprimer', exact: true });
    await expect(confirm).toBeDisabled();
    await page.getByLabel('Ton pseudo, pour confirmer').fill(name);
    await confirm.click();
    await expect(page.getByRole('button', { name: 'Jouer', exact: true })).toBeVisible();
  });

  test('les pages légales sont accessibles depuis l’accueil', async ({ page }) => {
    const problems = watchPage(page);
    await page.goto('/');
    await page.getByRole('link', { name: 'Confidentialité' }).first().click();
    await expect(page.getByRole('heading', { name: 'Confidentialité' })).toBeVisible();
    await page.getByRole('link', { name: 'Mentions légales' }).click();
    await expect(page.getByRole('heading', { name: 'Mentions légales' })).toBeVisible();
    await page.getByRole('link', { name: /Retour à la carte/ }).click();
    await expect(page.getByRole('button', { name: 'Jouer en invité' })).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test('le serveur annonce un état sain', async ({ request }) => {
  const health = (await (await request.get('/api/health')).json()) as unknown;
  expect(health).toMatchObject({ status: 'ok', services: { db: 'up', redis: 'up' } });
});

test('une seule fenêtre ouverte à la fois, Échap ferme tout', async ({ page }) => {
  const name = await joinAsGuest(page);
  const board = page.getByRole('heading', { name: /Classements/ });
  const progress = page.getByRole('heading', { name: 'Ma progression' });
  const account = page.getByRole('heading', { name: 'Mes données' });

  await page.getByRole('button', { name: 'Classements' }).click();
  await expect(board).toBeVisible();
  await page.getByRole('button', { name: /Niveau 1/ }).click();
  await expect(progress).toBeVisible();
  await expect(board).toBeHidden();
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await expect(account).toBeVisible();
  await expect(progress).toBeHidden();

  // Une fiche de ville prend la place des fenêtres ; Échap la ferme.
  await openCity(page, 'Lyon');
  await expect(account).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('aside').getByRole('heading', { name: 'Lyon' })).toBeHidden();

  // Le classement « Clans » d'un joueur sans clan ne lui attribue aucun rang.
  await page.getByRole('button', { name: 'Classements' }).click();
  await page.getByRole('button', { name: 'Clans', exact: true }).click();
  await expect(
    page.getByText('Tu n’es dans aucun clan : tu combats pour ta nation.'),
  ).toBeVisible();
});

test('les épreuves à questions se jouent au clavier et sont validées par le serveur', async ({
  page,
}) => {
  await joinAsGuest(page);
  await openCity(page, 'Lyon');
  await page.getByRole('button', { name: /Défendre/ }).click();
  await page.getByRole('button', { name: /Calcul/ }).click();
  await expect(page.getByText(/^1 \/ 14$/)).toBeVisible();
  await expect(page.getByText(/= \?/)).toBeVisible({ timeout: 6_000 }); // fin du compte à rebours
  // Un humain lit puis répond : ~1 s par question.
  const replay = page.getByRole('button', { name: 'Rejouer' });
  for (let i = 0; i < 14 && !(await replay.isVisible()); i++) {
    await page.waitForTimeout(1_000);
    await page.keyboard.press(String(1 + (i % 4)));
  }
  await expect(replay).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(/bonnes réponses sur 14/)).toBeVisible();
  await expect(page.getByText('Partie non validée')).toBeHidden();
});

test('les cibles du front s’ouvrent dans leur propre fenêtre', async ({ page }) => {
  await joinAsGuest(page, 'FR');
  await page.getByRole('button', { name: 'Classements' }).click();
  await page.getByRole('button', { name: 'Cibles du front' }).click();
  await expect(page.getByRole('heading', { name: /Cibles/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Classements/ })).toBeHidden();
  // Base de test : 7 villes éloignées, aucune zone ennemie ne touche la France.
  await expect(page.getByText(/Aucune ville ennemie au contact|pts\/h/).first()).toBeVisible({
    timeout: 15_000,
  });
});
