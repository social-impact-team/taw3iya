import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { env } from '../config/env';

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const hmac = (key: string, v: string) => createHmac('sha256', key).update(v).digest('hex');
export const randomToken = () => randomBytes(32).toString('base64url');

const key = Buffer.from(env.DATA_KEY, 'hex');
export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}
export function decrypt(value: string) {
  const [iv, tag, body] = value.split('.').map((p) => Buffer.from(p, 'base64url'));
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString('utf8');
}

// Argon2id is the library default. At most two hashes run at once so a login flood
// cannot exhaust a small server.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
let running = 0;
const waiting: (() => void)[] = [];
async function limited<T>(fn: () => Promise<T>) {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r)); else running++;
  try { return await fn(); } finally { const next = waiting.shift(); if (next) next(); else running--; }
}
export const hashPassword = (p: string) => limited(() => hash(p, OPTIONS));
const dummy = hash('no such account', OPTIONS);
/** Takes the same time whether or not the account exists. */
export const checkPassword = async (stored: string | null | undefined, p: string) => {
  const target = stored ?? (await dummy);
  const ok = await limited(() => verify(target, p));
  return ok && !!stored;
};
