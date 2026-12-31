import { AnalyticsEvent, Campaign, Category, DailyMetric, Post, User } from '../../models';
import { addDays, dayOf, daysBetween, startOfDay } from '../../utils/days';
import { ACTIVE_TYPES, engagementRate, engagements, freshToday, zero, type Totals } from './rollup';

export interface Range { from: string; to: string; categoryId?: string }
const FIELDS = Object.keys(zero()) as (keyof Totals)[];
const add = (a: Totals, m: Partial<Totals>) => { for (const f of FIELDS) a[f] += m[f] ?? 0; return a; };
const withRate = (t: Totals) => ({ ...t, engagements: engagements(t), engagementRate: engagementRate(t) });
const growth = (now: number, before: number) => (before ? (now - before) / before : null);
export function previous(r: Range): Range {
  const n = daysBetween(r.from, r.to).length;
  return { ...r, from: addDays(r.from, -n), to: addDays(r.from, -1) };
}
const inRange = (r: Range) => ({ day: { $gte: r.from, $lte: r.to } });
async function totalsBy(scope: string, r: Range, extra: object = {}) {
  const rows = await DailyMetric.aggregate([
    { $match: { ...inRange(r), scope, ...extra } },
    { $group: { _id: '$scopeId', ...Object.fromEntries(FIELDS.map((f) => [f, { $sum: `$metrics.${f}` }])) } }]);
  return new Map(rows.map(({ _id, ...t }) => [String(_id), t as Totals]));
}
const scopeFor = async (r: Range) => (r.categoryId ? { scope: 'category', scopeId: (await Category.findById(r.categoryId).select('_id').lean())?._id ?? null } : { scope: 'platform', scopeId: null });

