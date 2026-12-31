import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AnalyticsEvent, DailyMetric, Post } from '../src/models';
import { neutralize, toCsv, toXlsx } from '../src/modules/analytics/export';
import { engagementReport, usersReport } from '../src/modules/analytics/queries';
import { engagementRate, freshToday, rollupDay, summarize, zero } from '../src/modules/analytics/rollup';
import { signMlRequest } from '../src/integrations/ml';
import { addDays, dayOf, startOfDay } from '../src/utils/days';
import { client, makeCategory, person, publish, useDb } from './helpers';

useDb('analytics');
const view = (postId: string, type = 'post_view') => ({ events: [{ eventId: randomUUID(), type, postId, source: 'feed' }] });

describe('event collection', () => {
  it('counts a view once per 30 minutes, ignoring bots, admins and unpublished posts', async () => {
    const { c: admin } = await person({ role: 'admin' });
    const { c } = await person();
    const cat = await makeCategory();
    const id = await publish(admin, cat.id);
    const views = async () => (await Post.findById(id))!.counts!.views;
    await Promise.all([c.post('/events', view(id)), c.post('/events', view(id)), c.post('/events', view(id))]);
    expect(await views()).toBe(1);
    await admin.post('/events', view(id));
    await client().post('/events', view(id)).set('user-agent', 'Googlebot/2.1');
    await client().post('/events', view(id)).set('user-agent', 'WhatsApp/2.23');
    expect(await views()).toBe(1);
    await client().post('/events', view(id));
    expect(await views()).toBe(2);
    await AnalyticsEvent.updateMany({ type: 'post_view' }, { occurredAt: new Date(Date.now() - 31 * 60_000) });
    const stored = await AnalyticsEvent.findOne({ type: 'post_view', isAuthenticated: false }).lean();
    expect(JSON.stringify(stored)).not.toMatch(/127\.0\.0\.1|Mozilla|::/);
    expect((await c.post('/events', view(id, 'reaction_added'))).status).toBe(400);
    await c.post('/events', view(id, 'share_clicked'));
    await c.post('/events', view(id, 'share_clicked'));
    expect((await Post.findById(id))!.counts!.shares).toBe(1);
  });
});

describe('KPIs', () => {
  const g = (type: string, actorKey: string, postId = 'p1', n = 1, campaignId: string | null = null) => ({ type, actorKey, postId, categoryId: 'c1', campaignId, n });
  it('matches a hand-calculated example', () => {
    const out = summarize([g('post_view', 'a', 'p1', 3), g('post_view', 'b'), g('post_view', 'a', 'p2'), g('reaction_added', 'a', 'p1', 4), g('comment_added', 'a', 'p1', 2), g('post_saved', 'b', 'p2', 1, 'k1')]);
    const t = (scope: string, id: unknown) => out.find((s) => s.scope === scope && s.scopeId === id)!.t;
    // views 3+1+1; the like toggled 4 times counts once; two comments by one person count once
    expect(t('platform', null)).toEqual({ views: 5, reactions: 1, comments: 1, shares: 0, saves: 1, opens: 0 });
    expect(t('post', 'p1')).toMatchObject({ views: 4, reactions: 1, comments: 1, saves: 0 });
    expect(t('campaign', 'k1')).toMatchObject({ saves: 1, views: 0 });
  });
  it('hides the engagement rate below 30 views', () => {
    expect(engagementRate({ ...zero(), views: 29, reactions: 5 })).toBeNull();
    expect(engagementRate({ ...zero(), views: 40, reactions: 5, comments: 2, shares: 1, saves: 2 })).toBe(0.25);
  });
  it('gives the same result when run twice, and does not add up weekly users', async () => {
    const day = addDays(dayOf(new Date()), -1);
    const at = (d: string) => new Date(startOfDay(d).getTime() + 3600e3);
    const ev = (actorKey: string, d: string, type = 'search_performed') => ({ _id: randomUUID(), type, actorKey, isAuthenticated: true, occurredAt: at(d) });
    await AnalyticsEvent.insertMany([ev('u1', day), ev('u1', addDays(day, -1)), ev('u2', addDays(day, -2)), ev('u3', day, 'login')] as never);
    for (let i = 0; i < 2; i++) for (const d of [addDays(day, -2), addDays(day, -1), day]) await rollupDay(d);
    const m = await DailyMetric.find({ day, scope: 'platform' }).lean();
    expect(m).toHaveLength(1);
    expect(m[0].metrics).toMatchObject({ dau: 1, wau: 2, mau: 2, logins: 1 });
    const e = await engagementReport({ from: addDays(day, -2), to: day });
    expect(e.series).toHaveLength(3);
  });
  it('reports growth as unknown when it starts from nothing', async () => {
    await freshToday(0);
    const today = dayOf(new Date());
    const r = await usersReport({ from: today, to: today });
    expect(r.growth).toBeNull();
    expect(r.activatedAtEnd).toBeGreaterThan(0);
    expect(r.retention[0].weeks[0]).toBeGreaterThan(0);
  });
});

describe('exports', () => {
  it('protects spreadsheets from formulas and keeps Arabic readable', async () => {
    expect(neutralize('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(neutralize(-5)).toBe(-5);
    expect(toCsv([['a', 'توعية, "x"'], [1, null]])).toBe('\uFEFFa,"توعية, ""x"""\r\n1,\r\n');
    expect((await toXlsx([['a', 'b'], ['توعية', 2]])).subarray(0, 2).toString()).toBe('PK');
  });
  it('needs the password and contains no email address', async () => {
    const today = dayOf(new Date());
    const q = `from=${today}&to=${today}`;
    const { c } = await person({ role: 'admin' });
    expect((await c.get(`/admin/exports/posts?${q}&format=csv`)).body.error.code).toBe('STEP_UP_REQUIRED');
    await c.post('/auth/step-up', { password: 'correct-horse-battery' });
    for (const d of ['daily', 'posts', 'categories', 'campaigns']) {
      const r = await c.get(`/admin/exports/${d}?${q}&format=csv`);
      expect(r.status, d).toBe(200);
      expect(r.text).not.toMatch(/@test\.dev/);
    }
    expect((await c.get(`/admin/exports/users?${q}&format=csv`)).status).toBe(404);
    for (const t of ['users', 'content', 'categories', 'engagement']) expect((await c.get(`/admin/analytics/${t}?${q}`)).status, t).toBe(200);
    expect((await c.get('/admin/overview')).body.data.published).toBe(1);
  });
});

it('finds the start of a day across a clock change', () => {
  expect(startOfDay('2026-03-01').toISOString()).toBe('2026-03-01T00:00:00.000Z');
  expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
});
it('signs ML requests over time and body', () => {
  const a = signMlRequest('{}', 's', 1)['x-signature'];
  expect(a).not.toBe(signMlRequest('{}', 's', 2)['x-signature']);
  expect(a).not.toBe(signMlRequest('{ }', 's', 1)['x-signature']);
});
