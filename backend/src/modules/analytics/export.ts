import writeExcelFile from 'write-excel-file/node';
import { campaignsReport, categoriesReport, contentReport, engagementReport, usersReport, type Range } from './queries';

export type Cell = string | number | null;
const pct = (v: number | null) => (v === null ? null : Math.round(v * 10000) / 10000);
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

export async function dataset(name: string, r: Range): Promise<Cell[][]> {
  if (name === 'daily') {
    const [e, u] = await Promise.all([engagementReport(r), usersReport(r)]);
    return [['day', 'views', 'reactions', 'comments', 'shares', 'saves', 'engagements', 'engagement_rate', 'registrations', 'activated', 'dau', 'wau', 'mau'],
      ...e.series.map((s, i) => [s.day, s.views, s.reactions, s.comments, s.shares, s.saves, s.engagements, pct(s.engagementRate), u.series[i].registrations, u.series[i].activated, u.series[i].dau, u.series[i].wau, u.series[i].mau])];
  }
  if (name === 'posts') return [['post_id', 'title', 'status', 'category_fr', 'category_ar', 'published_at', 'views', 'reactions', 'comments', 'shares', 'saves', 'engagements', 'engagement_rate'],
    ...(await contentReport(r)).posts.map((p) => [p.id, p.title, p.status, p.category?.fr ?? null, p.category?.ar ?? null, iso(p.publishedAt), p.views, p.reactions, p.comments, p.shares, p.saves, p.engagements, pct(p.engagementRate)])];
  if (name === 'categories') return [['category_id', 'name_fr', 'name_ar', 'views', 'reactions', 'comments', 'shares', 'saves', 'engagements', 'engagement_rate', 'growth'],
    ...(await categoriesReport(r)).map((c) => [c.id, c.name?.fr ?? null, c.name?.ar ?? null, c.views, c.reactions, c.comments, c.shares, c.saves, c.engagements, pct(c.engagementRate), pct(c.growth)])];
  return [['campaign_id', 'title', 'starts_at', 'ends_at', 'posts', 'days', 'views', 'engagements', 'engagement_rate', 'engagements_per_post_per_day'],
    ...(await campaignsReport()).map((c) => [c.id, c.title, iso(c.startsAt), iso(c.endsAt), c.posts, c.days, c.views, c.engagements, pct(c.engagementRate), pct(c.engagementsPerPostPerDay)])];
}
/** Text that a spreadsheet would run as a formula is prefixed so it stays text. */
export const neutralize = (v: Cell): Cell => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
export function toCsv(rows: Cell[][]) {
  const cell = (raw: Cell) => { const s = String(neutralize(raw) ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'; // the mark lets Excel read Arabic
}
export async function toXlsx(rows: Cell[][]): Promise<Buffer> {
  const data = rows.map((r, i) => r.map((v) => (v === null ? null : typeof v === 'number' ? { value: v, type: Number } : { value: String(neutralize(v)), type: String, ...(i === 0 ? { fontWeight: 'bold' as const } : {}) })));
  return (await writeExcelFile(data as never).toBuffer()) as Buffer;
}
