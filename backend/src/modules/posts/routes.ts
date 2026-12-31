import { Router } from 'express';
import { schemas } from '@shared';
import { Page, route } from '../../http/api';
import { notFound } from '../../http/errors';
import { Post } from '../../models';
import { escapeRegex, normalize } from '../../utils/text';
import { trackSearch } from '../analytics/track';
import { adminPost, publicPost } from './serialize';
import { createPost, deletePost, listPublic, refs, setPostStatus, updatePost, viewerFor } from './service';

export const postsRouter = Router();
const r = postsRouter;

route(r, 'get', '/posts', { access: 'optional', query: schemas.feed }, async ({ req, query, auth }) => {
  const { posts, next } = await listPublic(query, auth);
  if (query.q && !query.cursor) await trackSearch(req, auth, normalize(query.q));
  return new Page(posts, { nextCursor: next });
});
route(r, 'get', '/posts/:slug', { access: 'optional' }, async ({ params, auth }) => {
  const p = await Post.findOne({ slug: params.slug, status: { $in: ['published', 'archived'] } }).populate(refs).lean();
  if (!p) throw notFound('POST');
  return publicPost(p, await viewerFor(auth, [p._id]));
});

const PAGE = 20;
const sorts = { newest: { createdAt: -1 }, views: { 'counts.views': -1, _id: -1 }, reactions: { 'counts.reactions': -1, _id: -1 }, comments: { 'counts.comments': -1, _id: -1 } } as const;
const author = { path: 'createdBy', select: 'displayName' };
route(r, 'get', '/admin/posts', { access: 'posts:manage', query: schemas.adminPosts }, async ({ query: q }) => {
  const f: Record<string, unknown> = { deletedAt: null };
  if (q.status) f.status = q.status;
  if (q.categoryId) f.categoryId = q.categoryId;
  if (q.q) f.searchText = { $regex: escapeRegex(normalize(q.q)) };
  const [rows, total] = await Promise.all([
    Post.find(f as never).sort(sorts[q.sort] as never).skip((q.page - 1) * PAGE).limit(PAGE).populate([...refs, author]).lean(), Post.countDocuments(f as never)]);
  return new Page(rows.map(adminPost), { page: q.page, pages: Math.max(1, Math.ceil(total / PAGE)), total });
});
route(r, 'get', '/admin/posts/:id', { access: 'posts:manage' }, async ({ params }) => {
  const p = await Post.findOne({ _id: params.id, deletedAt: null }).populate([...refs, author]).lean();
  if (!p) throw notFound('POST');
  return adminPost(p);
});
route(r, 'post', '/admin/posts', { access: 'posts:manage', body: schemas.post, status: 201 }, async ({ req, body, auth }) => ({ id: await createPost(body, { userId: auth.user._id, requestId: req.id }) }));
route(r, 'put', '/admin/posts/:id', { access: 'posts:manage', body: schemas.post }, async ({ req, params, body, auth }) => { await updatePost(params.id, body, { userId: auth.user._id, requestId: req.id }); return { id: params.id }; });
route(r, 'patch', '/admin/posts/:id/status', { access: 'posts:manage', body: schemas.postStatus }, async ({ req, params, body, auth }) => { await setPostStatus(params.id, body.status, { userId: auth.user._id, requestId: req.id }); return { status: body.status }; });
route(r, 'delete', '/admin/posts/:id', { access: 'posts:manage' }, async ({ req, params, auth }) => { await deletePost(params.id, { userId: auth.user._id, requestId: req.id }); });
