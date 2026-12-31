import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { registry } from '../src/http/api';
import { ActivityLog, User } from '../src/models';
import { app, client, makeCategory, makeUser, PASSWORD, person, publish, signIn, tokenIn, useDb } from './helpers';
import request from 'supertest';

useDb('security');
const fake = 'a'.repeat(24);
const url = (p: string) => p.replace(/:\w+/g, fake);

describe('every route', () => {
  const PUBLIC = ['get /campaigns', 'get /campaigns/:slug', 'get /categories', 'get /config', 'post /auth/accept-invite', 'post /auth/login', 'post /auth/login/2fa', 'post /auth/logout', 'post /auth/refresh', 'post /auth/register', 'post /auth/reset-password'];
  const OPTIONAL = ['get /posts', 'get /posts/:id/comments', 'get /posts/:slug', 'post /events'];
  it('is public only if listed here', () => {
    const named = (a: string) => registry.filter((r) => r.access === a).map((r) => `${r.method} ${r.path}`).sort();
    expect(named('public')).toEqual(PUBLIC);
    expect(named('optional')).toEqual(OPTIONAL);
    for (const r of registry.filter((x) => x.path.startsWith('/admin'))) expect(r.access, r.path).toMatch(/:/);
  });
  it('refuses visitors, ordinary users, and suspended accounts', async () => {
    const visitor = client();
    const { c: user } = await person();
    const { c: suspended } = await person({ suspension: { reason: 'spam', endsAt: new Date(Date.now() + 864e5) } });
    for (const r of registry.filter((x) => !['public', 'optional'].includes(x.access))) {
      const m = (r.method === 'delete' ? 'del' : r.method) as 'get';
      expect((await visitor[m](url(r.path))).status, `visitor ${r.path}`).toBe(401);
      if (r.access.includes(':')) expect((await user[m](url(r.path))).status, `user ${r.method} ${r.path}`).toBe(403);
      if (r.access !== 'session') expect((await suspended[m](url(r.path))).body.error.code, `suspended ${r.path}`).toBe('ACCOUNT_RESTRICTED');
    }
    expect((await suspended.get('/me/status')).body.data).toMatchObject({ state: 'suspended', suspension: { reason: 'spam' } });
  });
});

describe('request protection', () => {
  it('refuses cross-site writes', async () => {
    const { c } = await person();
    expect((await c.agent.post('/api/v1/auth/logout-all')).body.error.code).toBe('CSRF_REJECTED');
    expect((await c.agent.post('/api/v1/auth/logout-all').set('x-requested-with', 'taw3iya').set('origin', 'https://evil.example')).status).toBe(403);
  });
  it('refuses query operators and unknown fields', async () => {
    expect((await client().post('/auth/login', { email: { $gt: '' }, password: { $gt: '' } })).status).toBe(400);
    expect((await client().get('/posts?category[$ne]=x')).status).toBe(400);
    const { c, user } = await person();
    expect((await c.patch('/me', { role: 'admin' })).status).toBe(400);
    expect((await User.findById(user._id))!.role).toBe('user');
  });
  it('sends security headers and hides internals', async () => {
    const r = await request(app).get('/api/v1/nope');
    expect(r.status).toBe(404);
    expect(r.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.body.error.requestId).toBe(r.headers['x-request-id']);
    expect((await client().get('/posts/%E0%A4%A')).status).toBeLessThan(500);
  });
});

