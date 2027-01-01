import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { LIMITS } from '@shared';
import { useCommentsInfiniteQuery, useConfigQuery, usePostQuery } from '@/app/api';
import type { Comment, Post } from '@/app/types';
import { setMine, useApp, useMine } from '@/app/store';
import { Carousel, PostActions, PostHeader, PostSkeleton, TextPoster } from '@/components/PostCard';
import { Button, buttonClass, Confirm, Empty, Failed, IconButton, Skeleton, TextArea } from '@/components/ui';
import { useT } from '@/i18n';
import { useViewTracking } from '@/lib/events';
import { ago, dateTime } from '@/lib/format';
import { useMe, useSend, useTitle } from '@/lib/hooks';
import { campaignPath } from './public';

export function PostPage() {
  const { slug = '' } = useParams();
  const { t } = useT();
  const { data, isLoading, error, refetch } = usePostQuery(slug, { refetchOnMountOrArgChange: 30 });
  useTitle(data?.title);
  if (isLoading) return <div className="lg:w-3/5"><PostSkeleton /></div>;
  if ((error as { status?: number })?.status === 404) return <Empty page title={t('post.notFound')} text={t('post.notFoundHint')}><Link to="/" className={buttonClass()}>{t('notFound.home')}</Link></Empty>;
  if (!data) return <Failed error={error} retry={refetch} />;
  return <Detail key={data.id} post={data} />;
}
function Detail({ post }: { post: Post }) {
  const { t } = useT();
  const ref = useViewTracking(post.id, 'post');
  const box = useRef<HTMLDivElement>(null);
  const { hash } = useLocation();
  const toComments = () => { box.current?.scrollIntoView({ behavior: 'smooth' }); box.current?.querySelector('textarea')?.focus({ preventScroll: true }); };
  useEffect(() => { if (hash === '#comments') box.current?.scrollIntoView(); }, [hash]);
  return (
    <div className="items-start gap-8 pb-10 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]">
      <article ref={ref} className="border-line bg-white pb-5 sm:rounded-2xl sm:border">
        <PostHeader post={post} />
        {/* On large screens the picture leaves room for the buttons and the title. */}
        {post.images.length ? <div className="bg-mint lg:[&_img]:max-h-[calc(100dvh-17rem)]"><Carousel images={post.images} eager /></div> : <div aria-hidden className="lg:*:max-h-[calc(100dvh-17rem)] lg:*:w-full"><TextPoster post={post} /></div>}
        <PostActions post={post} source="post" onComment={toComments} />
        <div className="px-4 pt-1 sm:px-5" lang={post.lang} dir={post.lang === 'ar' ? 'rtl' : 'ltr'}>
          <h1 className="text-2xl font-bold leading-snug">{post.title}</h1>
          <p className="mt-3 whitespace-pre-line text-[1.0625rem] leading-loose">{post.description}</p>
          {!!post.sources.length && <section className="mt-5 border-t border-line pt-4"><h2 className="font-semibold">{post.lang === 'ar' ? 'المصادر' : 'Sources'}</h2><ul className="mt-1 list-inside list-disc">{post.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]">{s.label}</a></li>)}</ul></section>}
        </div>
        {post.campaign && <p className="mt-5 px-4 text-sm sm:px-5">{t('post.campaign')} : <Link to={campaignPath(post.campaign)} className="font-medium text-primary underline underline-offset-4"><bdi>{post.campaign.title}</bdi></Link></p>}
      </article>
      <div ref={box} id="comments" className="scroll-mt-20 px-4 pt-7 sm:px-0 lg:pt-2"><Comments post={post} /></div>
    </div>
  );
}
function Comments({ post }: { post: Post }) {
  const { t } = useT();
  const { me } = useMe();
  const loc = useLocation();
  const { data: config } = useConfigQuery();
  const q = useCommentsInfiniteQuery(post.id, { refetchOnMountOrArgChange: true });
  const { run, busy } = useSend();
  const d = useApp();
  const mine = useMine(post);
  const [text, setText] = useState('');
  const bump = (by: number) => d(setMine({ id: post.id, value: { ...mine, comments: Math.max(0, mine.comments + by) } }));
  const submit = async (e: FormEvent) => { e.preventDefault(); if (!text.trim()) return; const r = await run({ url: `/posts/${post.id}/comments`, method: 'POST', data: { body: text } }, { tags: ['Comments'] }); if (r.ok) { setText(''); bump(1); } };
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const open = post.commentsEnabled && config?.commentsEnabled !== false;
  return (
    <section aria-labelledby="ct">
      <h2 id="ct" className="mb-4 text-xl font-semibold">{t('comments.title')}</h2>
      {!open ? <p className="mb-5 rounded-xl bg-mint p-4">{t('comments.closed')}</p> : me ? (
        <form onSubmit={submit} className="mb-6"><TextArea label={t('comments.placeholder')} hideLabel placeholder={t('comments.placeholder')} dir="auto" value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMITS.comment} /><div className="mt-2 flex items-center justify-between"><span className="text-sm text-muted">{text.length > 800 && `${text.length} / ${LIMITS.comment}`}</span><Button type="submit" busy={busy} disabled={!text.trim()}>{t('comments.send')}</Button></div></form>
      ) : <Link to="/login" state={{ from: loc.pathname }} className={`${buttonClass('soft')} mb-6`}>{t('comments.login')}</Link>}
      {q.isLoading ? <Skeleton className="h-20" /> : q.isError && !items.length ? <Failed error={q.error} retry={q.refetch} /> : !items.length ? <p className="text-muted">{t('comments.empty')}</p> : <ul className="divide-y divide-line">{items.map((c) => <Row key={c.id} c={c} onRemoved={() => bump(-1)} />)}</ul>}
      {q.hasNextPage && <Button look="soft" className="mt-4" busy={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t('comments.older')}</Button>}
    </section>
  );
}
function Row({ c, onRemoved }: { c: Comment; onRemoved: () => void }) {
  const { t, lang } = useT();
  const { run, busy } = useSend();
  const [mode, setMode] = useState<'read' | 'edit' | 'delete'>('read');
  const [text, setText] = useState(c.body);
  const save = async (e: FormEvent) => { e.preventDefault(); if ((await run({ url: `/comments/${c.id}`, method: 'PATCH', data: { body: text } }, { tags: ['Comments'] })).ok) setMode('read'); };
  return (
    <li className="py-4">
      <div className="flex items-start justify-between gap-2">
        <p><bdi className="font-semibold">{c.author ?? t('comments.deletedUser')}</bdi> <time dateTime={c.createdAt} title={dateTime(c.createdAt, lang)} className="ms-1 text-sm text-muted">{ago(c.createdAt, lang)}{c.editedAt && ` · ${t('comments.edited')}`}</time></p>
        {c.mine && mode !== 'edit' && <span className="-mt-2.5 flex"><IconButton label={t('common.edit')} onClick={() => { setText(c.body); setMode('edit'); }}><Pencil size={17} /></IconButton><IconButton label={t('common.delete')} onClick={() => setMode('delete')}><Trash2 size={17} /></IconButton></span>}
      </div>
      {mode === 'edit' ? <form onSubmit={save} className="mt-1"><TextArea label={t('common.edit')} hideLabel dir="auto" autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMITS.comment} /><div className="mt-2 flex gap-2"><Button type="submit" small busy={busy} disabled={!text.trim()}>{t('common.save')}</Button><Button small look="ghost" onClick={() => setMode('read')}>{t('common.cancel')}</Button></div></form>
        : <p dir="auto" className="whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{c.body}</p>}
      {mode === 'delete' && <Confirm title={t('comments.deleteAsk')} action={t('common.delete')} busy={busy} onClose={() => setMode('read')} onConfirm={async () => { if ((await run({ url: `/comments/${c.id}`, method: 'DELETE' }, { tags: ['Comments'] })).ok) onRemoved(); setMode('read'); }} />}
    </li>
  );
}
