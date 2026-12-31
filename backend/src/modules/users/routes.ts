import { Router } from 'express';
import { schemas } from '@shared';
import { inTransaction } from '../../config/db';
import { type Auth, Page, requireStepUp, route } from '../../http/api';
import { conflict, forbidden, invalid, notFound } from '../../http/errors';
import { limitBy } from '../../http/limits';
import { Comment, Reaction, SavedPost, User, type UserDoc } from '../../models';
import { checkPassword } from '../../utils/crypto';
import { escapeRegex } from '../../utils/text';
import { logActivity } from '../activity/log';
import { accessLink, clearCookies, revokeAll } from '../auth/sessions';
import { adminUser, privateUser } from './serialize';
import { eraseUser } from './service';

export const usersRouter = Router();
const r = usersRouter;

// --- Own account ---------------------------------------------------------------
route(r, 'get', '/me', { access: 'session' }, ({ auth }) => privateUser(auth.user));
route(r, 'get', '/me/status', { access: 'session' }, ({ auth: { user, state } }) => ({
  state, approval: user.approvalStatus,
  suspension: state === 'suspended' ? { reason: user.suspension!.reason, endsAt: user.suspension!.endsAt } : null,
}));
route(r, 'patch', '/me', { access: 'user', body: schemas.profile }, async ({ auth, body }) => {
  auth.user.set(body);
  await auth.user.save();
  return privateUser(auth.user);
});
route(r, 'get', '/me/export', { access: 'user', limit: { max: 5, windowMs: 3600e3 } }, async ({ auth }) => {
  const q = { userId: auth.user._id };
  const post = { path: 'postId', select: 'title slug' };
  const pick = (x: any) => ({ post: x.postId?.title, slug: x.postId?.slug, at: x.createdAt });
  const [reactions, saved, comments] = await Promise.all([Reaction.find(q).populate(post).lean(), SavedPost.find(q).populate(post).lean(), Comment.find({ ...q, status: { $ne: 'deleted' } }).populate(post).lean()]);
  return { profile: privateUser(auth.user), reactions: reactions.map(pick), saved: saved.map(pick), comments: comments.map((c) => ({ ...pick(c), body: c.body })) };
});
route(r, 'delete', '/me', { access: 'user', body: schemas.passwordOnly }, async ({ req, res, auth, body }) => {
  if (auth.user.isOwner) throw forbidden('OWNER_PROTECTED', 'The owner account cannot be deleted');
  await limitBy(`stepup:${auth.user.id}`, 5, 15 * 60_000);
  const full = await User.findById(auth.user._id).select('+passwordHash');
  if (!(await checkPassword(full?.passwordHash, body.password))) throw invalid('BAD_PASSWORD', 'The password is incorrect');
  await inTransaction(async (session) => {
    await eraseUser(auth.user._id, session);
    await logActivity({ actorId: auth.user._id, action: 'user.self_deleted', targetType: 'user', targetId: auth.user._id, requestId: req.id }, session);
  });
  clearCookies(res);
});

// --- Administration ---------------------------------------------------------------
const PAGE = 20;
const by = [{ path: 'suspension.by', select: 'displayName' }, { path: 'ban.by', select: 'displayName' }];
route(r, 'get', '/admin/users', { access: 'users:read', query: schemas.adminUsers }, async ({ query: q }) => {
  const now = new Date();
  const activated = { activatedAt: { $ne: null } };
  const notSuspended = { $nor: [{ 'suspension.endsAt': { $gt: now } }] };
  const states: Record<string, object> = {
    invited: { activatedAt: null }, banned: { ...activated, ban: { $ne: null } }, suspended: { ...activated, ban: null, 'suspension.endsAt': { $gt: now } },
    pending: { ...activated, ban: null, ...notSuspended, approvalStatus: 'pending' }, rejected: { ...activated, ban: null, ...notSuspended, approvalStatus: 'rejected' },
    active: { ...activated, ban: null, ...notSuspended, approvalStatus: 'approved' },
  };
  const f: Record<string, unknown> = { deletedAt: null, ...(q.role ? { role: q.role } : {}), ...(q.state ? states[q.state] : {}) };
  if (q.q) { const rx = { $regex: escapeRegex(q.q), $options: 'i' }; f.$or = [{ displayName: rx }, { email: rx }]; }
  const [rows, total] = await Promise.all([User.find(f as never).select('+totp').sort({ createdAt: -1 }).skip((q.page - 1) * PAGE).limit(PAGE).populate(by).lean(), User.countDocuments(f as never)]);
  return new Page(rows.map(adminUser), { page: q.page, pages: Math.max(1, Math.ceil(total / PAGE)), total });
});

async function invite(auth: Auth, body: { displayName: string; email: string; locale: 'ar' | 'fr' }, role: 'user' | 'admin', requestId: unknown) {
  if (await User.exists({ email: body.email })) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
  // Created by an administrator, so already approved; the link lets the person choose a password. It is shown once.
  const user = await User.create({ ...body, role, approvalStatus: 'approved', createdBy: auth.user._id } as never) as unknown as UserDoc;
  await logActivity({ actorId: auth.user._id, action: role === 'admin' ? 'admin.created' : 'user.created', targetType: 'user', targetId: user._id, targetLabel: user.displayName, requestId });
  return { id: user.id, link: await accessLink(user._id, 'invite') };
}
route(r, 'post', '/admin/users', { access: 'users:create', body: schemas.createAccount, status: 201 }, ({ req, auth, body }) => invite(auth, body, 'user', req.id));
route(r, 'post', '/admin/admins', { access: 'admins:manage', body: schemas.createAccount, status: 201, stepUp: true }, async ({ req, auth, body }) => {
  await limitBy(`admins:${auth.user.id}`, 5, 864e5);
  return invite(auth, body, 'admin', req.id);
});

