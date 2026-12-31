import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { choosePassword, enableTwoFactor, login, ownerLink, PASSWORD, person, shownLink, stepUp } from './helpers';

// One story, in order: each step uses what the previous ones created, through the interface only.
test.describe.configure({ mode: 'serial' });
let owner: Page;
let sara: Page;
const TITLE = 'Vérifier ses freins avant un long trajet';
const saved = (n: string) => path.join(process.env.E2E_FILES!, `${n}.json`);
const row = (p: Page, text: string) => p.getByRole('row').filter({ hasText: text });

test('owner activates the account, must enable 2FA, then sees the dashboard', async ({ browser }) => {
  owner = await person(browser);
  await choosePassword(owner, ownerLink());
  await login(owner, 'owner@taw3iya.test', '/admin/login');
  await enableTwoFactor(owner);
  await expect(owner.getByText('Compte propriétaire').or(owner.getByRole('heading', { name: 'Actions récentes' })).first()).toBeVisible();
});
test('owner creates a category and publishes a post with images', async () => {
  await owner.getByRole('link', { name: 'Catégories' }).click();
  await owner.getByRole('button', { name: 'Nouvelle catégorie' }).click();
  await owner.getByLabel('Nom en français').fill('Mobilité');
  await owner.getByLabel('Nom en arabe').fill('التنقل');
  await owner.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(row(owner, 'Mobilité')).toBeVisible();

  await owner.getByRole('link', { name: 'Publications', exact: true }).click();
  await owner.getByRole('link', { name: 'Nouvelle publication' }).click();
  await owner.getByLabel('Titre').fill(TITLE);
  await owner.getByLabel('Texte').fill('Un contrôle de cinq minutes évite bien des accidents.\n\nRegardez les plaquettes et le niveau du liquide.');
  await owner.getByLabel('Catégorie').selectOption({ label: 'Mobilité' });
  const png = readFileSync(path.resolve('e2e/photo.png'));
  await owner.getByLabel('Ajouter des images').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }, { name: 'b.png', mimeType: 'image/png', buffer: png }]);
  await expect(owner.getByLabel('Description de l’image')).toHaveCount(2);
  await owner.getByRole('button', { name: 'Publier', exact: true }).click();
  await expect(owner.getByText('Décrivez chaque image avant de publier.').first()).toBeVisible(); // kept as a draft
  await owner.getByLabel('Description de l’image').first().fill('Roue avant d’une voiture');
  await owner.getByLabel('Description de l’image').last().fill('Disque de frein');
  await owner.getByRole('button', { name: 'Enregistrer et publier' }).click();
  await expect(owner.getByText('Publication en ligne')).toBeVisible();
  await expect(owner.getByRole('link', { name: 'Voir', exact: true })).toBeVisible();
});
test('visitor sees it published by TAW3IYA, never by a person', async ({ browser }) => {
  const visitor = await person(browser);
  await visitor.goto('/');
  await visitor.getByRole('link', { name: TITLE }).first().click();
  await expect(visitor.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  await expect(visitor.getByRole('article').getByText('TAW3IYA', { exact: true })).toBeVisible();
  expect(await visitor.content()).not.toContain('Nadia');
  const api = await visitor.request.get('/api/v1/posts');
  expect(await api.text()).not.toMatch(/Nadia|createdBy|owner@/);
  await visitor.getByRole('button', { name: 'J’aime' }).click();
  await expect(visitor.getByRole('heading', { name: 'Se connecter' })).toBeVisible();
  const html = await (await visitor.request.get(visitor.url().replace(/\/login.*/, '') + '/api/v1/posts')).json();
  const page = await (await visitor.request.get(`/p/${html.data.find((p: { title: string }) => p.title === TITLE).slug}`)).text();
  expect(page).toContain(`property="og:title" content="${TITLE}"`);
  await visitor.context().close();
});
test('person registers and is signed in at once', async ({ browser }) => {
  sara = await person(browser);
  await sara.goto('/register');
  await sara.getByLabel('Nom affiché').fill('Sara B.');
  await sara.getByLabel('E-mail', { exact: true }).fill('sara@taw3iya.test');
  await sara.getByLabel('Mot de passe', { exact: true }).fill('password12');
  await sara.getByRole('button', { name: 'Créer un compte' }).click();
  await expect(sara.getByText('Trop facile à deviner')).toBeVisible();
  await sara.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await sara.getByRole('button', { name: 'Créer un compte' }).click();
  await expect(sara.getByRole('heading', { name: 'Dernières publications' })).toBeVisible();
});
test('person likes, comments, edits, saves and searches', async () => {
  await sara.getByLabel('Rechercher une publication').first().fill('freins');
  await sara.keyboard.press('Enter');
  await sara.getByRole('link', { name: TITLE }).first().click();
  await sara.waitForTimeout(2300); // a view needs two seconds on screen
  await sara.getByRole('button', { name: 'J’aime' }).click();
  await expect(sara.getByRole('button', { name: /Je n’aime plus|Retirer/ })).toHaveAttribute('aria-pressed', 'true');
  await sara.getByLabel('Ajouter un commentaire').fill('Très utile, merçi');
  await sara.getByRole('button', { name: 'Publier' }).click();
  const c = sara.getByRole('listitem').filter({ hasText: 'Sara B.' });
  await expect(c).toContainText('Très utile, merçi');
  await c.getByRole('button', { name: 'Modifier' }).click();
  await c.getByLabel('Modifier').fill('Très utile, merci');
  await c.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(c).toContainText('Très utile, merci');
  await expect(c).toContainText('modifié');
  await sara.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await sara.getByRole('button', { name: 'Partager' }).click();
  await expect(sara.getByText('Lien copié')).toBeVisible();
  await sara.getByRole('link', { name: 'Enregistrés' }).first().click();
  await expect(sara.getByRole('link', { name: TITLE }).first()).toBeVisible();
  await sara.reload();
  await expect(sara.getByRole('link', { name: TITLE }).first()).toBeVisible();
});
test('owner creates an administrator, who can create a user but not touch the owner', async ({ browser }) => {
  await owner.goto('/admin/admins');
  await owner.getByRole('button', { name: 'Créer un administrateur' }).click();
  await owner.getByLabel('Nom affiché').fill('Karim Admin');
  await owner.getByLabel('E-mail', { exact: true }).fill('karim@taw3iya.test');
  await owner.getByLabel('Langue').selectOption('fr');
  await owner.getByRole('dialog').getByRole('button', { name: 'Créer un administrateur' }).click();
  await stepUp(owner); // sensitive: the password is asked again
  const link = await shownLink(owner);
  const karim = await person(browser);
  await choosePassword(karim, link);
  await login(karim, 'karim@taw3iya.test', '/admin/login');
  await enableTwoFactor(karim);
  await karim.getByRole('link', { name: 'Utilisateurs' }).click();
  await karim.getByRole('button', { name: 'Créer un utilisateur' }).click();
  await karim.getByLabel('Nom affiché').fill('Omar U.');
  await karim.getByLabel('E-mail', { exact: true }).fill('omar@taw3iya.test');
  await karim.getByRole('dialog').getByRole('button', { name: 'Créer un utilisateur' }).click();
  await shownLink(karim);
  await expect(row(karim, 'omar@taw3iya.test')).toContainText('Invitation en attente');
  await expect(row(karim, 'owner@taw3iya.test').getByRole('combobox')).toHaveCount(0);
  await karim.context().storageState({ path: saved('admin') });
  await karim.context().close();
});
test('suspension blocks taking part at once, and can be lifted', async () => {
  await owner.goto('/admin/users?q=sara');
  await row(owner, 'sara@').getByRole('combobox').selectOption({ label: 'Suspendre' });
  await owner.getByText('3 jours').click();
  await owner.getByLabel('Motif').fill('Messages répétés');
  await owner.getByRole('dialog').getByRole('button', { name: 'Suspendre' }).click();
  await expect(row(owner, 'sara@')).toContainText('Suspendu');
  await sara.goto('/profile');
  await expect(sara.getByText('Motif : Messages répétés')).toBeVisible();
  const r = await sara.request.post('/api/v1/posts/000000000000000000000000/comments', { headers: { 'x-requested-with': 'taw3iya', origin: 'http://localhost:4100' }, data: { body: 'x' } });
  expect(r.status()).toBe(403);
  await row(owner, 'sara@').getByRole('combobox').selectOption({ label: 'Lever la restriction' });
  await owner.getByRole('dialog').getByRole('button', { name: 'Lever la restriction' }).click();
  await expect(row(owner, 'sara@')).toContainText('Actif');
  await sara.reload();
  await expect(sara.getByRole('heading', { name: 'Sara B.' })).toBeVisible();
  await sara.context().storageState({ path: saved('user') });
});
test('moderation, campaign and settings work', async ({ browser }) => {
  await owner.goto('/admin/comments');
  await owner.getByRole('listitem').filter({ hasText: 'Très utile' }).getByRole('button', { name: 'Masquer' }).click();
  await expect(owner.getByRole('button', { name: 'Rétablir' })).toBeVisible();
  await owner.getByRole('button', { name: 'Rétablir' }).click();
  await expect(owner.getByRole('button', { name: 'Masquer' })).toBeVisible();

  await owner.goto('/admin/campaigns');
  await owner.getByRole('button', { name: 'Nouvelle campagne' }).click();
  await owner.getByLabel('Titre').fill('Semaine de la mobilité');
  await owner.getByLabel('Visible sur le site').check();
  await owner.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(row(owner, 'Semaine de la mobilité')).toContainText('En cours');

  await owner.goto('/admin/settings');
  await owner.getByLabel('Âge minimum').fill('16');
  await owner.getByLabel('Approuvées une par une').check();
  await owner.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(owner.getByText('Modifications enregistrées')).toBeVisible();
  const visitor = await person(browser);
  await visitor.goto('/register');
  await expect(visitor.getByLabel('J’ai 16 ans ou plus')).toBeVisible();
  await visitor.context().close();
  await owner.reload();
  await owner.getByLabel('Âge minimum').fill('');
  await owner.getByLabel('Acceptées immédiatement').check();
  await owner.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(owner.getByText('Modifications enregistrées')).toBeVisible();
});
test('analytics reflect what happened and can be exported', async () => {
  await owner.goto('/admin/analytics?tab=content');
  const post = row(owner, TITLE);
  await expect(async () => { await owner.reload(); await expect(post).toBeVisible({ timeout: 2000 }); }).toPass({ timeout: 30_000 }); // today is recalculated every 15 seconds
  const cells = (await post.getByRole('cell').allInnerTexts()).map((x) => x.trim());
  expect(Number(cells[1]), `views in ${cells}`).toBeGreaterThanOrEqual(1);
  expect(cells.slice(2, 6)).toEqual(['1', '1', '1', '1']); // like, comment, share, save
  await owner.getByRole('button', { name: 'Exporter' }).click();
  for (const [name, start] of [['Publications, csv', 'text'], ['Publications, xlsx', 'PK']] as const) {
    const wait = owner.waitForEvent('download');
    await owner.getByRole('button', { name }).click();
    const step = owner.getByRole('dialog', { name: 'Confirmez votre mot de passe' });
    if (await step.waitFor({ timeout: 1500 }).then(() => true, () => false)) await stepUp(owner);
    const body = readFileSync((await (await wait).path())!);
    if (start === 'PK') expect(body.subarray(0, 2).toString()).toBe('PK'); else { expect(body.toString('utf8')).toContain(TITLE); expect(body.toString('utf8')).not.toMatch(/@taw3iya\.test|Sara/); }
  }
});
test('password reset works and ends the old session', async () => {
  await owner.goto('/admin/users?q=sara');
  await row(owner, 'sara@').getByRole('combobox').selectOption({ label: 'Créer un lien d’accès' });
  await owner.getByRole('dialog').getByRole('button', { name: 'Créer un lien d’accès' }).click();
  const step = owner.getByRole('dialog', { name: 'Confirmez votre mot de passe' });
  if (await step.waitFor({ timeout: 1500 }).then(() => true, () => false)) await stepUp(owner);
  const link = await shownLink(owner);
  const other = await person(sara.context().browser()!);
  await choosePassword(other, link);
  await other.goto(link);
  await other.getByLabel('Nouveau mot de passe').fill(PASSWORD);
  await other.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(other.getByRole('heading', { name: 'Ce lien n’est plus valable' })).toBeVisible();
  await other.close();
  await sara.goto('/profile');
  await expect(sara.getByRole('heading', { name: 'Se connecter' })).toBeVisible();
  await login(sara, 'sara@taw3iya.test');
  await expect(sara.getByRole('heading', { name: 'Sara B.' })).toBeVisible(); // back where they were
  await sara.context().storageState({ path: saved('user') });
});
test('the log lists the actions', async () => {
  await owner.goto('/admin/activity');
  for (const a of ['Compte suspendu', 'Administrateur créé', 'Publication créée', 'Données exportées']) await expect(owner.getByRole('listitem').filter({ hasText: a }).first()).toBeVisible();
});
