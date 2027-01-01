import { useEffect, useRef } from 'react';
import { useFeedInfiniteQuery, type FeedArgs } from '@/app/api';
import type { Post } from '@/app/types';
import { useT } from '@/i18n';
import type { Source } from '@/lib/events';
import { PostCard, PostSkeleton } from './PostCard';
import { Button, Empty, Failed } from './ui';

interface ListProps { q: { data?: { pages: { items: Post[] }[] }; isLoading: boolean; isError: boolean; error?: unknown; refetch: () => unknown; hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }; source: Source; emptyTitle?: string; emptyText?: string }
const GRID = 'grid items-start gap-4 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] sm:gap-6';
export function PostList({ q, source, emptyTitle, emptyText }: ListProps) {
  const { t } = useT();
  const end = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = q;
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || isError || !end.current) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && fetchNextPage(), { rootMargin: '800px' });
    io.observe(end.current);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
  if (q.isLoading) return <div className={GRID} role="status" aria-label={t('common.loading')}><PostSkeleton /><PostSkeleton /><PostSkeleton /></div>;
  const posts = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isError && !posts.length) return <Failed error={q.error} retry={q.refetch} />;
  if (!posts.length) return <Empty title={emptyTitle ?? t('feed.empty')} text={emptyText ?? t('feed.emptyHint')} />;
  return (
    <div className={GRID}>
      {posts.map((p, i) => <PostCard key={p.id} post={p} source={source} eager={i === 0} />)}
      <div ref={end} className="col-span-full flex justify-center py-4 text-muted">{hasNextPage ? <Button look="soft" busy={isFetchingNextPage} onClick={() => fetchNextPage()}>{t('feed.loadMore')}</Button> : <p>{t('feed.end')}</p>}</div>
    </div>
  );
}
export function Feed({ args, ...p }: { args: FeedArgs } & Omit<ListProps, 'q'>) { return <PostList q={useFeedInfiniteQuery(args)} {...p} />; }
