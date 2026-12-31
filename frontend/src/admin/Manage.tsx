import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { CATEGORY_ICONS } from '@shared';
import { useActivityQuery, useAdminCampaignsQuery, useAdminCategoriesQuery, useAdminCommentsQuery } from '@/app/api';
import type { AdminCampaign, AdminCategory, AdminComment } from '@/app/types';
import { postPath } from '@/components/PostCard';
import { Badge, Button, Check, Confirm, cx, Dialog, Empty, errorText, Failed, fieldError, IconButton, Input, Pager, Select, Skeleton, TextArea } from '@/components/ui';
import { useT } from '@/i18n';
import type { ApiError } from '@/lib/http';
import { ago, date, num, pick } from '@/lib/format';
import { useSend } from '@/lib/hooks';
import { CategoryIcon } from '@/lib/icons';
import { ActivityLine, actionLabel } from '.';
import { compact, Filter, OneImage, PageHead, SearchFilter, Table, useParamsState, type Upload } from './shared';

const imageField = (now: Upload | null, before: Upload | null) => (now?.mediaId === before?.mediaId ? {} : { imageMediaId: now?.mediaId ?? null });

export function CategoriesAdmin() {
  const { t, lang } = useT();
  const { data, isLoading, error, refetch } = useAdminCategoriesQuery();
  const [edit, setEdit] = useState<AdminCategory | 'new'>();
  const [del, setDel] = useState<AdminCategory>();
  const [to, setTo] = useState('');
  const { run, busy } = useSend();
  const c = (k: string, o?: object) => t(`admin.categories.${k}`, o as never);
  return (
    <>
      <PageHead title={t('admin.nav.categories')}><Button onClick={() => setEdit('new')}><Plus size={19} />{c('new')}</Button></PageHead>
      {isLoading ? <Skeleton className="h-64" /> : error ? <Failed error={error} retry={refetch} /> : !data?.length ? <Empty title={c('empty')} /> : <Table caption={t('admin.nav.categories')} rows={data} cols={[
        { head: t('admin.users.name'), main: true, cell: (x) => <span className="flex items-center gap-3 font-medium"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: x.color }}><CategoryIcon name={x.icon} size={22} /></span><span>{x.name.fr}<span lang="ar" className="block font-normal text-muted">{x.name.ar}</span></span></span> },
        { head: t('admin.users.state'), cell: (x) => <Badge tone={x.isActive ? 'good' : 'plain'}>{c(x.isActive ? 'active' : 'inactive')}</Badge> }, { head: c('requires'), cell: (x) => t(x.requiresSources ? 'common.yes' : 'common.no') }, { head: t('admin.nav.posts'), end: true, cell: (x) => num(x.posts, lang) }, { head: c('order'), end: true, cell: (x) => x.order },
        { head: '', end: true, cell: (x) => <span className="whitespace-nowrap"><IconButton label={`${t('common.edit')} ${pick(x.name, lang)}`} onClick={() => setEdit(x)}><Pencil size={18} /></IconButton><IconButton label={`${t('common.delete')} ${pick(x.name, lang)}`} onClick={() => { setTo(''); setDel(x); }}><Trash2 size={18} /></IconButton></span> }]} />}
      {edit && <CategoryForm value={edit === 'new' ? undefined : edit} next={data?.length ?? 0} onClose={() => setEdit(undefined)} />}
      {del && <Confirm title={c('deleteAsk', { name: pick(del.name, lang) })} action={t('common.delete')} busy={busy} onClose={() => setDel(undefined)} onConfirm={async () => { if ((await run({ url: `/admin/categories/${del.id}`, method: 'DELETE', data: to ? { reassignTo: to } : {} }, { tags: ['Categories', 'AdminPosts', 'Feed', 'Post'], done: t('common.saved') })).ok) setDel(undefined); }}>{del.posts > 0 && <Select label={c('move', { n: del.posts })} value={to} onChange={(e) => setTo(e.target.value)}><option value="">{t('admin.posts.choose')}</option>{data?.filter((x) => x.id !== del.id).map((x) => <option key={x.id} value={x.id}>{pick(x.name, lang)}</option>)}</Select>}</Confirm>}
    </>
  );
}
function CategoryForm({ value: v, next, onClose }: { value?: AdminCategory; next: number; onClose: () => void }) {
  const { t } = useT();
  const c = (k: string) => t(`admin.categories.${k}`);
  const { run, busy } = useSend();
  const [err, setErr] = useState<ApiError>();
  const [icon, setIcon] = useState(v?.icon ?? CATEGORY_ICONS[0]);
  const [image, setImage] = useState<Upload | null>(v?.image ?? null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? '');
    const data = { name: { ar: s('nameAr'), fr: s('nameFr') }, description: { ar: s('descAr'), fr: s('descFr') }, icon, color: s('color'), order: Number(s('order')), isActive: f.has('active'), requiresSources: f.has('requires'), ...imageField(image, v?.image ?? null) };
    const r = await run({ url: `/admin/categories${v ? `/${v.id}` : ''}`, method: v ? 'PUT' : 'POST', data }, { quiet: true, tags: ['Categories', 'Feed', 'Post', 'AdminPosts'], done: t('common.saved') });
    if (r.ok) onClose(); else setErr(r.error);
  };
  return (
    <Dialog wide title={c(v ? 'edit' : 'new')} onClose={onClose}><form onSubmit={submit} className="space-y-4">
      {err && <p role="alert" className="text-danger">{errorText(t, err)}</p>}
      <div className="grid gap-4 sm:grid-cols-2"><Input label={c('nameFr')} name="nameFr" dir="ltr" defaultValue={v?.name.fr} required maxLength={60} error={fieldError(t, err, 'name.fr')} /><Input label={c('nameAr')} name="nameAr" dir="rtl" defaultValue={v?.name.ar} required maxLength={60} error={fieldError(t, err, 'name.ar')} /><TextArea label={c('descFr')} name="descFr" dir="ltr" defaultValue={v?.description.fr} maxLength={300} /><TextArea label={c('descAr')} name="descAr" dir="rtl" defaultValue={v?.description.ar} maxLength={300} /></div>
      <fieldset><legend className="mb-1.5 text-sm font-medium">{c('icon')}</legend><div className="flex flex-wrap gap-1.5">{CATEGORY_ICONS.map((i) => <button key={i} type="button" aria-pressed={icon === i} aria-label={i} onClick={() => setIcon(i)} className={cx('flex size-11 items-center justify-center rounded-xl', icon === i ? 'bg-primary text-white' : 'bg-mint hover:bg-line')}><CategoryIcon name={i} /></button>)}</div></fieldset>
      <div className="grid grid-cols-2 gap-4"><div><label htmlFor="cat-color" className="mb-1.5 block text-sm font-medium">{c('color')}</label><input id="cat-color" name="color" type="color" defaultValue={v?.color ?? '#0F766E'} className="h-11 w-full cursor-pointer rounded-xl border border-[#7fa49c] p-1" /></div><Input label={c('order')} name="order" type="number" min={0} max={999} defaultValue={v?.order ?? next} required /></div>
      <OneImage value={image} onChange={setImage} />
      <div><Check name="active" defaultChecked={v?.isActive ?? true} label={c('active')} hint={c('activeHint')} /><Check name="requires" defaultChecked={v?.requiresSources} label={c('requires')} /></div>
      <div className="flex justify-end gap-2"><Button look="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" busy={busy}>{t('common.save')}</Button></div>
    </form></Dialog>
  );
}
export function CampaignsAdmin() {
  const { t, lang } = useT();
  const { data, isLoading, error, refetch } = useAdminCampaignsQuery();
  const [edit, setEdit] = useState<AdminCampaign | 'new'>();
  const [del, setDel] = useState<AdminCampaign>();
  const { run, busy } = useSend();
  const c = (k: string) => t(`admin.campaigns.${k}`);
  return (
    <>
      <PageHead title={t('admin.nav.campaigns')}><Button onClick={() => setEdit('new')}><Plus size={19} />{c('new')}</Button></PageHead>
      {isLoading ? <Skeleton className="h-64" /> : error ? <Failed error={error} retry={refetch} /> : !data?.length ? <Empty title={c('empty')} /> : <Table caption={t('admin.nav.campaigns')} rows={data} cols={[
        { head: c('title'), main: true, cell: (x) => <bdi className="font-medium">{x.title}</bdi> }, { head: t('admin.users.state'), cell: (x) => (x.isPublished ? <Badge tone={x.phase === 'running' ? 'good' : 'plain'}>{t(`campaigns.${x.phase}`)}</Badge> : <Badge>{c('draft')}</Badge>) },
        { head: c('starts'), cell: (x) => date(x.startsAt, lang) }, { head: c('ends'), cell: (x) => date(x.endsAt, lang) }, { head: t('admin.nav.posts'), end: true, cell: (x) => num(x.posts, lang) },
        { head: '', end: true, cell: (x) => <span className="whitespace-nowrap"><IconButton label={`${t('common.edit')} ${x.title}`} onClick={() => setEdit(x)}><Pencil size={18} /></IconButton><IconButton label={`${t('common.delete')} ${x.title}`} onClick={() => setDel(x)}><Trash2 size={18} /></IconButton></span> }]} />}
      {edit && <CampaignForm value={edit === 'new' ? undefined : edit} onClose={() => setEdit(undefined)} />}
      {del && <Confirm title={c('deleteAsk')} text={c('deleteText')} action={t('common.delete')} busy={busy} onClose={() => setDel(undefined)} onConfirm={async () => { if ((await run({ url: `/admin/campaigns/${del.id}`, method: 'DELETE' }, { tags: ['Campaigns', 'Feed', 'Post', 'AdminPosts'], done: t('common.saved') })).ok) setDel(undefined); }} />}
    </>
  );
}
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
function CampaignForm({ value: v, onClose }: { value?: AdminCampaign; onClose: () => void }) {
  const { t } = useT();
  const c = (k: string) => t(`admin.campaigns.${k}`);
  const { run, busy } = useSend();
  const [err, setErr] = useState<ApiError>();
  const [image, setImage] = useState<Upload | null>(v?.image ?? null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const iso = (k: string) => new Date(String(f.get(k))).toISOString();
    const r = await run({ url: `/admin/campaigns${v ? `/${v.id}` : ''}`, method: v ? 'PUT' : 'POST', data: { title: f.get('title'), description: f.get('description'), startsAt: iso('startsAt'), endsAt: iso('endsAt'), isPublished: f.has('published'), isFeatured: f.has('featured'), ...imageField(image, v?.image ?? null) } }, { quiet: true, tags: ['Campaigns', 'Feed', 'Post'], done: t('common.saved') });
    if (r.ok) onClose(); else setErr(r.error);
  };
  return (
    <Dialog wide title={c(v ? 'edit' : 'new')} onClose={onClose}><form onSubmit={submit} className="space-y-4">
      {err && <p role="alert" className="text-danger">{errorText(t, err)}</p>}
      <Input label={c('title')} name="title" dir="auto" defaultValue={v?.title} required minLength={3} maxLength={160} error={fieldError(t, err, 'title')} /><TextArea label={c('description')} name="description" dir="auto" defaultValue={v?.description} maxLength={2000} />
      <div className="grid gap-4 sm:grid-cols-2"><Input label={c('starts')} name="startsAt" type="datetime-local" required defaultValue={local(v ? new Date(v.startsAt) : new Date())} /><Input label={c('ends')} name="endsAt" type="datetime-local" required defaultValue={local(v ? new Date(v.endsAt) : new Date(Date.now() + 30 * 864e5))} error={fieldError(t, err, 'endsAt')} /></div>
      <OneImage value={image} onChange={setImage} /><div><Check name="published" defaultChecked={v?.isPublished} label={c('published')} /><Check name="featured" defaultChecked={v?.isFeatured} label={c('featured')} /></div>
      <div className="flex justify-end gap-2"><Button look="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" busy={busy}>{t('common.save')}</Button></div>
    </form></Dialog>
  );
}
export function CommentsAdmin() {
  const { t, lang } = useT();
  const p = useParamsState();
  const { data, isLoading, isFetching, error, refetch } = useAdminCommentsQuery(compact({ page: p.page, status: p.get('status'), q: p.get('q') }), { refetchOnMountOrArgChange: true });
  const { run, busy } = useSend();
  const [del, setDel] = useState<AdminComment>();
  const c = (k: string) => t(`admin.comments.${k}`);
  const tags = ['AdminComments', 'Comments', 'Feed', 'Post'] as const;
  return (
    <>
      <PageHead title={t('admin.nav.comments')} />
      <div className="mb-4 flex flex-wrap gap-2"><SearchFilter label={t('common.search')} value={p.get('q')} onChange={(q) => p.set({ q })} /><Filter label={t('common.filter')} value={p.get('status')} onChange={(status) => p.set({ status })}><option value="">{t('common.all')}</option><option value="visible">{c('visible')}</option><option value="hidden">{c('hidden')}</option></Filter></div>
      {isLoading ? <Skeleton className="h-64" /> : error ? <Failed error={error} retry={refetch} /> : !data?.items.length ? <Empty title={c('empty')} /> : <><ul className={cx('divide-y divide-line', isFetching && 'opacity-60')}>{data.items.map((x) => (
        <li key={x.id} className="flex flex-wrap items-start justify-between gap-3 py-4"><div className="min-w-0 flex-1 basis-72"><p><bdi className="font-semibold">{x.author ?? t('comments.deletedUser')}</bdi> <span className="text-sm text-muted">{ago(x.createdAt, lang)}</span> {x.status === 'hidden' && <Badge tone="warn">{c('hidden')}</Badge>}</p><p dir="auto" className="mt-1 whitespace-pre-line [overflow-wrap:anywhere]">{x.body}</p>{x.post && <p className="mt-1 text-sm text-muted">{c('on')} <Link to={postPath(x.post)} className="text-primary underline underline-offset-4"><bdi>{x.post.title}</bdi></Link></p>}</div>
          <span className="flex gap-2"><Button small look="soft" disabled={busy} onClick={() => run({ url: `/admin/comments/${x.id}`, method: 'PATCH', data: { status: x.status === 'hidden' ? 'visible' : 'hidden' } }, { tags: [...tags] })}>{c(x.status === 'hidden' ? 'restore' : 'hide')}</Button><Button small look="ghost" className="text-danger" onClick={() => setDel(x)}>{t('common.delete')}</Button></span></li>))}</ul><Pager page={data.page} pages={data.pages} onPage={(page) => p.set({ page })} /></>}
      {del && <Confirm title={c('deleteAsk')} text={del.body.slice(0, 200)} action={t('common.delete')} busy={busy} onClose={() => setDel(undefined)} onConfirm={async () => { if ((await run({ url: `/admin/comments/${del.id}`, method: 'DELETE' }, { tags: [...tags] })).ok) setDel(undefined); }} />}
    </>
  );
}
export function ActivityPage() {
  const { t } = useT();
  const p = useParamsState();
  const { data, isLoading, isFetching, error, refetch } = useActivityQuery(compact({ page: p.page, action: p.get('action') }));
  const actions = Object.keys(t('admin.actions', { returnObjects: true }) as unknown as Record<string, string>);
  return (
    <>
      <PageHead title={t('admin.activity.title')}><Filter label={t('common.filter')} value={p.get('action')} onChange={(action) => p.set({ action })}><option value="">{t('admin.activity.all')}</option>{actions.map((x) => <option key={x} value={x}>{actionLabel(t, x)}</option>)}</Filter></PageHead>
      {isLoading ? <Skeleton className="h-64" /> : error ? <Failed error={error} retry={refetch} /> : !data?.items.length ? <Empty title={t('admin.activity.empty')} /> : <><ul className={cx('divide-y divide-line', isFetching && 'opacity-60')}>{data.items.map((x) => <li key={x.id} className="py-3"><ActivityLine a={x} />{x.changes && <details className="text-sm"><summary className="inline-block min-h-8 text-primary">{t('admin.activity.details')}</summary><pre dir="ltr" className="overflow-x-auto rounded-xl bg-mint p-3 text-start">{JSON.stringify(x.changes, null, 2)}</pre></details>}</li>)}</ul><Pager page={data.page} pages={data.pages} onPage={(page) => p.set({ page })} /></>}
    </>
  );
}
