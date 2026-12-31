import { AnalyticsEvent, DailyMetric } from '../../models';
import { addDays, dayOf, startOfDay } from '../../utils/days';

/** Actions that make a signed-in person "active". Logging in alone does not count. */
export const ACTIVE_TYPES = ['post_view', 'reaction_added', 'comment_added', 'post_saved', 'share_clicked', 'search_performed'];
export const ENGAGEMENTS = { reaction_added: 'reactions', comment_added: 'comments', share_clicked: 'shares', post_saved: 'saves' } as const;
export interface Totals { views: number; reactions: number; comments: number; shares: number; saves: number; opens: number }
export const zero = (): Totals => ({ views: 0, reactions: 0, comments: 0, shares: 0, saves: 0, opens: 0 });
export const engagements = (t: Totals) => t.reactions + t.comments + t.shares + t.saves;
/** Engagements / genuine views. Null under 30 views, where a rate would be noise. */
export const engagementRate = (t: Totals) => (t.views >= 30 ? engagements(t) / t.views : null);

export interface Group { type: string; actorKey: string; postId: unknown; categoryId: unknown; campaignId: unknown; n: number }
/** Pure: turns grouped events into totals per scope. Each person, post and action counts once a day; views were already de-duplicated when recorded. */
export function summarize(groups: Group[]) {
  const scopes = new Map<string, { scope: string; scopeId: unknown; categoryId: unknown; t: Totals }>();
  const at = (scope: string, scopeId: unknown, categoryId: unknown = null) => {
    const k = `${scope}:${scopeId}`;
    if (!scopes.has(k)) scopes.set(k, { scope, scopeId, categoryId, t: zero() });
    return scopes.get(k)!.t;
  };
  const platform = at('platform', null);
  for (const g of groups) {
    if (g.type === 'category_opened') { at('category', g.categoryId).opens += 1; continue; }
    if (g.type === 'campaign_opened') { at('campaign', g.campaignId).opens += 1; continue; }
    const field = g.type === 'post_view' ? 'views' : ENGAGEMENTS[g.type as keyof typeof ENGAGEMENTS];
    if (!field || !g.postId) continue;
    const by = g.type === 'post_view' ? g.n : 1;
    platform[field] += by;
    at('post', g.postId, g.categoryId)[field] += by;
    if (g.categoryId) at('category', g.categoryId)[field] += by;
    if (g.campaignId) at('campaign', g.campaignId)[field] += by;
  }
  return [...scopes.values()];
}
async function distinctActive(day: string, days: number) {
  const r = await AnalyticsEvent.aggregate([
    { $match: { occurredAt: { $gte: startOfDay(addDays(day, 1 - days)), $lt: startOfDay(addDays(day, 1)) }, isAuthenticated: true, type: { $in: ACTIVE_TYPES } } },
    { $group: { _id: '$actorKey' } }, { $count: 'n' }]);
  return (r[0]?.n ?? 0) as number;
}
/** Safe to run again at any time: each day's rows are replaced. */
export async function rollupDay(day: string) {
  const started = new Date();
  const range = { occurredAt: { $gte: startOfDay(day), $lt: startOfDay(addDays(day, 1)) } };
  const [groups, simple, dau, wau, mau] = await Promise.all([
    AnalyticsEvent.aggregate([
      { $match: { ...range, type: { $in: ['post_view', 'category_opened', 'campaign_opened', ...Object.keys(ENGAGEMENTS)] } } },
      { $group: { _id: { type: '$type', actorKey: '$actorKey', postId: '$postId', categoryId: '$categoryId', campaignId: '$campaignId' }, n: { $sum: 1 } } },
      { $replaceWith: { $mergeObjects: ['$_id', { n: '$n' }] } }]) as Promise<Group[]>,
    AnalyticsEvent.aggregate([{ $match: { ...range, type: { $in: ['user_registered', 'user_activated', 'login', 'search_performed'] } } }, { $group: { _id: '$type', n: { $sum: 1 } } }]),
    distinctActive(day, 1), distinctActive(day, 7), distinctActive(day, 30),
  ]);
  const n = (t: string) => simple.find((s) => s._id === t)?.n ?? 0;
  const ops = summarize(groups).map((s) => ({
    updateOne: {
      filter: { scope: s.scope, scopeId: s.scopeId, day }, upsert: true,
      update: { $set: { categoryId: s.categoryId, computedAt: started, metrics: s.scope === 'platform' ? { ...s.t, registrations: n('user_registered'), activated: n('user_activated'), logins: n('login'), searches: n('search_performed'), dau, wau, mau } : s.t } },
    },
  }));
  await DailyMetric.bulkWrite(ops as never);
  await DailyMetric.deleteMany({ day, computedAt: { $lt: started } });
}
let last = 0;
let pending: Promise<void> | null = null;
/** Dashboards read today's figures at most 15 seconds old. */
export function freshToday(maxAgeMs = 15_000) {
  if (Date.now() - last < maxAgeMs) return pending ?? Promise.resolve();
  last = Date.now();
  pending = rollupDay(dayOf(new Date())).catch((e) => { last = 0; throw e; }).finally(() => { pending = null; });
  return pending;
}
export async function rollupRecent() {
  const today = dayOf(new Date());
  for (let i = 3; i >= 0; i--) await rollupDay(addDays(today, -i)); // re-reads three days to catch late events
}
