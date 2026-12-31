import { ArrowLeft, ArrowRight, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router';
import { LIMITS, POST_STATUSES, type PostStatus } from '@shared';
import { useAdminCampaignsQuery, useAdminCategoriesQuery, useAdminPostQuery, useAdminPostsQuery } from '@/app/api';
import type { AdminPost } from '@/app/types';
import { postPath } from '@/components/PostCard';
import { Badge, Button, buttonClass, Check, Confirm, Empty, errorText, Failed, fieldError, IconButton, Input, Pager, Select, Skeleton, TextArea } from '@/components/ui';
import { useT } from '@/i18n';
import type { ApiError } from '@/lib/http';
import { date, img, num, pick } from '@/lib/format';
import { useSend } from '@/lib/hooks';
import { compact, FileButton, Filter, PageHead, SearchFilter, Table, useParamsState, useUpload, type Upload } from './shared';

const tone = { draft: 'plain', published: 'good', hidden: 'warn', archived: 'plain' } as const;
const TAGS = ['AdminPosts', 'Feed', 'Post', 'Categories', 'Stats'] as const;

export function PostsAdmin() {
  const { t, lang } = useT();
  const p = useParamsState({ sort: 'newest' });
  const { data, isLoading, isFetching, error, refetch } = useAdminPostsQuery(compact({ page: p.page, q: p.get('q'), status: p.get('status'), categoryId: p.get('categoryId'), sort: p.get('sort') }), { refetchOnMountOrArgChange: true });
  const { data: cats } = useAdminCategoriesQuery();
  const a = (k: string) => t(`admin.posts.${k}`);
  return (
    <>
      <PageHead title={t('admin.nav.posts')}><Link to="/admin/posts/new" className={buttonClass()}><Plus size={19} />{a('new')}</Link></PageHead>
      <div className="mb-4 flex flex-wrap gap-2"><SearchFilter label={t('common.search')} value={p.get('q')} onChange={(q) => p.set({ q })} />
        <Filter label={a('status')} value={p.get('status')} onChange={(status) => p.set({ status })}><option value="">{a('any')}</option>{POST_STATUSES.map((s) => <option key={s} value={s}>{t(`admin.postStatus.${s}`)}</option>)}</Filter>
        <Filter label={a('category')} value={p.get('categoryId')} onChange={(categoryId) => p.set({ categoryId })}><option value="">{a('anyCategory')}</option>{cats?.map((c) => <option key={c.id} value={c.id}>{pick(c.name, lang)}</option>)}</Filter>
        <Filter label={t('feed.sort')} value={p.get('sort')} onChange={(sort) => p.set({ sort })}><option value="newest">{a('newest')}</option><option value="views">{a('views')}</option><option value="reactions">{a('likes')}</option><option value="comments">{a('comments')}</option></Filter></div>
      {isLoading ? <Skeleton className="h-64" /> : error ? <Failed error={error} retry={refetch} /> : !data?.items.length ? <Empty title={a('empty')} /> : <>
        <Table caption={t('admin.nav.posts')} rows={data.items} dim={isFetching} cols={[
          { head: a('title'), main: true, cell: (x) => <Link to={`/admin/posts/${x.id}`} className="flex items-center gap-3 font-medium hover:text-primary">{x.images[0] ? <img src={img(x.images[0].url, 120)} alt="" className="size-12 shrink-0 rounded-lg object-cover" loading="lazy" /> : <span className="size-12 shrink-0 rounded-lg" style={{ background: x.category?.color }} />}<span dir="auto" className="line-clamp-2 max-w-xs">{x.title}</span></Link> },
          { head: a('category'), cell: (x) => pick(x.category?.name, lang) }, { head: a('status'), cell: (x) => <Badge tone={tone[x.status]}>{t(`admin.postStatus.${x.status}`)}</Badge> },
          { head: a('views'), end: true, cell: (x) => num(x.counts.views, lang) }, { head: a('likes'), end: true, cell: (x) => num(x.counts.reactions, lang) }, { head: a('comments'), end: true, cell: (x) => num(x.counts.comments, lang) },
          { head: a('author'), cell: (x) => <bdi>{x.createdBy ?? '–'}</bdi> }, { head: a('date'), cell: (x) => <span className="whitespace-nowrap">{date(x.publishedAt ?? x.createdAt, lang)}</span> }]} />
        <Pager page={data.page} pages={data.pages} onPage={(page) => p.set({ page })} /></>}
    </>
  );
}
export function PostEditor() {
  const { id } = useParams();
  const { data, isLoading, error, refetch } = useAdminPostQuery(id!, { skip: !id });
  if (isLoading) return <Skeleton className="h-96" />;
  if (error) return <Failed error={error} retry={refetch} />;
  return <Editor key={data?.id ?? 'new'} post={data} />;
}
type Img = Upload & { alt: string };
function Editor({ post }: { post?: AdminPost }) {
  const { t, lang } = useT();
  const a = (k: string) => t(`admin.posts.${k}`);
  const go = useNavigate();
  const { data: cats } = useAdminCategoriesQuery();
  const { data: camps } = useAdminCampaignsQuery();
  const { run, busy } = useSend();
  const { upload, busy: uploading } = useUpload();
  const initial = useMemo(() => ({ title: post?.title ?? '', description: post?.description ?? '', lang: post?.lang ?? lang, categoryId: post?.category?.id ?? '', campaignId: post?.campaign?.id ?? '', images: (post?.images ?? []) as Img[], sources: post?.sources ?? [], isHighlighted: post?.isHighlighted ?? false, commentsEnabled: post?.commentsEnabled ?? true }), [post]); // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [err, setErr] = useState<ApiError | undefined>((useLocation().state as { refused?: ApiError } | null)?.refused);
  const [ask, setAsk] = useState(false);
  const set = (o: Partial<typeof f>) => setF((x) => ({ ...x, ...o }));
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const [leaving, setLeaving] = useState(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', h); return () => removeEventListener('beforeunload', h); }, [dirty]);
  const needsSource = cats?.find((c) => c.id === f.categoryId)?.requiresSources;
  const move = (i: number, by: number) => { const images = [...f.images]; const [x] = images.splice(i, 1); images.splice(i + by, 0, x); set({ images }); };
  const setAt = <T,>(l: T[], i: number, o: Partial<T>) => l.map((x, n) => (n === i ? { ...x, ...o } : x));

  const save = async () => {
    setErr(undefined);
    const body = { ...f, campaignId: f.campaignId || null, images: f.images.map(({ mediaId, alt }) => ({ mediaId, alt })), sources: f.sources.filter((s) => s.label.trim() || s.url.trim()) };
    const r = await run(post ? { url: `/admin/posts/${post.id}`, method: 'PUT', data: body } : { url: '/admin/posts', method: 'POST', data: body }, { quiet: true });
    if (!r.ok) { setErr(r.error); window.scrollTo({ top: 0, behavior: 'smooth' }); return null; }
    setSaved(f);
    return r.data.id as string;
  };
  const submit = async (publish: boolean) => {
    const id = dirty || !post ? await save() : post.id;
    if (!id) return;
    setLeaving(true);
    const status = publish ? await run({ url: `/admin/posts/${id}/status`, method: 'PATCH', data: { status: 'published' } }, { quiet: true, tags: [...TAGS], done: a('published') }) : await run({ url: `/admin/posts/${id}` }, { tags: [...TAGS], done: t('common.saved') });
    if (!status.ok) setErr(status.error);
    if (!post) go(`/admin/posts/${id}`, { replace: true, state: status.ok ? undefined : { refused: status.error } }); // the draft is kept, and says why it is not online
    setLeaving(false);
  };
  const setStatus = (status: PostStatus) => run({ url: `/admin/posts/${post!.id}/status`, method: 'PATCH', data: { status } }, { tags: [...TAGS], done: t('common.saved') });
  const live = post?.status === 'published';
  return (
    <>
      <PageHead title={a(post ? 'edit' : 'new')}>{post && <><Badge tone={tone[post.status]}>{t(`admin.postStatus.${post.status}`)}</Badge>{(live || post.status === 'archived') && <Link to={postPath(post)} target="_blank" className={buttonClass('soft', true)}>{a('view')}</Link>}</>}</PageHead>
      {err && <p role="alert" className="mb-5 rounded-xl bg-danger-soft px-4 py-3 text-danger">{errorText(t, err)}</p>}
      {cats && !cats.length && <p className="mb-5 rounded-xl bg-warn-soft px-4 py-3 text-warn"><Link to="/admin/categories" className="underline">{a('noCategory')}</Link></p>}
      <form onSubmit={(e) => { e.preventDefault(); void submit(false); }} className="grid gap-x-10 gap-y-6 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-6">
          <Input label={a('title')} required minLength={3} maxLength={LIMITS.title} value={f.title} onChange={(e) => set({ title: e.target.value })} dir={f.lang === 'ar' ? 'rtl' : 'ltr'} error={fieldError(t, err, 'title')} />
          <TextArea label={a('description')} required minLength={10} maxLength={LIMITS.description} rows={9} value={f.description} onChange={(e) => set({ description: e.target.value })} dir={f.lang === 'ar' ? 'rtl' : 'ltr'} error={fieldError(t, err, 'description')} />
          <fieldset><legend className="mb-1.5 text-sm font-medium">{a('images')}</legend><p className="mb-3 text-sm text-muted">{a('imagesHint')}</p>
            <ul className="space-y-3">{f.images.map((x, i) => <li key={x.mediaId} className="flex flex-wrap items-start gap-3 rounded-2xl bg-mint p-3"><img src={img(x.url, 240)} alt="" className="size-24 rounded-xl object-cover" /><Input label={a('alt')} hint={a('altHint')} className="min-w-0 flex-1 basis-52" maxLength={300} value={x.alt} dir="auto" onChange={(e) => set({ images: setAt(f.images, i, { alt: e.target.value }) })} />
              <span className="flex"><IconButton label={a('moveBack')} disabled={i === 0} onClick={() => move(i, -1)}><ArrowLeft size={18} className="rtl:rotate-180" /></IconButton><IconButton label={a('moveForward')} disabled={i === f.images.length - 1} onClick={() => move(i, 1)}><ArrowRight size={18} className="rtl:rotate-180" /></IconButton><IconButton label={a('remove')} onClick={() => set({ images: f.images.filter((_, n) => n !== i) })}><Trash2 size={18} /></IconButton></span></li>)}</ul>
            {f.images.length < LIMITS.imagesPerPost && <div className="mt-3"><FileButton label={a('addImages')} multiple busy={uploading} onFiles={async (files) => { for (const file of files.slice(0, LIMITS.imagesPerPost - f.images.length)) { const u = await upload(file); if (u) setF((x) => ({ ...x, images: [...x.images, { ...u, alt: '' }] })); } }} /></div>}
          </fieldset>
          <fieldset><legend className="mb-1.5 text-sm font-medium">{a('sources')}</legend>{needsSource && !f.sources.length && <p className="mb-3 text-sm text-warn">{a('sourcesNeeded')}</p>}
            <ul className="space-y-3">{f.sources.map((s, i) => <li key={i} className="flex items-end gap-2"><Input label={a('sourceName')} className="flex-1" value={s.label} dir="auto" maxLength={200} onChange={(e) => set({ sources: setAt(f.sources, i, { label: e.target.value }) })} /><Input label={a('sourceUrl')} className="flex-1" type="url" dir="ltr" placeholder="https://" value={s.url} onChange={(e) => set({ sources: setAt(f.sources, i, { url: e.target.value }) })} /><IconButton label={a('remove')} onClick={() => set({ sources: f.sources.filter((_, n) => n !== i) })}><Trash2 size={18} /></IconButton></li>)}</ul>
            {fieldError(t, err, 'sources') && <p className="mt-2 text-sm text-danger">{a('sources')} : {fieldError(t, err, 'sources')}</p>}
            {f.sources.length < 10 && <Button look="soft" small className="mt-3" onClick={() => set({ sources: [...f.sources, { label: '', url: '' }] })}><Plus size={17} />{a('addSource')}</Button>}
          </fieldset>
        </div>
        <div className="space-y-5">
          <Select label={a('lang')} value={f.lang} onChange={(e) => set({ lang: e.target.value as 'ar' | 'fr' })}><option value="ar">العربية</option><option value="fr">Français</option></Select>
          <Select label={a('category')} required value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })} error={fieldError(t, err, 'categoryId')}><option value="" disabled>{a('choose')}</option>{cats?.filter((c) => c.isActive || c.id === f.categoryId).map((c) => <option key={c.id} value={c.id}>{pick(c.name, lang)}</option>)}</Select>
          <Select label={a('campaign')} value={f.campaignId} onChange={(e) => set({ campaignId: e.target.value })}><option value="">{t('common.none')}</option>{camps?.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select>
          <div><Check checked={f.isHighlighted} onChange={(e) => set({ isHighlighted: e.target.checked })} label={a('highlight')} /><Check checked={f.commentsEnabled} onChange={(e) => set({ commentsEnabled: e.target.checked })} label={a('allowComments')} /></div>
          <div className="grid gap-2">
            {!live && <Button busy={busy} disabled={uploading} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) void submit(true); }}>{a(!post ? 'publish' : dirty ? 'saveAndPublish' : post.status === 'draft' ? 'publish' : 'republish')}</Button>}
            <Button type="submit" look={live ? 'primary' : 'soft'} busy={busy} disabled={uploading || (!!post && !dirty)}>{!post || post.status === 'draft' ? a('saveDraft') : t('common.save')}</Button>
            {post && post.status !== 'draft' && <>{post.status !== 'hidden' && <Button look="soft" disabled={busy || dirty} onClick={() => setStatus('hidden')}>{a('hide')}</Button>}{post.status !== 'archived' && <Button look="soft" disabled={busy || dirty} onClick={() => setStatus('archived')}>{a('archive')}</Button>}</>}
            {post && <Button look="ghost" className="text-danger" onClick={() => setAsk(true)}>{t('common.delete')}</Button>}
          </div>
          {post && <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-t border-line pt-4 text-sm">{([['views', post.counts.views], ['likes', post.counts.reactions], ['comments', post.counts.comments], ['shares', post.counts.shares], ['saves', post.counts.saves]] as const).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{a(k)}</dt><dd className="font-medium tabular-nums">{num(v, lang)}</dd></div>)}</dl>}
        </div>
      </form>
      {ask && post && <Confirm title={a('deleteAsk')} text={a('deleteText')} action={t('common.delete')} busy={busy} onClose={() => setAsk(false)} onConfirm={async () => { setLeaving(true); if ((await run({ url: `/admin/posts/${post.id}`, method: 'DELETE' })).ok) { go('/admin/posts'); } else { setLeaving(false); setAsk(false); } }} />}
      {blocker.state === 'blocked' && <Confirm title={a('unsaved')} action={t('common.confirm')} onClose={() => blocker.reset()} onConfirm={() => blocker.proceed()} />}
    </>
  );
}
