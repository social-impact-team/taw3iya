import { Bookmark, ChevronLeft, ChevronRight, Heart, MessageCircle, Send } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { Image, Post } from '@/app/types';
import { setMine, toast, useApp, useMine, type Mine } from '@/app/store';
import { useT } from '@/i18n';
import { ago, dateTime, img, num, pick, srcSet } from '@/lib/format';
import { record, useViewTracking, type Source } from '@/lib/events';
import { useMe, useSend } from '@/lib/hooks';
import { CategoryIcon } from '@/lib/icons';
import { Arcs, Mark } from './Logo';
import { cx, IconButton } from './ui';

export const postPath = (p: { slug: string }) => `/p/${encodeURIComponent(p.slug)}`;

export function Carousel({ images, eager }: { images: Image[]; eager?: boolean }) {
  const { t } = useT();
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  // One height for all slides, from the first image, kept between tall portrait and wide landscape.
  const ratio = Math.min(1.91, Math.max(0.8, images[0].width / images[0].height));
  const go = (i: number) => strip.current?.children[i]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
  return (
    <div className="group relative bg-mint">
      <div ref={strip} tabIndex={images.length > 1 ? 0 : undefined} role={images.length > 1 ? 'region' : undefined} aria-label={images.length > 1 ? t('post.image', { n: at + 1, total: images.length }) : undefined}
        onScroll={(e) => { const el = e.currentTarget; setAt(Math.round(Math.abs(el.scrollLeft) / el.clientWidth)); }} className="flex snap-x snap-mandatory overflow-x-auto scrollbar-none">
        {images.map((i, n) => <img key={n} src={img(i.url, 800)} srcSet={srcSet(i.url)} sizes="(min-width: 1024px) 50vw, 100vw" alt={i.alt} width={i.width} height={i.height} loading={eager && n === 0 ? 'eager' : 'lazy'} decoding="async" style={{ aspectRatio: ratio }} className="w-full shrink-0 snap-start object-contain" />)}
      </div>
      {images.length > 1 && <>
        {at > 0 && <button type="button" aria-label={t('post.prevImage')} onClick={() => go(at - 1)} className="absolute start-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow"><ChevronLeft size={22} className="rtl:rotate-180" /></button>}
        {at < images.length - 1 && <button type="button" aria-label={t('post.nextImage')} onClick={() => go(at + 1)} className="absolute end-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow"><ChevronRight size={22} className="rtl:rotate-180" /></button>}
        <div aria-hidden className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">{images.map((_, n) => <span key={n} className={cx('h-2 rounded-full shadow-sm transition-all', n === at ? 'w-5 bg-white' : 'w-2 bg-white/65')} />)}</div>
      </>}
    </div>
  );
}

export function useEngagement(post: Post) {
  const mine = useMine(post);
  const d = useApp();
  const { me } = useMe();
  const { run } = useSend();
  const { t } = useT();
  const go = useNavigate();
  const loc = useLocation();
  const change = async (next: Partial<Mine>, method: 'PUT' | 'DELETE', path: string, data?: object) => {
    if (!me) { d(toast(t('post.loginToAct'))); go('/login', { state: { from: loc.pathname + loc.search } }); return; }
    d(setMine({ id: post.id, value: { ...mine, ...next } }));
    const r = await run({ url: `/posts/${post.id}/${path}`, method, data });
    if (!r.ok) d(setMine({ id: post.id, value: mine }));
  };
  return {
    mine,
    like: () => change({ liked: !mine.liked, reactions: Math.max(0, mine.reactions + (mine.liked ? -1 : 1)) }, mine.liked ? 'DELETE' : 'PUT', 'reaction', mine.liked ? undefined : {}),
    save: () => change({ saved: !mine.saved }, mine.saved ? 'DELETE' : 'PUT', 'save'),
    share: async (source: Source) => {
      const url = `${location.origin}${postPath(post)}`;
      try {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: post.title, url });
        else { await navigator.clipboard.writeText(url); d(toast(t('post.copied'))); }
        record({ type: 'share_clicked', postId: post.id, source });
      } catch (e) { if ((e as Error).name !== 'AbortError') d(toast(url)); }
    },
  };
}

