import { Router } from 'express';
import QRCode from 'qrcode';
import { schemas } from '@shared';
import { clientKey, route } from '../../http/api';
import { AppError, conflict, forbidden, invalid } from '../../http/errors';
import { clearLimit, limitBy } from '../../http/limits';
import { checkHuman } from '../../integrations/turnstile';
import { accountState, getSettings, Session, User, type UserDoc } from '../../models';
import { checkPassword, hashPassword } from '../../utils/crypto';
import { logActivity } from '../activity/log';
import { track } from '../analytics/track';
import { privateUser } from '../users/serialize';
import { clearCookies, consumeToken, endSession, readChallenge, refreshSession, revokeAll, signChallenge, startSession } from './sessions';
import { beginSetup, finishSetup, verifyCode } from './twoFactor';

export const authRouter = Router();
const MIN = 60_000;
const HOUR = 60 * MIN;
const accepted = { ok: true };

route(authRouter, 'post', '/auth/accept-invite', { access: 'public', body: schemas.tokenPassword }, async ({ req, body }) => {
  await limitBy(`verify:${clientKey(req)}`, 30, HOUR);
  const passwordHash = await hashPassword(body.password);
  const user = await consumeToken(body.token, 'invite');
  if (user.activatedAt) throw invalid('TOKEN_INVALID', 'This link is invalid or has expired');
  user.set({ passwordHash, activatedAt: new Date() });
  await user.save();
  await logActivity({ actorId: user._id, action: 'user.invite_accepted', targetType: 'user', targetId: user._id, targetLabel: user.displayName, requestId: req.id });
  await track('user_activated', { userId: user._id });
  return accepted;
});

async function signIn(req: Parameters<typeof startSession>[0], res: Parameters<typeof startSession>[1], user: UserDoc) {
  await startSession(req, res, user);
  await logActivity({ actorId: user._id, action: 'auth.login', targetType: 'user', targetId: user._id, targetLabel: user.displayName, requestId: req.id });
  if (accountState(user) === 'active') await track('login', { userId: user._id });
  return { status: 'signed_in', user: privateUser(user) };
}

// The site sends no email, so an address is only a sign-in name: nothing proves that it belongs to the person.
route(authRouter, 'post', '/auth/register', { access: 'public', body: schemas.register, status: 201 }, async ({ req, res, body }) => {
  await limitBy(`register:${clientKey(req)}`, 5, HOUR);
  await checkHuman(body.turnstileToken, req.ip);
  const settings = await getSettings();
  if (settings.minimumAge && !body.ageConfirmed) throw invalid('AGE_NOT_CONFIRMED', 'Please confirm your age');
  const passwordHash = await hashPassword(body.password);
  const taken = () => conflict('EMAIL_TAKEN', 'An account with this email already exists');
  if (await User.exists({ email: body.email })) throw taken();
  const user = await User.create({ displayName: body.displayName, email: body.email, passwordHash, locale: body.locale, activatedAt: new Date(), approvalStatus: settings.registrationMode === 'auto' ? 'approved' : 'pending' })
    .catch((e) => { throw e.code === 11000 ? taken() : e; }); // two registrations at the same moment
  await logActivity({ actorId: user._id, action: 'user.registered', targetType: 'user', targetId: user._id, targetLabel: user.displayName, requestId: req.id });
  await track('user_registered', { userId: user._id });
  await track('user_activated', { userId: user._id });
  return signIn(req, res, user as unknown as UserDoc);
});

route(authRouter, 'post', '/auth/login', { access: 'public', body: schemas.login }, async ({ req, res, body }) => {
  const accountKey = `login:${body.email}`;
  await limitBy(`login-ip:${clientKey(req)}`, 20, 15 * MIN);
  await limitBy(accountKey, 5, 15 * MIN);
  const user = await User.findOne({ email: body.email, deletedAt: null }).select('+passwordHash +totp');
  if (!(await checkPassword(user?.passwordHash, body.password)) || !user) {
    await logActivity({ actorId: user?._id, action: 'auth.login_failed', targetType: 'user', targetId: user?._id, targetLabel: user?.displayName, requestId: req.id });
    throw new AppError(401, 'BAD_CREDENTIALS', 'Email or password is incorrect');
  }
  await clearLimit(accountKey);
  // Account state is revealed only after a correct password.
  const state = accountState(user);
  if (state === 'banned') throw new AppError(403, 'ACCOUNT_BANNED', 'This account is banned', { reason: user.ban?.reason });
  if (user.totp?.enabledAt) return { status: 'two_factor_required', challenge: await signChallenge(user) };
  return signIn(req, res, user);
});

