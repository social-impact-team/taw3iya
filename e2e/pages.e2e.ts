import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { person } from './helpers';

const state = (n: string) => path.join(process.env.E2E_FILES!, `${n}.json`);
const open = ['/', '/explore', '/categories', '/categories/road-safety', '/campaigns', '/campaigns/safe-road', '/search?q=a', '/login', '/register', '/forgot-password', '/admin/login', '/nowhere'];
const mine = ['/saved', '/profile'];
const admin = ['', '/posts', '/posts/new', '/campaigns', '/categories', '/comments', '/users', '/admins', '/analytics', '/analytics?tab=content', '/analytics?tab=categories', '/analytics?tab=users', '/analytics?tab=campaigns', '/activity', '/settings'].map((p) => `/admin${p}`);
const sizes = { phone: { width: 360, height: 780 }, desktop: { width: 1366, height: 850 } };

for (const lang of ['ar', 'fr']) for (const [size, viewport] of Object.entries(sizes)) for (const [who, pages] of Object.entries({ public: open, user: mine, admin })) {
  test(`${who} pages, ${lang}, ${size}: fit the screen, accessible, no errors`, async ({ browser }) => {
    test.setTimeout(60_000);
    const page = await person(browser, lang, who === 'public' ? undefined : state(who));
    await page.setViewportSize(viewport);
    const problems: string[] = [];
    let at = '';
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`${at} console: ${m.text()}`); });
    page.on('pageerror', (e) => problems.push(`${at} crash: ${e.message}`));
    const list = [...pages];
    if (who === 'public') { const r = await page.request.get('/api/v1/posts'); const { data } = await r.json(); const hit = data.find((p: { images: unknown[]; lang: string }) => p.images.length > 1 && p.lang === lang) ?? data[0]; list.push(`/p/${encodeURIComponent(hit.slug)}`); }
    for (at of list) {
      await page.goto(at);
      await expect(page.locator('h1').first(), at).toBeAttached();
      await expect(page.locator('.animate-pulse'), at).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.dir)).toBe(lang === 'ar' ? 'rtl' : 'ltr');
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 0) problems.push(`${at} is ${wide}px too wide`);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      problems.push(...violations.map((v) => `${at} axe ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`));
      await page.screenshot({ path: `test-results/shots/${lang}-${size}-${at.replace(/^\/p\/.*/, 'post').replace(/[^a-z0-9]+/gi, '_') || 'home'}.png`, fullPage: true });
    }
    expect(problems).toEqual([]);
    await page.context().close();
  });
}
