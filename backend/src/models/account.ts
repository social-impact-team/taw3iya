import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { LANGS, ROLES, type AccountState } from '@shared';

const ref = (name: string) => ({ type: Schema.Types.ObjectId, ref: name, default: null });
const sanction = new Schema({ reason: String, by: ref('User'), startsAt: Date, endsAt: Date }, { _id: false });

const userSchema = new Schema({
  displayName: { type: String, required: true, maxlength: 60 },
  email: { type: String, required: true, lowercase: true, maxlength: 254 },
  passwordHash: { type: String, select: false },
  role: { type: String, enum: ROLES, default: 'user', required: true },
  isOwner: { type: Boolean, default: false },
  // Four independent states: activation, approval, suspension, ban.
  /** When the person chose a password. Empty while an invitation is waiting. Says nothing about owning the address. */
  activatedAt: { type: Date, default: null },
  approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', required: true },
  suspension: { type: sanction, default: null },
  ban: { type: sanction, default: null },
  sessionVersion: { type: Number, default: 0 },
  totp: { type: new Schema({ secret: String, enabledAt: Date, lastStep: Number, recovery: [String] }, { _id: false }), default: null, select: false },
  locale: { type: String, enum: LANGS, default: 'ar' },
  createdBy: ref('User'),
  deletedAt: { type: Date, default: null },
}, { timestamps: true });
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ isOwner: 1 }, { unique: true, partialFilterExpression: { isOwner: true } });
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ approvalStatus: 1, createdAt: -1 });
userSchema.index({ activatedAt: 1 });

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
export const User = model('User', userSchema);

export function accountState(u: Pick<UserDoc, 'activatedAt' | 'approvalStatus' | 'suspension' | 'ban'>, now = new Date()): AccountState {
  if (!u.activatedAt) return 'invited';
  if (u.ban) return 'banned';
  if (u.suspension?.endsAt && u.suspension.endsAt > now) return 'suspended';
  if (u.approvalStatus !== 'approved') return u.approvalStatus as 'pending' | 'rejected';
  return 'active';
}

// One document per login. The refresh secret is replaced on every use; presenting an old one revokes the login.
const sessionSchema = new Schema({
  userId: { ...ref('User'), required: true },
  tokenHash: { type: String, required: true },
  previousHash: { type: String, default: null },
  rotatedAt: { type: Date, default: null },
  stepUpAt: { type: Date, default: null },
  userAgent: { type: String, maxlength: 200 },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const Session = model('Session', sessionSchema);

export const TOKEN_TYPES = ['reset', 'invite'] as const;
const tokenSchema = new Schema({
  userId: { ...ref('User'), required: true },
  type: { type: String, enum: TOKEN_TYPES, required: true },
  tokenHash: { type: String, required: true },
  usedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
tokenSchema.index({ tokenHash: 1 }, { unique: true });
tokenSchema.index({ userId: 1, type: 1 });
tokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AuthToken = model('AuthToken', tokenSchema);