route(authRouter, 'post', '/auth/login/2fa', { access: 'public', body: schemas.twoFactorLogin }, async ({ req, res, body }) => {
  const claims = await readChallenge(body.challenge);
  const user = claims && (await User.findOne({ _id: claims.sub, sessionVersion: claims.sv, deletedAt: null }).select('+totp'));
  if (!user) throw new AppError(401, 'CHALLENGE_EXPIRED', 'Please sign in again');
  await limitBy(`2fa:${user.id}`, 5, 15 * MIN);
  await verifyCode(user, body.code);
  await clearLimit(`2fa:${user.id}`);
  if (accountState(user) === 'banned') throw forbidden('ACCOUNT_BANNED', 'This account is banned');
  return signIn(req, res, user);
});

route(authRouter, 'post', '/auth/refresh', { access: 'public', limit: { max: 60, windowMs: MIN } }, async ({ req, res }) => { await refreshSession(req, res); return accepted; });

route(authRouter, 'post', '/auth/logout', { access: 'public' }, async ({ req, res }) => {
  const userId = await endSession(req, res);
  if (userId) await logActivity({ actorId: userId, action: 'auth.logout', targetType: 'user', targetId: userId, requestId: req.id });
});
route(authRouter, 'post', '/auth/logout-all', { access: 'session' }, async ({ req, res, auth }) => {
  await revokeAll(auth.user._id);
  clearCookies(res);
  await logActivity({ actorId: auth.user._id, action: 'auth.logout_all', targetType: 'user', targetId: auth.user._id, requestId: req.id });
});

route(authRouter, 'post', '/auth/reset-password', { access: 'public', body: schemas.tokenPassword }, async ({ req, body }) => {
  await limitBy(`verify:${clientKey(req)}`, 30, HOUR);
  const passwordHash = await hashPassword(body.password);
  const user = await consumeToken(body.token, 'reset');
  await User.updateOne({ _id: user._id }, { passwordHash });
  await revokeAll(user._id);
  await clearLimit(`login:${user.email}`);
  await logActivity({ actorId: user._id, action: 'auth.password_reset', targetType: 'user', targetId: user._id, targetLabel: user.displayName, requestId: req.id });
  return accepted;
});

async function confirmPassword(user: UserDoc, password: string) {
  await limitBy(`stepup:${user.id}`, 5, 15 * MIN);
  const full = await User.findById(user._id).select('+passwordHash');
  if (!(await checkPassword(full?.passwordHash, password))) throw invalid('BAD_PASSWORD', 'The password is incorrect');
  await clearLimit(`stepup:${user.id}`);
}
route(authRouter, 'post', '/auth/step-up', { access: 'user', body: schemas.passwordOnly }, async ({ auth, body }) => {
  await confirmPassword(auth.user, body.password);
  await Session.updateOne({ _id: auth.sessionId }, { stepUpAt: new Date() });
  return accepted;
});
route(authRouter, 'post', '/auth/change-password', { access: 'user', body: schemas.changePassword }, async ({ req, res, auth, body }) => {
  await confirmPassword(auth.user, body.currentPassword);
  await User.updateOne({ _id: auth.user._id }, { passwordHash: await hashPassword(body.newPassword) });
  await revokeAll(auth.user._id);
  await startSession(req, res, (await User.findById(auth.user._id))!); // keep this device signed in
  await logActivity({ actorId: auth.user._id, action: 'auth.password_changed', targetType: 'user', targetId: auth.user._id, requestId: req.id });
  return accepted;
});

route(authRouter, 'post', '/auth/2fa/setup', { access: 'user', stepUp: true }, async ({ auth }) => {
  const { secret, uri } = await beginSetup(auth.user);
  return { secret, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
});
route(authRouter, 'post', '/auth/2fa/enable', { access: 'user', body: schemas.code }, async ({ req, res, auth, body }) => {
  await limitBy(`2fa:${auth.user.id}`, 5, 15 * MIN);
  const recoveryCodes = await finishSetup(auth.user, body.code);
  await clearLimit(`2fa:${auth.user.id}`);
  await revokeAll(auth.user._id); // sessions opened without a code must not survive
  await startSession(req, res, (await User.findById(auth.user._id))!);
  await logActivity({ actorId: auth.user._id, action: 'auth.2fa_enabled', targetType: 'user', targetId: auth.user._id, targetLabel: auth.user.displayName, requestId: req.id });
  return { recoveryCodes };
});
