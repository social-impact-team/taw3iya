import axios, { type AxiosError, type AxiosRequestConfig } from 'axios';

export interface ApiError { status: number; code: string; details?: any }
export const http = axios.create({ baseURL: '/api/v1', headers: { 'X-Requested-With': 'taw3iya' }, timeout: 30_000 });

// A hint only, so visitors who never signed in do not trigger pointless refresh calls. It grants nothing.
const HINT = 'taw3iya.session';
export const sessionHint = { get: () => localStorage.getItem(HINT) === '1', set: (on: boolean) => (on ? localStorage.setItem(HINT, '1') : localStorage.removeItem(HINT)) };

let refreshing: Promise<boolean> | null = null;
const refresh = () => (refreshing ??= http.post('/auth/refresh').then(() => true, (e: AxiosError) => { if (e.response?.status === 401) sessionHint.set(false); return false; }).finally(() => { refreshing = null; }));

let askPassword: () => Promise<boolean> = async () => false;
export const onStepUp = (fn: () => Promise<boolean>) => { askPassword = fn; };

const codeOf = async (e: AxiosError<any>) => {
  let d = e.response?.data;
  if (d instanceof Blob) { try { d = JSON.parse(await d.text()); } catch { d = null; } }
  return d?.error as { code: string; details?: unknown } | undefined;
};

/** One place for the two automatic recoveries: renewing an expired session, and asking for the password before sensitive actions. */
export async function request<T = any>(cfg: AxiosRequestConfig, tried: { refresh?: boolean; step?: boolean } = {}): Promise<{ data?: T; meta?: any; raw?: any; headers?: any; error?: ApiError }> {
  try {
    const r = await http.request(cfg);
    return { data: r.data?.data ?? null, meta: r.data?.meta, raw: r.data, headers: r.headers };
  } catch (err) {
    const e = err as AxiosError<any>;
    const body = await codeOf(e);
    if (e.response?.status === 401 && body?.code === 'UNAUTHENTICATED' && !tried.refresh && sessionHint.get() && (await refresh())) return request(cfg, { ...tried, refresh: true });
    if (body?.code === 'STEP_UP_REQUIRED' && !tried.step && (await askPassword())) return request(cfg, { ...tried, step: true });
    return { error: { status: e.response?.status ?? 0, code: body?.code ?? (e.response ? 'INTERNAL_ERROR' : 'NETWORK_ERROR'), details: body?.details } };
  }
}
