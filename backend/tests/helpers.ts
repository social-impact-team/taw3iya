import mongoose from 'mongoose';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, inject } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Category, User } from '../src/models';
import { encrypt, hashPassword } from '../src/utils/crypto';

export const PASSWORD = 'correct-horse-battery';
export const app = createApp();
const TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
export const code = (secret = TOTP_SECRET) => new OTPAuth.TOTP({ secret }).generate();

/** Each test file gets its own database on the shared test server. */
export function useDb(name: string) {
  beforeAll(async () => {
    const uri = new URL(inject('mongo'));
    uri.pathname = `/${name}`;
    await connectDb(uri.toString());
  });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
}
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
export function client() {
  const agent = request.agent(app);
  const call = (m: Method, p: string, body?: object) => {
    const r = agent[m](`/api/v1${p}`).set('x-requested-with', 'taw3iya').set('origin', 'http://localhost:5173').set('user-agent', 'Mozilla/5.0 (test browser)');
    return body ? r.send(body) : r;
  };
  return { agent, get: (p: string) => call('get', p), post: (p: string, b?: object) => call('post', p, b), put: (p: string, b?: object) => call('put', p, b), patch: (p: string, b?: object) => call('patch', p, b), del: (p: string, b?: object) => call('delete', p, b) };
}
export type Client = ReturnType<typeof client>;
let n = 0;
let hash: string | undefined;
export async function makeUser(o: Record<string, unknown> = {}) {
  hash ??= await hashPassword(PASSWORD);
  n++;
  const admin = o.role === 'admin';
  return User.create({
    displayName: `Person ${n}`, email: `person${n}@test.dev`, passwordHash: hash, activatedAt: new Date(), approvalStatus: 'approved',
    ...(admin ? { totp: { secret: encrypt(TOTP_SECRET), enabledAt: new Date(), lastStep: 0, recovery: [] } } : {}), ...o,
  } as never) as any;
}
export async function signIn(user: { email: string; id: string }, o: { stepUp?: boolean } = {}) {
  const c = client();
  const r = await c.post('/auth/login', { email: user.email, password: PASSWORD });
  if (r.body.data?.status === 'two_factor_required') {
    await User.updateOne({ _id: user.id }, { 'totp.lastStep': 0 }); // lets tests sign in twice within 30 s
    const s = await c.post('/auth/login/2fa', { challenge: r.body.data.challenge, code: code() });
    if (s.status !== 200) throw new Error(JSON.stringify(s.body));
  } else if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  if (o.stepUp) await c.post('/auth/step-up', { password: PASSWORD });
  return c;
}
export async function person(o: Record<string, unknown> = {}, s: { stepUp?: boolean } = {}) { const user = await makeUser(o); return { user, c: await signIn(user, s) }; }
export const tokenIn = (link: string) => link.split('#token=')[1];
export const makeCategory = (o: Record<string, unknown> = {}) => { n++; return Category.create({ name: { ar: `فئة ${n}`, fr: `Catégorie ${n}` }, slug: `cat-${n}`, icon: 'leaf', color: '#0F766E', ...o } as never) as any; };
export const postBody = (categoryId: string, o: Record<string, unknown> = {}) => ({ title: 'Un titre utile', description: 'Une description assez longue.', lang: 'fr', categoryId, ...o });
export async function publish(c: Client, categoryId: string, o: Record<string, unknown> = {}) {
  const r = await c.post('/admin/posts', postBody(categoryId, o));
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  const s = await c.patch(`/admin/posts/${r.body.data.id}/status`, { status: 'published' });
  if (s.status !== 200) throw new Error(JSON.stringify(s.body));
  return r.body.data.id as string;
}
