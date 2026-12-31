import { randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import { AppError } from '../../http/errors';
import { User, type UserDoc } from '../../models';
import { decrypt, encrypt, sha256 } from '../../utils/crypto';

const totp = (secret: string, label = 'account') => new OTPAuth.TOTP({ issuer: 'TAW3IYA', label, algorithm: 'SHA1', digits: 6, period: 30, secret });
const wrong = () => new AppError(400, 'CODE_INVALID', 'That code is not correct');

export async function beginSetup(user: UserDoc) {
  if (user.totp?.enabledAt) throw new AppError(409, 'TWO_FACTOR_ALREADY_ON', 'Two-factor login is already on');
  const secret = new OTPAuth.Secret({ size: 20 }).base32;
  await User.updateOne({ _id: user._id }, { totp: { secret: encrypt(secret), recovery: [] } });
  return { secret, uri: totp(secret, user.email).toString() };
}
export async function finishSetup(user: UserDoc, code: string) {
  if (!user.totp?.secret || user.totp.enabledAt) throw wrong();
  const delta = totp(decrypt(user.totp.secret)).validate({ token: code, window: 1 });
  if (delta === null) throw wrong();
  const recovery = Array.from({ length: 8 }, () => randomBytes(5).toString('hex'));
  await User.updateOne({ _id: user._id }, { 'totp.enabledAt': new Date(), 'totp.lastStep': Math.floor(Date.now() / 30_000) + delta, 'totp.recovery': recovery.map(sha256) });
  return recovery;
}
/** Accepts an authenticator code (each only once) or a single-use recovery code. */
export async function verifyCode(user: UserDoc, code: string) {
  if (!user.totp?.enabledAt || !user.totp.secret) throw wrong();
  const clean = code.replace(/[\s-]/g, '').toLowerCase();
  if (/^\d{6}$/.test(clean)) {
    const delta = totp(decrypt(user.totp.secret)).validate({ token: clean, window: 1 });
    if (delta === null) throw wrong();
    const step = Math.floor(Date.now() / 30_000) + delta;
    const r = await User.updateOne({ _id: user._id, 'totp.lastStep': { $lt: step } }, { 'totp.lastStep': step });
    if (!r.modifiedCount) throw wrong();
    return;
  }
  const r = await User.updateOne({ _id: user._id, 'totp.recovery': sha256(clean) }, { $pull: { 'totp.recovery': sha256(clean) } });
  if (!r.modifiedCount) throw wrong();
}
