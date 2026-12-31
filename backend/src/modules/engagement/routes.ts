import { Router } from 'express';
import type { ClientSession } from 'mongoose';
import { schemas } from '@shared';
import { inTransaction } from '../../config/db';
import { Page, route } from '../../http/api';
import { forbidden, notFound } from '../../http/errors';
import { Comment, getSettings, Post, Reaction, SavedPost } from '../../models';
import { escapeRegex } from '../../utils/text';
import { logActivity } from '../activity/log';
import { recordBrowserEvents, track } from '../analytics/track';
import { publicPost } from '../posts/serialize';
import { dateCursor, refs, viewerFor } from '../posts/service';

export const engagementRouter = Router();
const r = engagementRouter;
const MIN = 60_000;
const visiblePost = async (id: string, session?: ClientSession) => {
  const p = await Post.findOne({ _id: id, status: { $in: ['published', 'archived'] } }).select('categoryId campaignId commentsEnabled counts').session(session ?? null).lean();
  if (!p) throw notFound('POST');
  return p;
};
type Counter = 'reactions' | 'comments' | 'saves';
const bump = (postId: unknown, k: Counter, by: number, session: ClientSession) => Post.updateOne({ _id: postId } as never, { $inc: { [`counts.${k}`]: by } }, { session, timestamps: false });
/** Two identical requests at the same instant: the unique index stops the second, which then succeeds as "already done". */
const settle = async <T>(fn: () => Promise<T>) => { try { return await fn(); } catch (e: any) { if (e?.code === 11000) return await fn(); throw e; } };

// --- Reactions ---------------------------------------------------------------
route(r, 'put', '/posts/:id/reaction', { access: 'user', body: schemas.reaction, limit: { max: 60, windowMs: MIN } }, async ({ params, body, auth }) => {
  const post = await visiblePost(params.id);
  const key = { userId: auth.user._id, postId: post._id };
  const added = await settle(() => inTransaction(async (session) => {
    const before = await Reaction.findOneAndUpdate(key, { type: body.type }, { upsert: true, returnDocument: 'before', session });
    if (!before) await bump(post._id, 'reactions', 1, session);
    return !before;
  }));
  if (added) await track('reaction_added', { userId: auth.user._id, post });
  return { reaction: body.type };
});
route(r, 'delete', '/posts/:id/reaction', { access: 'user', limit: { max: 60, windowMs: MIN } }, async ({ params, auth }) => {
  const post = await visiblePost(params.id);
  const removed = await inTransaction(async (session) => {
    const d = await Reaction.findOneAndDelete({ userId: auth.user._id, postId: post._id }, { session });
    if (d) await bump(post._id, 'reactions', -1, session);
    return !!d;
  });
  if (removed) await track('reaction_removed', { userId: auth.user._id, post });
  return { reaction: null };
});

// --- Saved posts ---------------------------------------------------------------
route(r, 'put', '/posts/:id/save', { access: 'user', limit: { max: 60, windowMs: MIN } }, async ({ params, auth }) => {
  const post = await visiblePost(params.id);
  const added = await settle(() => inTransaction(async (session) => {
    const res = await SavedPost.updateOne({ userId: auth.user._id, postId: post._id }, {}, { upsert: true, session });
    if (res.upsertedCount) await bump(post._id, 'saves', 1, session);
    return !!res.upsertedCount;
  }));
  if (added) await track('post_saved', { userId: auth.user._id, post });
  return { saved: true };
});
route(r, 'delete', '/posts/:id/save', { access: 'user', limit: { max: 60, windowMs: MIN } }, async ({ params, auth }) => {
  // Works even if the post has since been hidden, so the saved list can always be cleaned.
  const removed = await inTransaction(async (session) => {
    const d = await SavedPost.findOneAndDelete({ userId: auth.user._id, postId: params.id }, { session });
    if (d) await bump(d.postId, 'saves', -1, session);
    return d;
  });
  if (removed) await track('post_unsaved', { userId: auth.user._id, post: { _id: removed.postId } });
  return { saved: false };
});
route(r, 'get', '/me/saved', { access: 'user', query: schemas.cursor }, async ({ query, auth }) => {
  const rows = await SavedPost.find({ $and: [{ userId: auth.user._id }, dateCursor.after('createdAt', dateCursor.read(query.cursor))] } as never)
    .sort({ createdAt: -1, _id: -1 }).limit(query.limit + 1).lean() as any[];
  let next = null;
  if (rows.length > query.limit) { rows.pop(); next = dateCursor.write(rows.at(-1).createdAt, rows.at(-1)._id); }
  const posts = await Post.find({ _id: { $in: rows.map((x) => x.postId) }, status: { $in: ['published', 'archived'] } }).populate(refs).lean();
  const viewer = await viewerFor(auth, posts.map((p) => p._id));
  const ordered = rows.map((x) => posts.find((p) => String(p._id) === String(x.postId))).filter(Boolean);
  return new Page(ordered.map((p) => publicPost(p, viewer)), { nextCursor: next });
});

