import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Browser, type Page } from '@playwright/test';
import * as OTPAuth from 'otpauth';

export const PASSWORD = 'une phrase plutôt longue';
/** The link printed by the create-owner command. */
export const ownerLink = () => readFileSync(path.join(process.env.E2E_FILES!, 'owner-link.txt'), 'utf8').trim();
/** The one-time link shown to an administrator. */
export async function shownLink(page: Page) {
  const d = page.getByRole('dialog', { name: 'Lien d’accès' });
  await d.getByRole('button', { name: 'Copier' }).click();
  await expect(page.getByText('Lien copié')).toBeVisible();
  const link = await d.getByLabel('Lien', { exact: true }).inputValue();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await d.getByRole('button', { name: 'Fermer' }).last().click();
  return link;
}
export async function person(browser: Browser, lang = 'fr', state?: string) {
  const ctx = await browser.newContext({ storageState: state, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript((l) => localStorage.setItem('taw3iya.lang', l), lang);
  return ctx.newPage();
}
export async function choosePassword(page: Page, link: string) {
  await page.goto(link);
  await page.getByLabel('Nouveau mot de passe').fill(PASSWORD);
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Se connecter' })).toBeVisible();
}
export async function login(page: Page, email: string, at = '/login') {
  await page.goto(at);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('main').getByRole('button', { name: 'Se connecter' }).click();
}
export async function enableTwoFactor(page: Page) {
  await expect(page.getByRole('heading', { name: 'Obligatoire pour les administrateurs' })).toBeVisible();
  await page.getByRole('button', { name: 'Activer' }).click();
  await stepUp(page);
  const secret = (await page.locator('code').innerText()).trim();
  await page.getByLabel('Puis entrez le code à 6 chiffres').fill(new OTPAuth.TOTP({ secret }).generate());
  await page.getByRole('button', { name: 'Vérifier et activer' }).click();
  await expect(page.getByRole('heading', { name: 'Vos codes de secours' })).toBeVisible();
  await page.getByRole('button', { name: 'Je les ai conservés' }).click();
  await expect(page.getByRole('heading', { name: 'Vue d’ensemble' })).toBeVisible();
}
export async function stepUp(page: Page) {
  const d = page.getByRole('dialog', { name: 'Confirmez votre mot de passe' });
  await d.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await d.getByRole('button', { name: 'Confirmer' }).click();
  await expect(d).toBeHidden();
}