/** Rules every action on another account must pass, in one place. */
async function target(auth: Auth, id: string, sensitive = false) {
  const u = await User.findOne({ _id: id, deletedAt: null });
  if (!u) throw notFound('USER');
  if (u.isOwner) throw forbidden('OWNER_PROTECTED', 'The owner account is protected');
  if (u.id === auth.user.id) throw forbidden('NOT_ON_SELF', 'You cannot do this to your own account');
  if (sensitive || u.role === 'admin') await requireStepUp(auth);
  return u;
}
async function act(auth: Auth, u: UserDoc, action: string, set: object, o: { requestId: unknown; changes?: Record<string, unknown>; revoke?: boolean }) {
  await inTransaction(async (session) => {
    await User.updateOne({ _id: u._id }, { $set: set }, { session });
    if (o.revoke) await revokeAll(u._id, session);
    await logActivity({ actorId: auth.user._id, action, targetType: 'user', targetId: u._id, targetLabel: u.displayName, changes: o.changes, requestId: o.requestId }, session);
  });
}
/** For someone who never used the invitation, or forgot the password. The administrator hands the link over personally. */
route(r, 'post', '/admin/users/:id/access-link', { access: 'users:create', stepUp: true }, async ({ req, auth, params }) => {
  const u = await target(auth, params.id, true);
  await limitBy(`links:${auth.user.id}`, 20, 3600e3);
  const link = await accessLink(u._id, u.activatedAt ? 'reset' : 'invite');
  await logActivity({ actorId: auth.user._id, action: 'user.link_created', targetType: 'user', targetId: u._id, targetLabel: u.displayName, requestId: req.id });
  return { link };
});
route(r, 'post', '/admin/users/:id/approve', { access: 'users:approve' }, async ({ req, auth, params }) => {
  const u = await target(auth, params.id);
  await act(auth, u, 'user.approved', { approvalStatus: 'approved' }, { requestId: req.id });
  return { ok: true };
});
route(r, 'post', '/admin/users/:id/reject', { access: 'users:approve', body: schemas.reason }, async ({ req, auth, params, body }) => {
  const u = await target(auth, params.id);
  if (u.approvalStatus !== 'pending') throw conflict('NOT_PENDING', 'This registration is not pending');
  await act(auth, u, 'user.rejected', { approvalStatus: 'rejected' }, { requestId: req.id, changes: { reason: body.reason } });
  return { ok: true };
});
route(r, 'post', '/admin/users/:id/suspend', { access: 'users:sanction', body: schemas.suspend }, async ({ req, auth, params, body }) => {
  const endsAt = new Date(body.until);
  if (endsAt <= new Date()) throw invalid('BAD_DATE', 'Choose a date in the future');
  const u = await target(auth, params.id);
  await act(auth, u, 'user.suspended', { suspension: { reason: body.reason, by: auth.user._id, startsAt: new Date(), endsAt } }, { requestId: req.id, changes: { reason: body.reason, until: endsAt } });
  return { ok: true };
});
route(r, 'post', '/admin/users/:id/ban', { access: 'users:sanction', body: schemas.reason }, async ({ req, auth, params, body }) => {
  const u = await target(auth, params.id);
  await act(auth, u, 'user.banned', { ban: { reason: body.reason, by: auth.user._id, startsAt: new Date(), endsAt: null } }, { requestId: req.id, changes: { reason: body.reason }, revoke: true });
  return { ok: true };
});
route(r, 'post', '/admin/users/:id/restore', { access: 'users:sanction' }, async ({ req, auth, params }) => {
  const u = await target(auth, params.id);
  if (!u.ban && !u.suspension) throw conflict('NOT_SANCTIONED', 'This account has no restriction');
  await act(auth, u, u.ban ? 'user.unbanned' : 'user.unsuspended', { ban: null, suspension: null }, { requestId: req.id });
  return { ok: true };
});
route(r, 'post', '/admin/users/:id/promote', { access: 'admins:manage', stepUp: true }, async ({ req, auth, params }) => {
  const u = await target(auth, params.id, true);
  if (u.role === 'admin') throw conflict('ALREADY_ADMIN', 'Already an administrator');
  if (!u.activatedAt || u.ban || u.approvalStatus !== 'approved' || (u.suspension?.endsAt && u.suspension.endsAt > new Date())) throw conflict('NOT_ELIGIBLE', 'Only active accounts can be promoted');
  await limitBy(`admins:${auth.user.id}`, 5, 864e5);
  await act(auth, u, 'admin.promoted', { role: 'admin' }, { requestId: req.id, revoke: true });
  return { ok: true };
});
route(r, 'post', '/admin/users/:id/demote', { access: 'admins:manage', stepUp: true }, async ({ req, auth, params }) => {
  const u = await target(auth, params.id, true);
  if (u.role !== 'admin') throw conflict('NOT_ADMIN', 'Not an administrator');
  await act(auth, u, 'admin.demoted', { role: 'user' }, { requestId: req.id, revoke: true });
  return { ok: true };
});
route(r, 'delete', '/admin/users/:id', { access: 'users:delete', stepUp: true }, async ({ req, auth, params }) => {
  const u = await target(auth, params.id, true);
  const { displayName, role } = u;
  await inTransaction(async (session) => {
    await eraseUser(u._id, session);
    await logActivity({ actorId: auth.user._id, action: 'user.deleted', targetType: 'user', targetId: u._id, targetLabel: role === 'admin' ? displayName : undefined, changes: { role }, requestId: req.id }, session);
  });
});