// --- Comments ---------------------------------------------------------------
const commentOut = (c: any, me?: string) => ({ id: String(c._id), body: c.body, author: c.userId?.displayName ?? null, mine: !!me && String(c.userId?._id) === me, createdAt: c.createdAt, editedAt: c.editedAt });
const who = { path: 'userId', select: 'displayName' };
route(r, 'get', '/posts/:id/comments', { access: 'optional', query: schemas.cursor }, async ({ params, query, auth }) => {
  await visiblePost(params.id);
  const rows = await Comment.find({ $and: [{ postId: params.id, status: 'visible' }, dateCursor.after('createdAt', dateCursor.read(query.cursor))] } as never)
    .sort({ createdAt: -1, _id: -1 }).limit(query.limit + 1).populate(who).lean() as any[];
  let next = null;
  if (rows.length > query.limit) { rows.pop(); next = dateCursor.write(rows.at(-1).createdAt, rows.at(-1)._id); }
  return new Page(rows.map((c) => commentOut(c, auth?.user.id)), { nextCursor: next });
});
route(r, 'post', '/posts/:id/comments', { access: 'user', body: schemas.comment, status: 201, limit: { max: 5, windowMs: MIN } }, async ({ params, body, auth }) => {
  const post = await visiblePost(params.id);
  if (!post.commentsEnabled || !(await getSettings()).commentsEnabled) throw forbidden('COMMENTS_CLOSED', 'Comments are closed');
  const c = await inTransaction(async (session) => {
    const [doc] = await Comment.create([{ postId: post._id, userId: auth.user._id, body: body.body }], { session });
    await bump(post._id, 'comments', 1, session);
    return doc;
  });
  await track('comment_added', { userId: auth.user._id, post });
  return commentOut({ ...c.toObject(), userId: auth.user }, auth.user.id);
});
route(r, 'patch', '/comments/:id', { access: 'user', body: schemas.comment, limit: { max: 20, windowMs: MIN } }, async ({ params, body, auth }) => {
  const c = await Comment.findOneAndUpdate({ _id: params.id, userId: auth.user._id, status: 'visible' }, { body: body.body, editedAt: new Date() }, { returnDocument: 'after' }).populate(who).lean();
  if (!c) throw notFound('COMMENT');
  return commentOut(c, auth.user.id);
});
/** Moves a comment between states and keeps the visible total right. */
async function setComment(filter: Record<string, unknown>, status: 'visible' | 'hidden' | 'deleted') {
  return inTransaction(async (session) => {
    const before = await Comment.findOneAndUpdate({ ...filter, status: { $ne: 'deleted' } }, { status, ...(status === 'deleted' ? { body: '' } : {}) }, { returnDocument: 'before', session });
    if (!before) throw notFound('COMMENT');
    const delta = Number(status === 'visible') - Number(before.status === 'visible');
    if (delta) await bump(before.postId, 'comments', delta, session);
    return before;
  });
}
route(r, 'delete', '/comments/:id', { access: 'user' }, async ({ params, auth }) => { await setComment({ _id: params.id, userId: auth.user._id }, 'deleted'); });

const PAGE = 20;
route(r, 'get', '/admin/comments', { access: 'comments:moderate', query: schemas.adminComments }, async ({ query: q }) => {
  const f: Record<string, unknown> = { status: q.status ?? { $in: ['visible', 'hidden'] } };
  if (q.q) f.body = { $regex: escapeRegex(q.q), $options: 'i' };
  const [rows, total] = await Promise.all([
    Comment.find(f as never).sort({ createdAt: -1 }).skip((q.page - 1) * PAGE).limit(PAGE).populate([who, { path: 'postId', select: 'title slug' }]).lean() as Promise<any[]>, Comment.countDocuments(f as never)]);
  return new Page(rows.map((c) => ({ ...commentOut(c), status: c.status, authorId: c.userId ? String(c.userId._id) : null, post: c.postId ? { id: String(c.postId._id), title: c.postId.title, slug: c.postId.slug } : null })),
    { page: q.page, pages: Math.max(1, Math.ceil(total / PAGE)), total });
});
route(r, 'patch', '/admin/comments/:id', { access: 'comments:moderate', body: schemas.commentStatus }, async ({ req, params, body, auth }) => {
  const c = await setComment({ _id: params.id }, body.status);
  await logActivity({ actorId: auth.user._id, action: body.status === 'hidden' ? 'comment.hidden' : 'comment.restored', targetType: 'comment', targetId: c._id, requestId: req.id });
  return { status: body.status };
});
route(r, 'delete', '/admin/comments/:id', { access: 'comments:moderate' }, async ({ req, params, auth }) => {
  const c = await setComment({ _id: params.id }, 'deleted');
  await logActivity({ actorId: auth.user._id, action: 'comment.deleted', targetType: 'comment', targetId: c._id, requestId: req.id });
});

// --- Browser events ---------------------------------------------------------------
route(r, 'post', '/events', { access: 'optional', body: schemas.events, status: 202, limit: { max: 120, windowMs: MIN } }, async ({ req, body, auth }) => { await recordBrowserEvents(req, auth, body.events); return { ok: true }; });
