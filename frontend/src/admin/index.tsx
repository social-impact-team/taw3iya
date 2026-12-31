import { Activity as ActivityIcon, BarChart3, FileText, LayoutDashboard, LayoutGrid, Megaphone, Menu, MessageCircle, Settings2, ShieldCheck, Users as UsersIcon, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { useConfigQuery, useOverviewQuery } from '@/app/api';
import type { Activity } from '@/app/types';
import { LangButton } from '@/components/Layout';
import { Logo } from '@/components/Logo';
import { buttonClass, cx, Empty, Failed, IconButton, Skeleton } from '@/components/ui';
import { useT } from '@/i18n';
import { ago, num } from '@/lib/format';
import { useLogout, useMe } from '@/lib/hooks';
import { Restricted } from '@/pages/Profile';
import { Analytics } from './Analytics';
import { SERIES, Stat, Trend } from './charts';
import { ActivityPage, CampaignsAdmin, CategoriesAdmin, CommentsAdmin } from './Manage';
import { PostEditor, PostsAdmin } from './Posts';
import { SettingsPage, TwoFactor } from './Settings';
import { PageHead } from './shared';
import { UsersAdmin } from './Users';

const links = [['', LayoutDashboard, 'overview'], ['posts', FileText, 'posts'], ['campaigns', Megaphone, 'campaigns'], ['categories', LayoutGrid, 'categories'], ['comments', MessageCircle, 'comments'], ['users', UsersIcon, 'users'], ['admins', ShieldCheck, 'admins'], ['analytics', BarChart3, 'analytics'], ['activity', ActivityIcon, 'activity'], ['settings', Settings2, 'settings']] as const;

export default function Admin() {
  const { t } = useT();
  const { me, ready, error, refetch } = useMe();
  const { data: config } = useConfigQuery();
  const loc = useLocation();
  if (!ready || !config) return <Skeleton className="m-6 h-40" />;
  if (error) return <Failed error={error} retry={refetch} />;
  if (!me) return <Navigate to="/admin/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (me.state !== 'active') return <Restricted me={me} />;
  if (me.role !== 'admin') return <Empty page title={t('admin.noAccess')} text={t('admin.noAccessText')}><Link to="/" className={buttonClass()}>{t('notFound.home')}</Link></Empty>;
  if (config.adminTwoFactor && !me.twoFactor) return <div className="mx-auto max-w-lg px-5 py-8"><div className="mb-10 flex items-center justify-between"><Link to="/"><Logo /></Link><LangButton /></div><h1 className="text-3xl font-bold">{t('admin.two.required')}</h1><p className="mb-6 mt-2 text-muted">{t('admin.two.requiredText')}</p><TwoFactor me={me} /></div>;
  return <Shell />;
}
function Shell() {
  const { t } = useT();
  const { me } = useMe();
  const logout = useLogout();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <div className="lg:flex">
      <header className="on-dark sticky top-0 z-30 flex h-16 items-center justify-between bg-ink px-4 text-white lg:hidden"><Link to="/admin"><Logo light /></Link><IconButton label={t('nav.main')} aria-expanded={open} onClick={() => setOpen(!open)} className="text-white hover:bg-white/10">{open ? <X /> : <Menu />}</IconButton></header>
      <aside className={cx('on-dark bg-ink text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:overflow-y-auto', open ? 'fixed inset-x-0 bottom-0 top-16 z-30 flex flex-col overflow-y-auto' : 'max-lg:hidden')}>
        <Link to="/admin" className="hidden p-5 lg:block"><Logo light /></Link>
        <nav aria-label={t('nav.main')} className="flex-1 space-y-0.5 px-3 py-2">{links.map(([to, I, k]) => <NavLink key={k} to={`/admin/${to}`} end={!to} className={({ isActive }) => cx('flex min-h-11 items-center gap-3 rounded-xl px-3', isActive ? 'bg-turquoise font-semibold text-ink' : 'hover:bg-white/10')}><I size={20} aria-hidden />{t(`admin.nav.${k}`)}</NavLink>)}</nav>
        <div className="border-t border-white/20 p-3"><p className="truncate px-3 py-2 text-white/85"><bdi>{me?.displayName}</bdi></p><Link to="/" className="flex min-h-11 items-center rounded-xl px-3 hover:bg-white/10">{t('nav.site')}</Link><button type="button" onClick={logout} className="min-h-11 w-full rounded-xl px-3 text-start hover:bg-white/10">{t('nav.logout')}</button><LangButton className="w-full text-start hover:bg-white/10" /></div>
      </aside>
      <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8"><div className="mx-auto max-w-6xl">
        <Routes>
          <Route index element={<Overview />} /><Route path="posts" element={<PostsAdmin />} /><Route path="posts/new" element={<PostEditor key="new" />} /><Route path="posts/:id" element={<PostEditor />} />
          <Route path="campaigns" element={<CampaignsAdmin />} /><Route path="categories" element={<CategoriesAdmin />} /><Route path="comments" element={<CommentsAdmin />} />
          <Route path="users" element={<UsersAdmin key="users" />} /><Route path="admins" element={<UsersAdmin key="admins" admins />} /><Route path="analytics" element={<Analytics />} /><Route path="activity" element={<ActivityPage />} /><Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Empty page title={t('notFound.title')} />} />
        </Routes></div>
      </main>
    </div>
  );
}
export const actionLabel = (t: (k: string, o?: Record<string, unknown>) => string, a: string) => t('admin.actions', { returnObjects: true } as never)[a as never] ?? a;
export function ActivityLine({ a }: { a: Activity }) {
  const { t, lang } = useT();
  return <><span className="font-medium">{actionLabel(t, a.action)}</span>{a.targetLabel && <> · <bdi>{a.targetLabel}</bdi></>}<span className="block text-sm text-muted"><bdi>{a.actor ?? t('admin.activity.system')}</bdi> · {ago(a.at, lang)}</span></>;
}
function Overview() {
  const { t, lang } = useT();
  const { data, isLoading, error, refetch } = useOverviewQuery(undefined, { refetchOnMountOrArgChange: 30 });
  const o = (k: string) => t(`admin.overview.${k}`);
  if (isLoading) return <div className="space-y-6"><Skeleton className="h-10 w-52" /><Skeleton className="h-28" /><Skeleton className="h-72" /></div>;
  if (!data) return <Failed error={error} retry={refetch} />;
  return (
    <>
      <PageHead title={t('admin.nav.overview')}><Link to="/admin/posts/new" className={buttonClass()}>{t('admin.posts.new')}</Link></PageHead>
      {data.pending > 0 && <p className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-warn-soft px-5 py-4 text-warn"><span className="font-medium">{o('pending')} : {num(data.pending, lang)}</span><Link to="/admin/users?state=pending" className="font-semibold underline underline-offset-4">{o('review')}</Link></p>}
      <div className="grid grid-cols-2 gap-x-6 gap-y-7 rounded-2xl bg-mint p-6 sm:grid-cols-4">{(['users', 'admins', 'pending', 'reactions', 'posts', 'published', 'draft', 'hidden'] as const).map((k) => <Stat key={k} label={o(k)} value={num(data[k], lang)} />)}</div>
      <div className="mt-9 grid gap-10 lg:grid-cols-[1.6fr_1fr]">
        <section><h2 className="mb-5 text-xl font-semibold">{o('activity')}</h2><div className="space-y-8"><Trend title={o('views')} rows={data.series} lines={[{ key: 'views', label: o('views'), color: SERIES.a }]} /><Trend title={o('engagements')} rows={data.series} lines={[{ key: 'engagements', label: o('engagements'), color: SERIES.c }]} /></div></section>
        <section><div className="mb-3 flex items-baseline justify-between"><h2 className="text-xl font-semibold">{o('recent')}</h2><Link to="/admin/activity" className="font-medium text-primary underline underline-offset-4">{t('common.seeAll')}</Link></div>{data.recent.length ? <ul className="divide-y divide-line">{data.recent.map((a) => <li key={a.id} className="py-3"><ActivityLine a={a} /></li>)}</ul> : <p className="text-muted">{t('admin.activity.empty')}</p>}</section>
      </div>
    </>
  );
}
