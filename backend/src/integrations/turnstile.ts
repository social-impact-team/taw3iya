import { env } from '../config/env';
import { AppError } from '../http/errors';

export async function checkHuman(token: string | undefined, ip: string | undefined) {
  if (!env.TURNSTILE_SECRET_KEY) return;
  let ok = false;
  if (token) {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', signal: AbortSignal.timeout(8000), body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token, ...(ip ? { remoteip: ip } : {}) }),
    }).catch(() => null);
    ok = !!(r?.ok && ((await r.json()) as { success: boolean }).success);
  }
  if (!ok) throw new AppError(400, 'HUMAN_CHECK_FAILED', 'Please complete the verification and try again');
}
