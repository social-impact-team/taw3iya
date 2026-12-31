import { useCallback, useEffect } from 'react';
import type { AxiosRequestConfig } from 'axios';
import { useNavigate } from 'react-router';
import { api, useMeQuery, useSendMutation } from '@/app/api';
import { clearMine, toast, useApp } from '@/app/store';
import type { ApiError } from './http';
import { request, sessionHint } from './http';
import { errorText } from '@/components/ui';
import { useT } from '@/i18n';

type Tag = 'Me' | 'Feed' | 'Post' | 'Comments' | 'Saved' | 'Categories' | 'Campaigns' | 'AdminPosts' | 'AdminComments' | 'Users' | 'Settings' | 'Stats' | 'Config';
export function useTitle(title?: string) { useEffect(() => { document.title = title ? `${title} · TAW3IYA` : 'TAW3IYA · توعية'; }, [title]); }

/** Sends a change, refreshes what it affects, and reports the outcome. */
export function useSend() {
  const [send, state] = useSendMutation();
  const d = useApp();
  const { t } = useT();
  const run = useCallback(async (cfg: AxiosRequestConfig, o: { tags?: Tag[]; done?: string; quiet?: boolean } = {}): Promise<{ ok: true; data: any } | { ok: false; error: ApiError }> => {
    const r = await send(cfg);
    if (r.error) { const error = r.error as ApiError; if (!o.quiet) d(toast(errorText(t, error), 'error')); return { ok: false, error }; }
    if (o.tags) d(api.util.invalidateTags(o.tags));
    if (o.done) d(toast(o.done));
    return { ok: true, data: r.data };
  }, [send, d, t]);
  return { run, busy: state.isLoading };
}
export function useMe() { const q = useMeQuery(); return { me: q.data ?? null, ready: !q.isLoading, error: q.error, refetch: q.refetch }; }
/** After signing in or out nothing fetched for the previous person may remain. */
export function useSessionChange() {
  const d = useApp();
  return useCallback((signedIn: boolean) => { sessionHint.set(signedIn); d(clearMine()); d(api.util.resetApiState()); }, [d]);
}
export function useLogout() {
  const change = useSessionChange();
  const go = useNavigate();
  const d = useApp();
  const { t } = useT();
  return async () => {
    const r = await request({ url: '/auth/logout', method: 'POST' });
    if (r.error) { d(toast(errorText(t, r.error), 'error')); return; } // still signed in, so do not pretend otherwise
    go('/'); change(false);
  };
}
