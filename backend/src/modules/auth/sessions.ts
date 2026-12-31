import type { Request, Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { env, isProd } from '../../config/env';
import { AuthToken, Session, User, type UserDoc } from '../../models';
import type { ClientSession, Types } from 'mongoose';
import { randomToken, sha256 } from '../../utils/crypto';
import { AppError } from '../../http/errors';

const ACCESS_MS = 10 * 60_000;
const REFRESH_MS = 14 * 864e5;
const GRACE_MS = 10_000;
const ACCESS = isProd ? '__Host-access' : 'access';
const REFRESH = 'refresh';
const base = { httpOnly: true, secure: isProd, sameSite: 'lax' as const };
const REFRESH_PATH = '/api/v1/auth';
const secret = new TextEncoder().encode(env.JWT_SECRET);

const sign = (claims: Record<string, unknown>, sub: string, aud: string, ms: number) =>
  new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setSubject(sub).setAudience(aud).setIssuedAt().setExpirationTime(new Date(Date.now() + ms)).sign(secret);
async function read(token: unknown, aud: string) {
  if (typeof token !== 'string') return null;
  try { return (await jwtVerify(token, secret, { audience: aud, algorithms: ['HS256'] })).payload as { sub: string; sid: string; sv: number }; } catch { return null; }
}

export const readAccessToken = (req: Request) => read(req.cookies?.[ACCESS], 'access');
export const signChallenge = (u: UserDoc) => sign({ sv: u.sessionVersion }, u.id, '2fa', 5 * 60_000);
export const readChallenge = (t: string) => read(t, '2fa');

async function setAccess(res: Response, user: UserDoc, sid: string) {
  res.cookie(ACCESS, await sign({ sid, sv: user.sessionVersion }, user.id, 'access', ACCESS_MS), { ...base, path: '/', maxAge: ACCESS_MS });
}
const setRefresh = (res: Response, sid: string, raw: string, expires: Date) => res.cookie(REFRESH, `${sid}.${raw}`, { ...base, path: REFRESH_PATH, expires });
export function clearCookies(res: Response) {
  res.clearCookie(ACCESS, { ...base, path: '/' });
  res.clearCookie(REFRESH, { ...base, path: REFRESH_PATH });
}

export async function startSession(req: Request, res: Response, user: UserDoc) {
  const raw = randomToken();
  const expiresAt = new Date(Date.now() + REFRESH_MS);
  const s = await Session.create({ userId: user._id, tokenHash: sha256(raw), expiresAt, userAgent: req.get('user-agent')?.slice(0, 200) });
  await setAccess(res, user, s.id);
  setRefresh(res, s.id, raw, expiresAt);
  return s.id as string;
}

export async function refreshSession(req: Request, res: Response) {
  const fail = () => { clearCookies(res); return new AppError(401, 'UNAUTHENTICATED', 'Please sign in'); };
  const [sid, raw] = String(req.cookies?.[REFRESH] ?? '').split('.');
  if (!/^[a-f\d]{24}$/.test(sid) || !raw) throw fail();
  const hash = sha256(raw);
  const next = randomToken();
  const now = new Date();
  // Atomic: of two simultaneous refreshes only one can rotate.
  let s = await Session.findOneAndUpdate(
    { _id: sid, tokenHash: hash, expiresAt: { $gt: now } },
    { tokenHash: sha256(next), previousHash: hash, rotatedAt: now },
    { returnDocument: 'after' },
  );
  const rotated = !!s;
  if (!s) {
    s = await Session.findOne({ _id: sid, expiresAt: { $gt: now } });
    if (!s) throw fail();
    const secondTab = s.previousHash === hash && s.rotatedAt && now.getTime() - s.rotatedAt.getTime() < GRACE_MS;
    if (!secondTab) {
      // An old token came back: treat the login as stolen.
      await Session.deleteOne({ _id: sid });
      req.log?.warn({ userId: String(s.userId) }, 'Refresh token reuse: session revoked');
      throw fail();
    }
  }
  const user = await User.findById(s.userId);
  if (!user || user.deletedAt) throw fail();
  await setAccess(res, user, s.id);
  if (rotated) setRefresh(res, s.id, next, s.expiresAt);
}

export async function endSession(req: Request, res: Response) {
  const sid = String(req.cookies?.[REFRESH] ?? '').split('.')[0];
  const claims = await readAccessToken(req);
  const id = claims?.sid ?? (/^[a-f\d]{24}$/.test(sid) ? sid : null);
  if (id) await Session.deleteOne({ _id: id });
  clearCookies(res);
  return claims?.sub;
}

/** Signs the user out everywhere at once: access tokens carry the version that is bumped here. */
export async function revokeAll(userId: Types.ObjectId, session?: ClientSession) {
  await User.updateOne({ _id: userId }, { $inc: { sessionVersion: 1 } }, { session });
  await Session.deleteMany({ userId }, { session });
}

// An administrator passes these links on by hand, so they last longer than an emailed link would.
const LIFETIME = { invite: 72 * 3600e3, reset: 24 * 3600e3 };
type TokenType = keyof typeof LIFETIME;
/** Issues a single-use token and invalidates earlier ones of the same type. Only the hash is stored. */
async function issueToken(userId: Types.ObjectId, type: TokenType) {
  const raw = randomToken();
  await AuthToken.deleteMany({ userId, type });
  await AuthToken.create({ userId, type, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + LIFETIME[type]) });
  return raw;
}
/** The token follows '#', which browsers never send to servers, so it stays out of access logs. */
export const accessLink = async (userId: Types.ObjectId, type: TokenType) => `${env.APP_URL}/${type === 'invite' ? 'accept-invite' : 'reset-password'}#token=${await issueToken(userId, type)}`;
export async function consumeToken(raw: string, type: TokenType) {
  const t = await AuthToken.findOneAndUpdate({ tokenHash: sha256(raw), type, usedAt: null, expiresAt: { $gt: new Date() } }, { usedAt: new Date() });
  const user = t && (await User.findOne({ _id: t.userId, deletedAt: null }).select('+passwordHash'));
  if (!user) throw new AppError(400, 'TOKEN_INVALID', 'This link is invalid or has expired');
  return user;
}
