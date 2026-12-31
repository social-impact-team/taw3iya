import { env } from '../config/env';
import { hmac } from '../utils/crypto';

/**
 * Contract for the future Python service. NO MODEL EXISTS YET: with ML_SERVICE_URL empty this always returns null,
 * and callers must work without an answer.
 */
export const mlConfigured = () => !!(env.ML_SERVICE_URL && env.ML_SERVICE_SECRET);
export function signMlRequest(body: string, secret: string, timestamp = Date.now()) {
  return { 'content-type': 'application/json', 'x-timestamp': String(timestamp), 'x-signature': hmac(secret, `${timestamp}.${body}`) };
}
export async function callMl<T>(path: `/ml/v1/${string}`, payload: unknown): Promise<T | null> {
  if (!mlConfigured()) return null;
  const body = JSON.stringify(payload);
  try {
    const r = await fetch(env.ML_SERVICE_URL + path, { method: 'POST', body, headers: signMlRequest(body, env.ML_SERVICE_SECRET!), signal: AbortSignal.timeout(2000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}