export function PostHeader({ post }: { post: Post }) {
  const { lang } = useT();
  return (
    <header className="flex items-center gap-3 px-4 py-3">
      <Mark size={40} />
      <div className="min-w-0 flex-1"><p className="font-semibold leading-tight">TAW3IYA</p><time dateTime={post.publishedAt} title={dateTime(post.publishedAt, lang)} className="text-sm text-muted">{ago(post.publishedAt, lang)}</time></div>
      {post.category && <Link to={`/categories/${encodeURIComponent(post.category.slug)}`} className="flex min-h-9 items-center gap-1.5 rounded-full px-2 text-sm font-medium hover:bg-mint" style={{ color: post.category.color }}><CategoryIcon name={post.category.icon} size={17} />{pick(post.category.name, lang)}</Link>}
    </header>
  );
}
export function PostActions({ post, source, onComment }: { post: Post; source: Source; onComment?: () => void }) {
  const { t, lang } = useT();
  const { mine, like, save, share } = useEngagement(post);
  const go = useNavigate();
  return (
    <div className="flex items-center gap-0.5 px-2 pt-1.5">
      <IconButton label={t(mine.liked ? 'post.unlike' : 'post.like')} aria-pressed={mine.liked} onClick={like}><Heart size={25} className={cx(mine.liked && 'animate-like fill-danger text-danger')} /></IconButton>
      {mine.reactions > 0 && <span className="pe-2 text-sm font-medium"><span className="sr-only">{t('post.likes', { n: '' })}</span>{num(mine.reactions, lang)}</span>}
      <IconButton label={t('post.comment')} onClick={onComment ?? (() => go(`${postPath(post)}#comments`))}><MessageCircle size={25} className="rtl:-scale-x-100" /></IconButton>
      {mine.comments > 0 && <span className="pe-2 text-sm font-medium"><span className="sr-only">{t('post.comments', { n: '' })}</span>{num(mine.comments, lang)}</span>}
      <IconButton label={t('post.share')} onClick={() => share(source)}><Send size={23} className="rtl:-scale-x-100" /></IconButton>
      <IconButton label={t(mine.saved ? 'post.unsave' : 'post.save')} aria-pressed={mine.saved} onClick={save} className="ms-auto"><Bookmark size={25} className={cx(mine.saved && 'fill-primary text-primary')} /></IconButton>
    </div>
  );
}
/** Posts without a picture become a poster in their category's colour. */
export function TextPoster({ post }: { post: Post }) {
  return <div className="relative flex aspect-[4/3] items-end overflow-hidden p-6 text-white sm:p-8" style={{ background: post.category?.color ?? '#0F766E' }}><Arcs className="absolute -end-10 -top-10 w-3/4 text-white/15 ltr:-scale-x-100" /><p dir="auto" className="relative text-2xl font-semibold leading-snug text-balance sm:text-3xl">{post.title}</p></div>;
}
export function PostCard({ post, source, eager }: { post: Post; source: Source; eager?: boolean }) {
  const { t } = useT();
  const ref = useViewTracking(post.id, source);
  const [open, setOpen] = useState(false);
  const long = post.description.length > 180 || post.description.split('\n').length > 3;
  return (
    <article ref={ref} aria-labelledby={`t-${post.id}`} className="border-b border-line bg-white pb-4 sm:rounded-2xl sm:border">
      <PostHeader post={post} />
      {post.images.length ? <Carousel images={post.images} eager={eager} /> : <Link to={postPath(post)} tabIndex={-1} aria-hidden="true"><TextPoster post={post} /></Link>}
      <PostActions post={post} source={source} />
      <div className="px-4" lang={post.lang} dir={post.lang === 'ar' ? 'rtl' : 'ltr'}>
        <h3 id={`t-${post.id}`} className="text-lg font-semibold leading-snug"><Link to={postPath(post)} className="inline-block py-0.5 hover:text-primary">{post.title}</Link></h3>
        <p className={cx('mt-1 whitespace-pre-line leading-relaxed text-ink/90', !open && 'line-clamp-3')}>{post.description}</p>
      </div>
      {long && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mx-4 mt-1 min-h-8 font-medium text-primary">{t(open ? 'common.less' : 'common.more')}</button>}
    </article>
  );
}
export const PostSkeleton = () => { const S = 'animate-pulse bg-line/70'; return <div aria-hidden className="border-line pb-5 sm:rounded-2xl sm:border"><div className="flex items-center gap-3 p-4"><div className={`size-10 rounded-xl ${S}`} /><div className={`h-4 w-28 rounded ${S}`} /></div><div className={`aspect-square ${S}`} /><div className={`mx-4 mt-5 h-5 w-2/3 rounded ${S}`} /><div className={`mx-4 mt-3 h-4 rounded ${S}`} /></div>; };
