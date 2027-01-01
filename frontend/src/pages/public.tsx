import { ArrowRight, Megaphone, Search as SearchIcon } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useCampaignQuery, useCampaignsQuery, useCategoriesQuery, useHighlightsQuery, useSavedInfiniteQuery } from '@/app/api';
import type { Campaign, Category } from '@/app/types';
import { Feed, PostList } from '@/components/Feed';
import { SearchBox } from '@/components/Layout';
import { Arcs } from '@/components/Logo';
import { postPath } from '@/components/PostCard';
import { Badge, buttonClass, cx, Empty, Failed, Select, Skeleton } from '@/components/ui';
import { useT } from '@/i18n';
import { record } from '@/lib/events';
import { date, img, num, pick } from '@/lib/format';
import { useMe, useTitle } from '@/lib/hooks';
import { CategoryIcon } from '@/lib/icons';

export const campaignPath = (c: { slug: string }) => `/campaigns/${encodeURIComponent(c.slug)}`;
export const categoryPath = (c: { slug: string }) => `/categories/${encodeURIComponent(c.slug)}`;
const Column = ({ children }: { children: React.ReactNode }) => <div className="w-full">{children}</div>;
const Heading = ({ children, hint }: { children: React.ReactNode; hint?: string }) => <div className="px-4 pb-5 pt-6 sm:px-0 sm:pt-0"><h1 className="text-3xl font-bold leading-tight">{children}</h1>{hint && <p className="mt-1.5 max-w-prose text-muted">{hint}</p>}</div>;