export async function engagementReport(r: Range) {
  await freshToday();
  const f = await scopeFor(r);
  const [rows, before] = await Promise.all([DailyMetric.find({ ...inRange(r), ...f } as never).lean(), DailyMetric.find({ ...inRange(previous(r)), ...f } as never).lean()]);
  const byDay = new Map(rows.map((x) => [x.day, x.metrics as Totals]));
  const series = daysBetween(r.from, r.to).map((day) => ({ day, ...withRate(add(zero(), byDay.get(day) ?? {})) }));
  const total = withRate(rows.reduce((a, x) => add(a, x.metrics as Totals), zero()));
  const prev = withRate(before.reduce((a, x) => add(a, x.metrics as Totals), zero()));
  return { total, previous: prev, growth: { views: growth(total.views, prev.views), engagements: growth(total.engagements, prev.engagements) }, series };
}
export async function usersReport(r: Range) {
  await freshToday();
  const start = startOfDay(r.from);
  const end = startOfDay(addDays(r.to, 1));
  const live = { deletedAt: null };
  const activatedBefore = (d: Date) => ({ activatedAt: { $ne: null, $lt: d }, $or: [{ deletedAt: null }, { deletedAt: { $gte: d } }] });
  const [rows, total, admins, atStart, atEnd, retention] = await Promise.all([
    DailyMetric.find({ ...inRange(r), scope: 'platform' }).lean(), User.countDocuments(live), User.countDocuments({ ...live, role: 'admin' }),
    User.countDocuments(activatedBefore(start) as never), User.countDocuments(activatedBefore(end) as never), retentionTable()]);
  const byDay = new Map(rows.map((x) => [x.day, x.metrics as any]));
  const series = daysBetween(r.from, r.to).map((day) => { const m = byDay.get(day) ?? {}; return { day, registrations: m.registrations ?? 0, activated: m.activated ?? 0, logins: m.logins ?? 0, dau: m.dau ?? 0, wau: m.wau ?? 0, mau: m.mau ?? 0 }; });
  const today = dayOf(new Date());
  const latest = series.filter((s) => s.day <= today).at(-1);
  return {
    total, admins, activatedAtEnd: atEnd, growth: growth(atEnd, atStart),
    registrations: series.reduce((a, s) => a + s.registrations, 0),
    active: latest ? { day: latest.day, dau: latest.dau, wau: latest.wau, mau: latest.mau } : null, series, retention,
  };
}
const monday = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
/** Weekly cohorts by verification week: the share of each still active N weeks later. Limited to the 8 weeks for which raw events exist. */
async function retentionTable() {
  const first = addDays(monday(dayOf(new Date())), -49);
  const users = await User.find({ activatedAt: { $gte: startOfDay(first) }, deletedAt: null, role: 'user' }).select('activatedAt').lean();
  const activity = await AnalyticsEvent.aggregate([
    { $match: { occurredAt: { $gte: startOfDay(first) }, isAuthenticated: true, type: { $in: ACTIVE_TYPES } } },
    { $group: { _id: { a: '$actorKey', d: { $dateTrunc: { date: '$occurredAt', unit: 'day' } } }, at: { $min: '$occurredAt' } } }]);
  const active = new Set(activity.map((x) => `${x._id.a}|${monday(dayOf(x.at))}`));
  const thisWeek = monday(dayOf(new Date()));
  const cohorts = [];
  for (let w = first; w <= thisWeek; w = addDays(w, 7)) {
    const ids = users.filter((u) => monday(dayOf(u.activatedAt!)) === w).map((u) => String(u._id));
    if (!ids.length) continue;
    const weeks: number[] = [];
    for (let x = w; x <= thisWeek; x = addDays(x, 7)) weeks.push(ids.filter((id) => active.has(`${id}|${x}`)).length / ids.length);
    cohorts.push({ week: w, users: ids.length, weeks });
  }
  return cohorts;
}
export async function contentReport(r: Range) {
  await freshToday();
  const totals = await totalsBy('post', r, r.categoryId ? { categoryId: (await scopeFor(r)).scopeId } : {});
  const own = { deletedAt: null, ...(r.categoryId ? { categoryId: r.categoryId } : {}) };
  const [posts, statuses] = await Promise.all([
    Post.find({ _id: { $in: [...totals.keys()] } }).select('title slug status publishedAt categoryId').populate('categoryId', 'name').lean() as Promise<any[]>,
    Promise.all(['draft', 'published', 'hidden', 'archived'].map(async (s) => [s, await Post.countDocuments({ ...own, status: s } as never)] as const))]);
  const rows = posts.map((p) => ({ id: String(p._id), title: p.title as string, slug: p.slug as string, status: p.status as string, category: p.categoryId?.name ?? null, publishedAt: p.publishedAt, ...withRate(totals.get(String(p._id))!) }))
    .sort((a, b) => b.views - a.views || b.engagements - a.engagements);
  return { statuses: Object.fromEntries(statuses), posts: rows };
}
export async function categoriesReport(r: Range) {
  await freshToday();
  const [now, before, cats] = await Promise.all([totalsBy('category', r), totalsBy('category', previous(r)), Category.find().sort({ order: 1 }).lean()]);
  return cats.map((c) => {
    const t = withRate({ ...zero(), ...now.get(String(c._id)) });
    const p = withRate({ ...zero(), ...before.get(String(c._id)) });
    return { id: String(c._id), name: c.name, color: c.color, ...t, growth: growth(t.engagements, p.engagements) };
  }).sort((a, b) => b.engagements - a.engagements || b.views - a.views);
}
export async function campaignsReport() {
  await freshToday();
  const campaigns = await Campaign.find().sort({ startsAt: -1 }).limit(50).lean();
  const today = dayOf(new Date());
  return Promise.all(campaigns.map(async (c) => {
    // Measured only between its own start and end, whatever range the page shows.
    const from = dayOf(c.startsAt);
    const to = dayOf(c.endsAt) < today ? dayOf(c.endsAt) : today;
    const t = from <= to ? (await totalsBy('campaign', { from, to }, { scopeId: c._id })).get(String(c._id)) : undefined;
    const posts = await Post.countDocuments({ campaignId: c._id, deletedAt: null, status: { $in: ['published', 'archived'] } });
    const days = from <= to ? daysBetween(from, to).length : 0;
    const full = withRate({ ...zero(), ...t });
    return { id: String(c._id), title: c.title, startsAt: c.startsAt, endsAt: c.endsAt, posts, days, ...full, engagementsPerPostPerDay: posts && days ? full.engagements / posts / days : null };
  }));
}
export async function topSearches(r: Range) {
  // Hidden until at least three different people used the same words.
  const rows = await AnalyticsEvent.aggregate([
    { $match: { type: 'search_term', occurredAt: { $gte: startOfDay(r.from), $lt: startOfDay(addDays(r.to, 1)) } } },
    { $group: { _id: { term: '$meta.term', day: { $dateToString: { date: '$occurredAt', format: '%Y-%m-%d' } } }, n: { $sum: 1 } } },
    { $group: { _id: '$_id.term', people: { $max: '$n' }, searches: { $sum: '$n' } } },
    { $match: { people: { $gte: 3 } } }, { $sort: { searches: -1 } }, { $limit: 10 }]);
  return rows.map((x) => ({ term: x._id, searches: x.searches }));
}
