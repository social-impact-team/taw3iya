import { Download } from 'lucide-react';
import { useState } from 'react';
import { EXPORT_DATASETS } from '@shared';
import { useAdminCategoriesQuery, useCampaignsReportQuery, useCategoriesReportQuery, useContentReportQuery, useEngagementReportQuery, useSettingsQuery, useUsersReportQuery, type Range } from '@/app/api';
import { toast, useApp } from '@/app/store';
import { Badge, Button, cx, Dialog, Empty, errorText, Failed, Pager, Skeleton } from '@/components/ui';
import { useT } from '@/i18n';
import { date, num, pct, pick } from '@/lib/format';
import { request } from '@/lib/http';
import { Bars, SERIES, Stat, Trend } from './charts';
import { Filter, PageHead, Table, useParamsState } from './shared';

const TABS = ['engagement', 'content', 'categories', 'users', 'campaigns'] as const;
const today = (tz?: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const back = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);

export function Analytics() {
  const { data: settings } = useSettingsQuery();
  return settings ? <Board tz={settings.timeZone} /> : <Skeleton className="h-96" />;
}
function Board({ tz }: { tz: string }) {
  const { t, lang } = useT();
  const a = (k: string, o?: object) => t(`admin.analytics.${k}`, o as never);
  const now = today(tz);
  const p = useParamsState({ tab: 'engagement', from: back(now, 29), to: now });
  const { data: cats } = useAdminCategoriesQuery();
  const [exporting, setExporting] = useState(false);
  const tab = TABS.find((x) => x === p.get('tab')) ?? 'engagement';
  const r: Range = { from: p.get('from'), to: p.get('to'), ...(p.get('categoryId') ? { categoryId: p.get('categoryId') } : {}) };
  const byCategory = tab === 'engagement' || tab === 'content';
  const field = 'min-h-11 rounded-xl border border-[#7fa49c] px-3';
  return (
    <>
      <PageHead title={t('admin.nav.analytics')}><Button look="soft" onClick={() => setExporting(true)}><Download size={18} />{a('export')}</Button></PageHead>
      <nav aria-label={t('admin.nav.analytics')} className="mb-5 flex gap-1 overflow-x-auto border-b border-line scrollbar-none">{TABS.map((x) => <button key={x} type="button" aria-current={tab === x ? 'page' : undefined} onClick={() => p.set({ tab: x })} className={cx('min-h-11 shrink-0 border-b-3 px-4 font-medium', tab === x ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink')}>{a(x)}</button>)}</nav>
      {tab !== 'campaigns' && <div className="mb-7 flex flex-wrap items-center gap-2">
        {([['d7', 6], ['d30', 29], ['d90', 89]] as const).map(([k, n]) => { const on = r.to === now && r.from === back(now, n); return <Button key={k} look={on ? 'primary' : 'soft'} aria-pressed={on} onClick={() => p.set({ from: back(now, n), to: now })}>{a(k)}</Button>; })}
        <label className="flex items-center gap-2">{a('from')}<input type="date" value={r.from} max={r.to} onChange={(e) => e.target.value && e.target.value <= r.to && p.set({ from: e.target.value })} className={field} /></label><label className="flex items-center gap-2">{a('to')}<input type="date" value={r.to} min={r.from} max={now} onChange={(e) => e.target.value && e.target.value >= r.from && p.set({ to: e.target.value })} className={field} /></label>
        {byCategory && <Filter label={t('admin.posts.category')} value={p.get('categoryId')} onChange={(categoryId) => p.set({ categoryId })}><option value="">{t('admin.posts.anyCategory')}</option>{cats?.map((c) => <option key={c.id} value={c.id}>{pick(c.name, lang)}</option>)}</Filter>}
      </div>}
      {tab === 'engagement' && <Engagement r={r} />}{tab === 'content' && <Content key={JSON.stringify(r)} r={r} />}{tab === 'categories' && <CategoriesTab r={{ from: r.from, to: r.to }} />}{tab === 'users' && <Audience r={{ from: r.from, to: r.to }} />}{tab === 'campaigns' && <CampaignsTab />}
      <p className="mt-10 max-w-prose border-t border-line pt-4 text-sm text-muted">{a('estimate')} {a('timeZone', { tz })}.</p>
      {exporting && <Export r={{ from: r.from, to: r.to }} onClose={() => setExporting(false)} />}
    </>
  );
}
function useDelta() {
  const { t, lang } = useT();
  return (g: number | null) => (g === null ? { note: t('admin.analytics.noPrevious') } : { note: t('admin.analytics.vsPrevious', { v: `${g > 0 ? '+' : ''}${pct(g, lang)}` }), tone: g > 0 ? ('good' as const) : g < 0 ? ('bad' as const) : undefined });
}
const Stats = ({ children }: { children: React.ReactNode }) => <div className="mb-9 grid grid-cols-2 gap-x-6 gap-y-7 rounded-2xl bg-mint p-6 lg:grid-cols-4">{children}</div>;
const Hold = ({ on, children }: { on: boolean; children: React.ReactNode }) => <div className={cx('transition-opacity', on && 'opacity-60')}>{children}</div>;
const live = { refetchOnMountOrArgChange: 60 };

function Engagement({ r }: { r: Range }) {
  const { t, lang } = useT();
  const a = (k: string) => t(`admin.analytics.${k}`);
  const { data, error, refetch, isFetching } = useEngagementReportQuery(r, live);
  const delta = useDelta();
  if (error) return <Failed error={error} retry={refetch} />;
  if (!data) return <Skeleton className="h-96" />;
  const T = data.total;
  return (
    <Hold on={isFetching}>
      <Stats><Stat label={a('views')} value={num(T.views, lang)} {...delta(data.growth.views)} /><Stat label={a('engagements')} value={num(T.engagements, lang)} {...delta(data.growth.engagements)} /><Stat label={a('rate')} value={pct(T.engagementRate, lang)} note={a('rateHint')} /></Stats>
      <div className="grid gap-10 lg:grid-cols-2">
        <Trend title={`${a('views')} · ${a('perDay').toLowerCase()}`} rows={data.series} lines={[{ key: 'views', label: a('views'), color: SERIES.a }]} />
        <Trend title={`${a('engagements')} · ${a('perDay').toLowerCase()}`} rows={data.series} lines={[{ key: 'reactions', label: a('reactions'), color: SERIES.a }, { key: 'comments', label: a('comments'), color: SERIES.b }, { key: 'shares', label: a('shares'), color: SERIES.c }, { key: 'saves', label: a('saves'), color: SERIES.d }]} />
        <Bars title={a('engagements')} rows={(['reactions', 'comments', 'shares', 'saves'] as const).map((k) => ({ id: k, label: a(k), value: T[k] }))} />
        <section><h2 className="font-semibold">{a('searches')}</h2><p className="mb-2 text-sm text-muted">{a('searchesHint')}</p>{data.searches.length ? <ol className="divide-y divide-line">{data.searches.map((s) => <li key={s.term} className="flex justify-between py-2"><bdi>{s.term}</bdi><span className="tabular-nums">{num(s.searches, lang)}</span></li>)}</ol> : <p>{a('noSearches')}</p>}</section>
      </div>
    </Hold>
  );
}
function Content({ r }: { r: Range }) {
  const { t, lang } = useT();
  const a = (k: string) => t(`admin.analytics.${k}`);
  const { data, error, refetch, isFetching } = useContentReportQuery(r, live);
  const [sort, setSort] = useState<'views' | 'reactions' | 'comments' | 'shares' | 'saves'>('views');
  const [page, setPage] = useState(1);
  if (error) return <Failed error={error} retry={refetch} />;
  if (!data) return <Skeleton className="h-96" />;
  const rows = [...data.posts].sort((x, y) => y[sort] - x[sort]);
  return (
    <Hold on={isFetching}>
      <Stats>{(['published', 'draft', 'hidden', 'archived'] as const).map((s) => <Stat key={s} label={t(`admin.postStatus.${s}`)} value={num(data.statuses[s] ?? 0, lang)} />)}</Stats>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">{a('topPosts')}</h2><Filter label={t('feed.sort')} value={sort} onChange={(v) => { setSort(v as typeof sort); setPage(1); }}>{(['views', 'reactions', 'comments', 'shares', 'saves'] as const).map((k) => <option key={k} value={k}>{a(k)}</option>)}</Filter></div>
      {rows.length ? <><Table caption={a('topPosts')} rows={rows.slice((page - 1) * 15, page * 15)} cols={[{ head: t('admin.posts.title'), main: true, cell: (x) => <bdi className="font-medium">{x.title}</bdi> }, ...(['views', 'reactions', 'comments', 'shares', 'saves'] as const).map((k) => ({ head: a(k), end: true, cell: (x: (typeof rows)[number]) => <span className="tabular-nums">{num(x[k], lang)}</span> })), { head: a('rate'), end: true, cell: (x) => pct(x.engagementRate, lang) }]} /><Pager page={page} pages={Math.ceil(rows.length / 15)} onPage={setPage} /></> : <Empty title={a('noData')} />}
    </Hold>
  );
}
function CategoriesTab({ r }: { r: Range }) {
  const { t, lang } = useT();
  const a = (k: string) => t(`admin.analytics.${k}`);
  const { data, error, refetch, isFetching } = useCategoriesReportQuery(r, live);
  if (error) return <Failed error={error} retry={refetch} />;
  if (!data) return <Skeleton className="h-96" />;
  if (!data.some((c) => c.views || c.engagements)) return <Empty title={a('noData')} />;
  return <Hold on={isFetching}><Bars title={a('byCategory')} rows={data.map((c) => ({ id: c.id, label: pick(c.name, lang), value: c.engagements }))} /><div className="mt-10"><Table caption={a('byCategory')} rows={data} cols={[{ head: t('admin.posts.category'), main: true, cell: (c) => <span className="font-medium">{pick(c.name, lang)}</span> }, { head: a('views'), end: true, cell: (c) => num(c.views, lang) }, { head: a('engagements'), end: true, cell: (c) => num(c.engagements, lang) }, { head: a('rate'), end: true, cell: (c) => pct(c.engagementRate, lang) }, { head: a('change'), end: true, cell: (c) => (c.growth === null ? '–' : `${c.growth > 0 ? '+' : ''}${pct(c.growth, lang)}`) }]} /></div></Hold>;
}
function Audience({ r }: { r: Range }) {
  const { t, lang } = useT();
  const a = (k: string, o?: object) => t(`admin.analytics.${k}`, o as never);
  const { data, error, refetch, isFetching } = useUsersReportQuery(r, live);
  if (error) return <Failed error={error} retry={refetch} />;
  if (!data) return <Skeleton className="h-96" />;
  const weeks = Math.max(0, ...data.retention.map((c) => c.weeks.length));
  return (
    <Hold on={isFetching}>
      <Stats><Stat label={a('totalUsers')} value={num(data.total, lang)} /><Stat label={a('newUsers')} value={num(data.registrations, lang)} /><Stat label={a('activated')} value={num(data.activatedAtEnd, lang)} /><Stat label={a('growth')} value={pct(data.growth, lang)} note={a('growthHint')} /></Stats>
      <div className="grid gap-10 lg:grid-cols-2"><Trend title={a('newUsers')} rows={data.series} lines={[{ key: 'registrations', label: a('newUsers'), color: SERIES.a }, { key: 'activated', label: a('activated'), color: SERIES.b }]} /><div><Trend title={a('active')} rows={data.series} lines={[{ key: 'dau', label: a('dau'), color: SERIES.a }, { key: 'wau', label: a('wau'), color: SERIES.b }, { key: 'mau', label: a('mau'), color: SERIES.c }]} /><p className="mt-2 text-sm text-muted">{a('activeHint')}</p></div></div>
      <section className="mt-10"><h2 className="text-xl font-semibold">{a('retention')}</h2><p className="mb-3 text-sm text-muted">{a('retentionHint')}</p>{data.retention.length ? <div className="overflow-x-auto"><table className="border-separate border-spacing-0.5 text-sm"><thead><tr><th scope="col" className="px-3 py-2 text-start font-medium">{a('week')}</th><th scope="col" className="px-3 py-2 text-end font-medium">{a('people')}</th>{Array.from({ length: weeks }, (_, i) => <th key={i} scope="col" className="px-3 py-2 font-medium"><bdi>{a('w', { n: i })}</bdi></th>)}</tr></thead><tbody>{data.retention.map((c) => <tr key={c.week}><th scope="row" className="whitespace-nowrap px-3 py-2 text-start font-normal">{date(`${c.week}T12:00:00`, lang)}</th><td className="px-3 py-2 text-end tabular-nums">{num(c.users, lang)}</td>{c.weeks.map((v, i) => <td key={i} className="rounded-md px-3 py-2 text-center tabular-nums" style={{ background: `color-mix(in srgb, #00897B ${Math.round(v * 45)}%, #eef6f3)` }}>{pct(v, lang)}</td>)}</tr>)}</tbody></table></div> : <p>{a('noData')}</p>}</section>
    </Hold>
  );
}
function CampaignsTab() {
  const { t, lang } = useT();
  const a = (k: string) => t(`admin.analytics.${k}`);
  const { data, error, refetch } = useCampaignsReportQuery(undefined, live);
  if (error) return <Failed error={error} retry={refetch} />;
  if (!data) return <Skeleton className="h-64" />;
  if (!data.length) return <Empty title={t('admin.campaigns.empty')} />;
  return <Table caption={a('campaigns')} rows={data} cols={[{ head: t('admin.campaigns.title'), main: true, cell: (c) => <><bdi className="font-medium">{c.title}</bdi><span className="block text-sm text-muted">{date(c.startsAt, lang)} – {date(c.endsAt, lang)}</span></> }, { head: a('posts'), end: true, cell: (c) => num(c.posts, lang) }, { head: a('views'), end: true, cell: (c) => num(c.views, lang) }, { head: a('reactions'), end: true, cell: (c) => num(c.reactions, lang) }, { head: a('comments'), end: true, cell: (c) => num(c.comments, lang) }, { head: a('shares'), end: true, cell: (c) => num(c.shares, lang) }, { head: a('rate'), end: true, cell: (c) => pct(c.engagementRate, lang) }, { head: a('perPostDay'), end: true, cell: (c) => (c.engagementsPerPostPerDay === null ? '–' : num(c.engagementsPerPostPerDay, lang)) }]} />;
}
function Export({ r, onClose }: { r: Range; onClose: () => void }) {
  const { t, lang } = useT();
  const a = (k: string) => t(`admin.analytics.${k}`);
  const d = useApp();
  const [busy, setBusy] = useState('');
  const get = async (dataset: string, format: string) => {
    setBusy(dataset + format);
    const res = await request({ url: `/admin/exports/${dataset}`, params: { from: r.from, to: r.to, format }, responseType: 'blob' });
    setBusy('');
    if (res.error) return void d(toast(errorText(t, res.error), 'error'));
    const el = Object.assign(document.createElement('a'), { href: URL.createObjectURL(res.raw), download: `taw3iya-${dataset}-${r.from}-${r.to}.${format}` });
    el.click();
    URL.revokeObjectURL(el.href);
  };
  return <Dialog title={a('export')} onClose={onClose}><p className="text-muted">{a('exportHint')}</p><p className="mt-2"><Badge>{date(`${r.from}T12:00:00`, lang)} – {date(`${r.to}T12:00:00`, lang)}</Badge></p><ul className="mt-3 divide-y divide-line">{EXPORT_DATASETS.map((x) => <li key={x} className="flex items-center justify-between gap-3 py-3"><span className="font-medium">{a(x)}</span><span className="flex gap-2">{['csv', 'xlsx'].map((f) => <Button key={f} small look="soft" aria-label={`${a(x)}, ${f}`} busy={busy === x + f} onClick={() => get(x, f)}>{f === 'csv' ? 'CSV' : 'Excel'}</Button>)}</span></li>)}</ul></Dialog>;
}