function Banner({ c, heading: H = 'h2' }: { c: Campaign; heading?: 'h1' | 'h2' }) {
  const { t, lang } = useT();
  return (
    <section className="on-dark relative isolate overflow-hidden bg-ink text-white sm:rounded-3xl">
      {c.image ? <><img src={img(c.image.url, 1200)} alt="" className="absolute inset-0 -z-10 size-full object-cover" /><div className="absolute inset-0 -z-10 bg-ink/75" /></> : <Arcs className="absolute -bottom-24 -end-16 -z-10 w-[22rem] text-turquoise/35 ltr:-scale-x-100 sm:w-[28rem]" />}
      <div className="max-w-xl px-5 py-9 sm:px-9 sm:py-12">
        <p className="font-medium text-turquoise">{H === 'h2' ? t('home.featured') : t(`campaigns.${c.phase}`)}</p>
        <H dir="auto" className="mt-2 text-3xl font-bold leading-tight sm:text-4xl">{c.title}</H>
        {c.description && <p dir="auto" className="mt-3 whitespace-pre-line leading-relaxed text-white/90">{c.description}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          {H === 'h2' && <Link to={campaignPath(c)} className={buttonClass('accent')}>{t('home.seeCampaign')}<ArrowRight size={18} className="rtl:rotate-180" /></Link>}
          <span className="text-white/90">{H === 'h2' ? t('home.until', { date: date(c.endsAt, lang) }) : `${date(c.startsAt, lang)} – ${date(c.endsAt, lang)}`}</span>
        </div>
      </div>
    </section>
  );
}
function CategoryStrip() {
  const { t, lang } = useT();
  const { data, isLoading } = useCategoriesQuery();
  if (isLoading) return <div className="flex gap-4 overflow-hidden px-4 py-5 sm:px-0">{Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="size-16 shrink-0" />)}</div>;
  if (!data?.length) return null;
  const popular = [...data].sort((a, b) => b.posts - a.posts);
  return (
    <nav aria-label={t('categories.title')} className="flex gap-3 overflow-x-auto px-4 py-5 scrollbar-none sm:px-0">
      {popular.map((c) => <Link key={c.id} to={categoryPath(c)} className="flex w-20 shrink-0 flex-col items-center gap-2 text-center text-sm leading-tight hover:text-primary"><span className="flex size-16 items-center justify-center rounded-[1.25rem] text-white" style={{ background: c.color }}><CategoryIcon name={c.icon} size={28} /></span><span>{pick(c.name, lang)}</span></Link>)}
    </nav>
  );
}
function Rail() {
  const { t, lang } = useT();
  const { data } = useHighlightsQuery();
  const { me, ready } = useMe();
  return (
    <aside className="hidden w-72 shrink-0 space-y-8 xl:block">
      {!!data?.length && <section><h2 className="mb-2 font-semibold">{t('home.highlighted')}</h2><ul>{data.map((p) => (
        <li key={p.id}><Link to={postPath(p)} className="flex gap-3 rounded-xl p-2 hover:bg-mint">
          {p.images[0] ? <img src={img(p.images[0].url, 200)} alt="" className="size-14 shrink-0 rounded-lg object-cover" loading="lazy" /> : <span className="flex size-14 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: p.category?.color }}>{p.category && <CategoryIcon name={p.category.icon} size={22} />}</span>}
          <span className="min-w-0"><span dir="auto" className="line-clamp-2 font-medium leading-snug">{p.title}</span><span className="text-sm text-muted">{pick(p.category?.name, lang)}</span></span>
        </Link></li>))}</ul></section>}
      {ready && !me && <section className="rounded-2xl bg-mint p-5"><h2 className="font-semibold">{t('home.join')}</h2><p className="mt-1 text-muted">{t('home.joinText')}</p><Link to="/register" className={cx(buttonClass(), 'mt-4')}>{t('nav.register')}</Link></section>}
      <Footer />
    </aside>
  );
}
const Footer = () => { const { t } = useT(); return <footer className="text-sm text-muted"><p>{t('tagline')}</p><p dir="ltr" className="mt-1 rtl:text-right">© {new Date().getFullYear()} Toujani Mohamed Rayen &amp; Yassmine Menjli</p></footer>; };

export function Home() {
  const { t } = useT();
  useTitle();
  const { data: campaigns } = useCampaignsQuery();
  const featured = campaigns?.find((c) => c.isFeatured && c.phase === 'running');
  return (
    <>
      {featured ? <><h1 className="sr-only">TAW3IYA</h1><Banner c={featured} /></> : <h1 className="px-4 pt-6 text-3xl font-bold sm:px-0 sm:pt-0">{t('tagline')}</h1>}
      <CategoryStrip />
      <div className="flex gap-10"><div className="min-w-0 flex-1"><h2 className="px-4 pb-3 text-xl font-semibold sm:px-0">{t('home.latest')}</h2><Feed args={{}} source="home" /></div><Rail /></div>
      <div className="px-4 pb-6 pt-4 xl:hidden"><Footer /></div>
    </>
  );
}
function useFilters() {
  const [sp, setSp] = useSearchParams();
  const set = (k: string, v: string) => setSp((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  return { get: (k: string) => sp.get(k) ?? '', set };
}
function Filters({ category }: { category?: boolean }) {
  const { t, lang } = useT();
  const f = useFilters();
  const { data } = useCategoriesQuery();
  return (
    <div className={cx('grid gap-3 px-4 pb-5 sm:px-0', category ? 'grid-cols-2 sm:max-w-3xl sm:grid-cols-3' : 'grid-cols-2 sm:max-w-xl')}>
      {category && <Select label={t('admin.posts.category')} className="max-sm:col-span-2" value={f.get('category')} onChange={(e) => f.set('category', e.target.value)}><option value="">{t('common.all')}</option>{data?.map((c) => <option key={c.id} value={c.slug}>{pick(c.name, lang)}</option>)}</Select>}
      <Select label={t('feed.sort')} value={f.get('sort')} onChange={(e) => f.set('sort', e.target.value)}><option value="">{t('feed.latest')}</option><option value="popular">{t('feed.popular')}</option></Select>
      <Select label={t('admin.posts.lang')} value={f.get('lang')} onChange={(e) => f.set('lang', e.target.value)}><option value="">{t('feed.anyLang')}</option><option value="ar">العربية</option><option value="fr">Français</option></Select>
    </div>
  );
}
const clean = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
export function Explore() {
  const { t } = useT();
  useTitle(t('explore.title'));
  const f = useFilters();
  return <Column><Heading hint={t('explore.hint')}>{t('explore.title')}</Heading><Link to="/campaigns" className="mx-4 mb-4 flex min-h-12 items-center gap-3 rounded-xl bg-mint px-4 font-medium text-primary sm:mx-0 lg:hidden"><Megaphone size={20} />{t('nav.campaigns')}</Link><Filters category /><Feed args={clean({ category: f.get('category'), sort: f.get('sort'), lang: f.get('lang') })} source="feed" /></Column>;
}
export function SearchPage() {
  const { t, lang } = useT();
  const f = useFilters();
  const q = f.get('q').trim();
  useTitle(t('search.title'));
  const { data } = useCategoriesQuery();
  const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  const cats = q ? (data ?? []).filter((c) => plain(`${c.name.ar} ${c.name.fr}`).includes(plain(q))) : [];
  return (
    <Column>
      <Heading>{q ? t('search.results', { q }) : t('search.prompt')}</Heading>
      <SearchBox className="mx-4 mb-5 sm:mx-0 md:hidden" autoFocus={!q} />
      {q ? <>
        {!!cats.length && <div className="flex flex-wrap gap-2 px-4 pb-5 sm:px-0">{cats.map((c) => <Link key={c.id} to={categoryPath(c)} className="flex min-h-11 items-center gap-2 rounded-full bg-mint px-4 font-medium" style={{ color: c.color }}><CategoryIcon name={c.icon} />{pick(c.name, lang)}</Link>)}</div>}
        <Filters category /><Feed args={{ q, ...clean({ category: f.get('category'), sort: f.get('sort'), lang: f.get('lang') }) }} source="search" emptyTitle={t('search.empty')} emptyText={t('search.emptyHint')} />
      </> : <div className="flex justify-center py-10 text-primary"><SearchIcon size={64} strokeWidth={1.2} aria-hidden /></div>}
    </Column>
  );
}
export function Categories() {
  const { t, lang } = useT();
  useTitle(t('categories.title'));
  const { data, isLoading, error, refetch } = useCategoriesQuery();
  if (error) return <Failed error={error} retry={refetch} />;
  return (
    <>
      <Heading>{t('categories.title')}</Heading>
      {data && !data.length && <Empty title={t('categories.empty')} />}
      <ul className="grid grid-cols-2 gap-3 px-4 pb-6 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] sm:gap-4 sm:px-0">
        {isLoading && Array.from({ length: 6 }, (_, i) => <li key={i}><Skeleton className="h-40" /></li>)}
        {data?.map((c: Category) => <li key={c.id}><Link to={categoryPath(c)} className="on-dark relative isolate flex h-40 flex-col justify-between overflow-hidden rounded-2xl p-4 text-white transition-transform hover:-translate-y-0.5" style={{ background: c.color }}>
          {c.image && <><img src={img(c.image.url, 600)} alt="" className="absolute inset-0 -z-10 size-full object-cover" /><span className="absolute inset-0 -z-10 bg-ink/65" /></>}
          <CategoryIcon name={c.icon} size={34} /><span><span className="block text-lg font-semibold leading-tight">{pick(c.name, lang)}</span><span className="text-sm">{t('categories.posts', { n: num(c.posts, lang) })}</span></span></Link></li>)}
      </ul>
    </>
  );
}
export function CategoryPage() {
  const { t, lang } = useT();
  const { slug = '' } = useParams();
  const { data, isLoading, error, refetch } = useCategoriesQuery();
  const c = data?.find((x) => x.slug === slug);
  const f = useFilters();
  useTitle(c && pick(c.name, lang));
  const id = c?.id;
  useEffect(() => { if (id) record({ type: 'category_opened', categoryId: id, source: 'category' }); }, [id]);
  if (isLoading) return <Column><Skeleton className="h-28" /></Column>;
  if (error) return <Failed error={error} retry={refetch} />;
  if (!c) return <Empty page title={t('categories.notFound')}><Link to="/categories" className={buttonClass('soft')}>{t('categories.title')}</Link></Empty>;
  return (
    <Column>
      <div className="mb-5 flex items-center gap-4 p-5 text-white sm:rounded-2xl" style={{ background: c.color }}><CategoryIcon name={c.icon} size={40} /><div className="min-w-0"><h1 className="text-2xl font-bold">{pick(c.name, lang)}</h1><p>{pick(c.description, lang) || t('categories.posts', { n: num(c.posts, lang) })}</p></div></div>
      <Filters /><Feed args={{ category: slug, ...clean({ sort: f.get('sort'), lang: f.get('lang') }) }} source="category" />
    </Column>
  );
}
export function Campaigns() {
  const { t, lang } = useT();
  useTitle(t('campaigns.title'));
  const { data, isLoading, error, refetch } = useCampaignsQuery();
  if (error) return <Failed error={error} retry={refetch} />;
  return (
    <>
      <Heading>{t('campaigns.title')}</Heading>
      {isLoading && <Skeleton className="mx-4 h-40 sm:mx-0" />}
      {data && !data.length && <Empty title={t('campaigns.empty')} />}
      <ul className="divide-y divide-line px-4 sm:px-0">{data?.map((c) => <li key={c.id}><Link to={campaignPath(c)} className="block rounded-xl py-5 hover:text-primary sm:px-3 sm:hover:bg-mint"><Badge tone={c.phase === 'running' ? 'good' : 'plain'}>{t(`campaigns.${c.phase}`)}</Badge><h2 dir="auto" className="mt-2 text-xl font-semibold rtl:text-right ltr:text-left">{c.title}</h2><p className="mt-0.5 text-sm text-muted">{date(c.startsAt, lang)} – {date(c.endsAt, lang)}</p></Link></li>)}</ul>
    </>
  );
}
export function CampaignPage() {
  const { t } = useT();
  const { slug = '' } = useParams();
  const { data: c, isLoading, error, refetch } = useCampaignQuery(slug);
  useTitle(c?.title);
  const id = c?.id;
  useEffect(() => { if (id) record({ type: 'campaign_opened', campaignId: id, source: 'campaign' }); }, [id]);
  if (isLoading) return <Skeleton className="h-64" />;
  if ((error as { status?: number })?.status === 404) return <Empty page title={t('campaigns.notFound')} />;
  if (!c) return <Failed error={error} retry={refetch} />;
  return <><Banner c={c} heading="h1" /><div className="pt-6"><Column><Feed args={{ campaign: slug }} source="campaign" /></Column></div></>;
}
export function Saved() {
  const { t } = useT();
  useTitle(t('saved.title'));
  const q = useSavedInfiniteQuery(undefined, { refetchOnMountOrArgChange: true });
  return <Column><Heading>{t('saved.title')}</Heading><PostList q={q} source="saved" emptyTitle={t('saved.empty')} emptyText={t('saved.emptyHint')} /></Column>;
}
export function NotFound() {
  const { t } = useT();
  useTitle(t('notFound.title'));
  return <Empty page title={t('notFound.title')} text={t('notFound.text')}><Link to="/" className={buttonClass()}>{t('notFound.home')}</Link></Empty>;
}
