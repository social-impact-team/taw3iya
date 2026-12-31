import { useEffect, useRef } from 'react';
import type { z } from 'zod';
import type { schemas } from '@shared';

type Event = Omit<z.input<typeof schemas.events>['events'][number], 'eventId'>;
export type Source = NonNullable<Event['source']>;
const queue: (Event & { eventId: string })[] = [];
const uuid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));
const flush = () => {
  while (queue.length) {
    const events = queue.splice(0, 20);
    // keepalive lets the request finish while the page is closing
    void fetch('/api/v1/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', 'x-requested-with': 'taw3iya' }, body: JSON.stringify({ events }) }).catch(() => {});
  }
};
export const record = (e: Event) => { queue.push({ ...e, eventId: uuid() }); if (e.type !== 'post_view') flush(); };
if (typeof window !== 'undefined') {
  setInterval(flush, 10_000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
}

const seen = new Map<string, number>();
/** A view = at least half the post (or half the screen, for long posts) visible for 2 s in a visible tab. */
export function useViewTracking(postId: string, source: Source) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || Date.now() - (seen.get(postId) ?? 0) < 30 * 60_000) return;
    let timer: number | undefined;
    let inView = false;
    const update = () => {
      window.clearTimeout(timer);
      if (inView && !document.hidden) timer = window.setTimeout(() => { seen.set(postId, Date.now()); record({ type: 'post_view', postId, source }); stop(); }, 2000);
    };
    const io = new IntersectionObserver(([e]) => {
      const now = e.intersectionRatio >= 0.5 || e.intersectionRect.height >= window.innerHeight / 2;
      if (now !== inView) { inView = now; update(); }
    }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1] });
    const stop = () => { io.disconnect(); window.clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
    io.observe(el);
    document.addEventListener('visibilitychange', update);
    return stop;
  }, [postId, source]);
  return ref;
}
