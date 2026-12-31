import { useEffect, useRef } from 'react';
import { useFeedInfiniteQuery, type FeedArgs } from '@/app/api';
import type { Post } from '@/app/types';
import { useT } from '@/i18n';
import type { Source } from '@/lib/events';
import { PostCard, PostSkeleton } from './PostCard';
import { Button, Empty, Failed } from './ui';

interface ListProps { q: { data?: { pages: { items: Post[] }[] }; isLoading: boolean; isError: boolean; error?: unknown; refetch: () => unknown; hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }; source: Source; emptyTitle?: string; emptyText?: string }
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
  if (q.isLoading) return <div className="space-y-6" role="status" aria-label={t('common.loading')}><PostSkeleton /><PostSkeleton /></div>;
  const posts = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isError && !posts.length) return <Failed error={q.error} retry={q.refetch} />;
  if (!posts.length) return <Empty title={emptyTitle ?? t('feed.empty')} text={emptyText ?? t('feed.emptyHint')} />;
  return (
    <div className="space-y-4 sm:space-y-6">
      {posts.map((p, i) => <PostCard key={p.id} post={p} source={source} eager={i === 0} />)}
      <div ref={end} className="flex justify-center py-4 text-muted">{hasNextPage ? <Button look="soft" busy={isFetchingNextPage} onClick={() => fetchNextPage()}>{t('feed.loadMore')}</Button> : <p>{t('feed.end')}</p>}</div>
    </div>
  );
}
export function Feed({ args, ...p }: { args: FeedArgs } & Omit<ListProps, 'q'>) { return <PostList q={useFeedInfiniteQuery(args)} {...p} />; }
