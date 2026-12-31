import { describe, expect, it } from 'vitest';
import { ActivityLog, AuthToken, RateCounter, Session, Settings, User } from '../src/models';
import { client, code, makeUser, PASSWORD, person, signIn, tokenIn, useDb } from './helpers';

useDb('auth');
const signup = (email: string, o = {}) => ({ displayName: 'Nadia', email, password: PASSWORD, locale: 'fr', ...o });

describe('registration', () => {
  it('signs the person in at once', async () => {
    const c = client();
    const r = await c.post('/auth/register', signup('A@test.dev '));
    expect([r.status, r.body.data.status]).toEqual([201, 'signed_in']);
    const me = await c.get('/me');
    expect(me.body.data).toMatchObject({ email: 'a@test.dev', role: 'user', state: 'active' });
    expect(JSON.stringify(me.body)).not.toMatch(/argon2|passwordHash/);
    expect((await client().post('/auth/login', { email: 'a@test.dev', password: PASSWORD })).status).toBe(200);
  });
  it('refuses an address in use without touching that account, and never accepts a role', async () => {
    const u = await makeUser();
    const again = await client().post('/auth/register', signup(u.email, { password: 'another-long-secret' }));
    expect([again.status, again.body.error.code, again.headers['set-cookie']]).toEqual([409, 'EMAIL_TAKEN', undefined]);
    expect((await client().post('/auth/login', { email: u.email, password: PASSWORD })).status).toBe(200);
    expect((await client().post('/auth/register', signup('evil@test.dev', { role: 'admin' }))).status).toBe(400);
    expect((await client().post('/auth/register', signup('w@test.dev', { password: 'password123' }))).status).toBe(400);
    expect(await User.exists({ email: { $in: ['evil@test.dev', 'w@test.dev'] } })).toBeNull();
  });
  it('creates one account when the same form is sent twice at once', async () => {
    const both = await Promise.all([client().post('/auth/register', signup('twice@test.dev')), client().post('/auth/register', signup('twice@test.dev'))]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });
  it('holds accounts for approval in manual mode', async () => {
    await RateCounter.deleteMany({}); // the tests above already used this address's hourly allowance
    await Settings.updateOne({ _id: 'site' }, { registrationMode: 'manual', minimumAge: 13 }, { upsert: true });
    expect((await client().post('/auth/register', signup('m@test.dev'))).body.error.code).toBe('AGE_NOT_CONFIRMED');
    const c = client();
    await c.post('/auth/register', signup('m@test.dev', { ageConfirmed: true }));
    await Settings.deleteMany({});
    expect((await c.get('/me/status')).body.data.state).toBe('pending');
    expect((await c.get('/me/saved')).body.error.code).toBe('ACCOUNT_RESTRICTED');
  });
});

describe('sessions', () => {
  const refreshOf = (r: { headers: Record<string, any> }) => (r.headers['set-cookie'] as string[]).find((x) => x.startsWith('refresh='))!.split(';')[0];
  it('rotates refresh tokens and revokes the login when an old one is replayed', async () => {
    const u = await makeUser();
    const c = client();
    const first = refreshOf(await c.post('/auth/login', { email: u.email, password: PASSWORD }));
    const second = refreshOf(await c.post('/auth/refresh'));
    expect(second).not.toBe(first);
    const third = refreshOf(await c.post('/auth/refresh'));
    const replay = await client().post('/auth/refresh').set('Cookie', first);
    expect(replay.status).toBe(401);
    expect(await Session.countDocuments({ userId: u._id })).toBe(0);
    expect((await client().post('/auth/refresh').set('Cookie', third)).status).toBe(401);
  });
  it('tolerates two tabs refreshing at once', async () => {
    const u = await makeUser();
    const cookie = refreshOf(await client().post('/auth/login', { email: u.email, password: PASSWORD }));
    const both = await Promise.all([client().post('/auth/refresh').set('Cookie', cookie), client().post('/auth/refresh').set('Cookie', cookie)]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
  });
  it('sets protected cookies and signs out', async () => {
    const u = await makeUser();
    const c = client();
    const r = await c.post('/auth/login', { email: u.email, password: PASSWORD });
    for (const k of r.headers['set-cookie'] as unknown as string[]) expect(k).toMatch(/HttpOnly.*SameSite=Lax/);
    await c.post('/auth/logout');
    expect((await c.get('/me')).status).toBe(401);
  });
  it('rejects forged tokens', async () => {
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 'a'.repeat(24), aud: 'access', sv: 0 })).toString('base64url')}.`;
    expect((await client().get('/me').set('Cookie', `access=${none}`)).status).toBe(401);
  });
});

describe('passwords', () => {
  it('resets with a one-time link from an administrator and signs out everywhere', async () => {
    const { user, c } = await person();
    const { c: admin } = await person({ role: 'admin' });
    const ask = () => admin.post(`/admin/users/${user.id}/access-link`);
    expect((await ask()).body.error.code).toBe('STEP_UP_REQUIRED');
    await admin.post('/auth/step-up', { password: PASSWORD });
    const old = tokenIn((await ask()).body.data.link);
    const { link } = (await ask()).body.data;
    expect(link).toContain('/reset-password#token=');
    const token = tokenIn(link);
    expect((await AuthToken.find().lean()).some((t) => t.tokenHash === token)).toBe(false);
    const reset = (t: string) => client().post('/auth/reset-password', { token: t, password: 'brand-new-secret-9' });
    expect((await reset(old)).body.error.code).toBe('TOKEN_INVALID'); // replaced by the newer link
    expect((await reset(token)).status).toBe(200);
    expect((await reset(token)).body.error.code).toBe('TOKEN_INVALID');
    expect((await c.get('/me')).status).toBe(401);
    expect((await client().post('/auth/login', { email: user.email, password: PASSWORD })).status).toBe(401);
    expect((await client().post('/auth/login', { email: user.email, password: 'brand-new-secret-9' })).status).toBe(200);
    const late = tokenIn((await ask()).body.data.link);
    await AuthToken.updateMany({}, { expiresAt: new Date(0) });
    expect((await reset(late)).body.error.code).toBe('TOKEN_INVALID');
  });
  it('never gives an administrator a link to the owner account', async () => {
    const owner = await makeUser({ role: 'admin', isOwner: true });
    const { c } = await person({ role: 'admin' }, { stepUp: true });
    expect((await c.post(`/admin/users/${owner.id}/access-link`)).body.error.code).toBe('OWNER_PROTECTED');
  });
  it('changes the password but keeps this device', async () => {
    const { user, c } = await person();
    const other = await signIn(user);
    expect((await c.post('/auth/change-password', { currentPassword: 'wrong', newPassword: 'brand-new-secret-9' })).body.error.code).toBe('BAD_PASSWORD');
    expect((await c.post('/auth/change-password', { currentPassword: PASSWORD, newPassword: 'brand-new-secret-9' })).status).toBe(200);
    expect((await c.get('/me')).status).toBe(200);
    expect((await other.get('/me')).status).toBe(401);
  });
  it('slows down guessing, even with the right password afterwards', async () => {
    const u = await makeUser();
    for (let i = 0; i < 5; i++) expect((await client().post('/auth/login', { email: u.email, password: 'nope' })).status).toBe(401);
    expect((await client().post('/auth/login', { email: u.email, password: PASSWORD })).status).toBe(429);
    expect(await ActivityLog.countDocuments({ action: 'auth.login_failed', targetId: u._id })).toBe(5);
    await RateCounter.deleteMany({});
  });
});

describe('two-factor login', () => {
  it('is mandatory for administrators and rejects replayed codes', async () => {
    const u = await makeUser({ role: 'admin', totp: null });
    const c = await signIn(u);
    expect((await c.get('/admin/posts')).body.error.code).toBe('TWO_FACTOR_SETUP_REQUIRED');
    expect((await c.post('/auth/2fa/setup')).body.error.code).toBe('STEP_UP_REQUIRED');
    await c.post('/auth/step-up', { password: PASSWORD });
    const { secret, qr } = (await c.post('/auth/2fa/setup')).body.data;
    expect(qr).toMatch(/^data:image\/png/);
    expect((await User.findById(u._id).select('+totp').lean())!.totp!.secret).not.toContain(secret);
    const used = code(secret);
    const { recoveryCodes } = (await c.post('/auth/2fa/enable', { code: used })).body.data;
    expect((await c.get('/admin/posts')).status).toBe(200);

    const d = client();
    const { challenge, status } = (await d.post('/auth/login', { email: u.email, password: PASSWORD })).body.data;
    expect(status).toBe('two_factor_required');
    expect((await d.get('/me')).status).toBe(401);
    expect((await d.post('/auth/login/2fa', { challenge, code: used })).body.error.code).toBe('CODE_INVALID');
    expect((await d.post('/auth/login/2fa', { challenge, code: recoveryCodes[0] })).status).toBe(200);
    expect((await client().post('/auth/login/2fa', { challenge, code: recoveryCodes[0] })).status).toBe(400);
  });
});