describe('uploads', () => {
  it('accepts a real image, re-encodes it and drops metadata', async () => {
    const { c } = await person({ role: 'admin' });
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#0F766E' } }).withExif({ IFD0: { Copyright: 'secret-place' } }).jpeg().toBuffer();
    const send = (b: Buffer, name: string) => c.agent.post('/api/v1/admin/media').set('x-requested-with', 'taw3iya').attach('image', b, name);
    const ok = await send(png, 'a.jpg');
    expect(ok.body.data).toMatchObject({ width: 40, height: 30 });
    expect(ok.body.data.url).toMatch(/^\/uploads\/[\w-]+\.webp$/);
    const file = await request(app).get(ok.body.data.url).buffer().parse((res, cb) => { const d: Buffer[] = []; res.on('data', (x) => d.push(x)); res.on('end', () => cb(null, Buffer.concat(d))); });
    expect((await sharp(file.body).metadata()).exif).toBeUndefined();
    expect((await send(Buffer.from('<?php system($_GET[0]); ?>'), 'shell.jpg')).body.error.code).toBe('BAD_IMAGE');
    expect((await send(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>1</script></svg>'), 'x.png')).body.error.code).toBe('BAD_IMAGE');
    expect((await send(Buffer.alloc(6 * 1024 * 1024), 'big.jpg')).body.error.code).toBe('FILE_TOO_LARGE');
  });
});

describe('administrators', () => {
  it('can create an Admin only after confirming the password; the invitee chooses their own', async () => {
    await makeUser({ role: 'admin', isOwner: true, email: 'owner@test.dev' });
    const { user: admin, c } = await person({ role: 'admin' });
    const body = { displayName: 'New Admin', email: 'new-admin@test.dev', locale: 'fr' };
    expect((await c.post('/admin/admins', body)).body.error.code).toBe('STEP_UP_REQUIRED');
    await c.post('/auth/step-up', { password: PASSWORD });
    const invited = await c.post('/admin/admins', body);
    expect(invited.status).toBe(201);
    expect((await c.post('/admin/admins', body)).body.error.code).toBe('EMAIL_TAKEN');
    expect((await client().post('/auth/accept-invite', { token: tokenIn(invited.body.data.link), password: PASSWORD })).status).toBe(200);
    const made = await User.findOne({ email: body.email });
    expect(made).toMatchObject({ role: 'admin', isOwner: false });
    expect(made!.activatedAt).toBeTruthy();
    expect(await ActivityLog.exists({ action: 'admin.created', actorId: admin._id })).toBeTruthy();
  });
  it('cannot touch the owner or themselves', async () => {
    const owner = (await User.findOne({ isOwner: true }))!;
    const { user, c } = await person({ role: 'admin' }, { stepUp: true });
    for (const [id, codeName] of [[owner.id, 'OWNER_PROTECTED'], [user.id, 'NOT_ON_SELF']] as const) {
      const until = new Date(Date.now() + 864e5).toISOString();
      const all = [c.post(`/admin/users/${id}/ban`, { reason: 'because' }), c.post(`/admin/users/${id}/suspend`, { reason: 'because', until }), c.post(`/admin/users/${id}/demote`), c.del(`/admin/users/${id}`), c.post(`/admin/users/${id}/restore`)];
      for (const r of await Promise.all(all)) expect(r.body.error.code).toBe(codeName);
    }
    const o = await signIn(owner);
    expect((await o.del('/me', { password: PASSWORD })).body.error.code).toBe('OWNER_PROTECTED');
  });
  it('needs the password again to sanction another admin; demotion applies at once', async () => {
    const { user: victim, c: v } = await person({ role: 'admin' });
    const { c } = await person({ role: 'admin' });
    expect((await c.post(`/admin/users/${victim.id}/ban`, { reason: 'because' })).body.error.code).toBe('STEP_UP_REQUIRED');
    await c.post('/auth/step-up', { password: PASSWORD });
    expect((await c.post(`/admin/users/${victim.id}/demote`)).status).toBe(200);
    expect((await v.get('/admin/posts')).status).toBe(401);
  });
  it('suspends, bans and restores users with immediate effect', async () => {
    const { c } = await person({ role: 'admin' });
    const { user, c: u } = await person();
    const until = new Date(Date.now() + 864e5).toISOString();
    expect((await c.post(`/admin/users/${user.id}/suspend`, { reason: 'x', until })).status).toBe(400);
    expect((await c.post(`/admin/users/${user.id}/suspend`, { reason: 'insults', until })).status).toBe(200);
    expect((await u.get('/me/saved')).status).toBe(403);
    expect((await c.get('/admin/users?state=suspended')).body.data.map((x: any) => x.id)).toContain(user.id);
    await c.post(`/admin/users/${user.id}/restore`);
    expect((await u.get('/me/saved')).status).toBe(200);
    await c.post(`/admin/users/${user.id}/ban`, { reason: 'repeated insults' });
    expect((await u.get('/me')).status).toBe(401);
    const login = await client().post('/auth/login', { email: user.email, password: PASSWORD });
    expect(login.body.error).toMatchObject({ code: 'ACCOUNT_BANNED', details: { reason: 'repeated insults' } });
    // an expired suspension ends by itself
    const { c: past } = await person({ suspension: { reason: 'old', endsAt: new Date(Date.now() - 1000) } });
    expect((await past.get('/me/saved')).status).toBe(200);
  });
  it('never reveals who created a post', async () => {
    const { user, c } = await person({ role: 'admin', displayName: 'Hidden Author' });
    const cat = await makeCategory();
    await publish(c, cat.id);
    const list = await client().get('/posts');
    const one = await client().get(`/posts/${encodeURIComponent(list.body.data[0].slug)}`);
    for (const r of [list, one]) { expect(r.status).toBe(200); expect(r.text).not.toMatch(/createdBy|Hidden Author/); expect(r.text).not.toContain(user.id); }
    expect((await c.get('/admin/posts')).body.data[0].createdBy).toBe('Hidden Author');
  });
});
