import type { z } from 'zod';
import type { PostStatus, schemas } from '@shared';
import { inTransaction } from '../../config/db';
import { env } from '../../config/env';
import type { Auth } from '../../http/api';
import { invalid, notFound } from '../../http/errors';
import { Campaign, Category, Post, Reaction, SavedPost } from '../../models';
import { escapeRegex, normalize, uniqueSlug } from '../../utils/text';
import { logActivity } from '../activity/log';
import { attachImages } from '../media/service';
import { publicPost, type Viewer } from './serialize';

export const refs = [{ path: 'categoryId', select: 'slug name color icon' }, { path: 'campaignId', select: 'slug title isPublished' }];
const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
export function decodeCursor<T>(c: string | undefined, ok: (v: any) => boolean): T | null {
  if (!c) return null;
  try { const v = JSON.parse(Buffer.from(c, 'base64url').toString()); if (ok(v)) return v; } catch { /* handled below */ }
  throw invalid('BAD_CURSOR', 'Invalid page');
}
const isId = (v: unknown) => typeof v === 'string' && /^[a-f\d]{24}$/.test(v);
export const dateCursor = {
  read: (c?: string) => decodeCursor<{ d: number; id: string }>(c, (v) => Number.isFinite(v?.d) && isId(v?.id)),
  write: (d: Date, id: unknown) => encode({ d: d.getTime(), id: String(id) }),
  after: (field: string, c: { d: number; id: string } | null) => c ? { $or: [{ [field]: { $lt: new Date(c.d) } }, { [field]: new Date(c.d), _id: { $lt: c.id } }] } : {},
};

export async function viewerFor(auth: Auth | undefined, ids: unknown[]): Promise<Viewer | undefined> {
  if (!auth) return undefined;
  const q = { userId: auth.user._id, postId: { $in: ids } } as never;
  const [r, s] = await Promise.all([Reaction.find(q).select('postId type').lean(), SavedPost.find(q).select('postId').lean()]);
  return { reactions: new Map(r.map((x) => [String(x.postId), x.type])), saved: new Set(s.map((x) => String(x.postId))) };
}

export async function listPublic(q: z.output<typeof schemas.feed>, auth?: Auth) {
  const filter: Record<string, unknown> = { status: 'published' };
  if (q.category) {
    const c = await Category.findOne({ slug: q.category, isActive: true }).select('_id').lean();
    if (!c) throw notFound('CATEGORY');
    filter.categoryId = c._id;
  }
  if (q.campaign) {
    const c = await Campaign.findOne({ slug: q.campaign, isPublished: true }).select('_id').lean();
    if (!c) throw notFound('CAMPAIGN');
    filter.campaignId = c._id;
  }
  if (q.highlighted) filter.isHighlighted = true;
  if (q.lang) filter.lang = q.lang;

  const useAtlas = q.q && env.SEARCH_PROVIDER === 'atlas';
  if (q.q && !useAtlas) filter.$and = normalize(q.q).split(' ').slice(0, 8).map((w) => ({ searchText: { $regex: escapeRegex(w) } }));

  let rows: any[];
  let next: string | null = null;
  if (q.sort === 'latest' && !useAtlas) {
    const cur = dateCursor.read(q.cursor);
    rows = await Post.find({ $and: [filter, dateCursor.after('publishedAt', cur)] } as never).sort({ publishedAt: -1, _id: -1 }).limit(q.limit + 1).populate(refs).lean();
    if (rows.length > q.limit) { rows.pop(); const l = rows.at(-1); next = dateCursor.write(l.publishedAt, l._id); }
  } else {
    const skip = decodeCursor<{ o: number }>(q.cursor, (v) => Number.isInteger(v?.o) && v.o > 0 && v.o <= 1000)?.o ?? 0;
    if (useAtlas) {
      rows = await Post.aggregate([
        { $search: { index: 'posts', text: { query: q.q, path: ['title', 'description'], fuzzy: { maxEdits: 1, prefixLength: 2 } } } },
        { $match: filter }, ...(q.sort === 'popular' ? [{ $sort: { 'counts.reactions': -1 as const, publishedAt: -1 as const, _id: -1 as const } }] : []),
        { $skip: skip }, { $limit: q.limit + 1 },
      ]);
      await Post.populate(rows, refs);
    } else {
      rows = await Post.find(filter as never).sort({ 'counts.reactions': -1, publishedAt: -1, _id: -1 }).skip(skip).limit(q.limit + 1).populate(refs).lean();
    }
    if (rows.length > q.limit) { rows.pop(); if (skip + q.limit <= 1000) next = encode({ o: skip + q.limit }); }
  }
  const viewer = await viewerFor(auth, rows.map((r) => r._id));
  return { posts: rows.map((r) => publicPost(r, viewer)), next };
}

type PostInput = z.output<typeof schemas.post>;
async function checkInput(input: PostInput, publishing: boolean) {
  const category = await Category.findById(input.categoryId).lean();
  if (!category) throw invalid('CATEGORY_NOT_FOUND', 'Choose a category');
  if (input.campaignId && !(await Campaign.exists({ _id: input.campaignId }))) throw invalid('CAMPAIGN_NOT_FOUND', 'Choose another campaign');
  if (publishing) checkPublishable(category, input);
}
function checkPublishable(category: { isActive: boolean; requiresSources: boolean }, post: { sources: unknown[]; images: { alt?: string }[] }) {
  if (!category.isActive) throw invalid('CATEGORY_INACTIVE', 'This category is inactive');
  if (category.requiresSources && !post.sources.length) throw invalid('SOURCES_REQUIRED', 'This category requires at least one source');
  if (post.images.some((i) => !i.alt?.trim())) throw invalid('ALT_REQUIRED', 'Describe every image before publishing');
}
const searchText = (i: { title: string; description: string }) => normalize(`${i.title} ${i.description}`);
type Actor = { userId: unknown; requestId: unknown };

export async function createPost(input: PostInput, actor: Actor) {
  await checkInput(input, false);
  return inTransaction(async (session) => {
    const images = await attachImages(input.images, [], session);
    const [post] = await Post.create([{ ...input, images, slug: uniqueSlug(input.title), searchText: searchText(input), createdBy: actor.userId, status: 'draft' }] as any[], { session });
    await logActivity({ actorId: actor.userId, action: 'post.created', targetType: 'post', targetId: post._id, targetLabel: post.title, requestId: actor.requestId }, session);
    return post.id as string;
  });
}
export async function updatePost(id: string, input: PostInput, actor: Actor) {
  await inTransaction(async (session) => {
    const post = await Post.findOne({ _id: id, deletedAt: null }).session(session);
    if (!post) throw notFound('POST');
    await checkInput(input, post.status === 'published');
    const images = await attachImages(input.images, post.images as never, session);
    const changed = (['title', 'description', 'lang', 'categoryId', 'campaignId', 'isHighlighted', 'commentsEnabled'] as const).filter((k) => String(post.get(k)) !== String(input[k]));
    post.set({ ...input, images, searchText: searchText(input) });
    await post.save({ session });
    await logActivity({ actorId: actor.userId, action: 'post.updated', targetType: 'post', targetId: post._id, targetLabel: post.title, changes: { fields: changed }, requestId: actor.requestId }, session);
  });
}
const TRANSITIONS: Record<PostStatus, PostStatus[]> = { draft: ['published'], published: ['hidden', 'archived'], hidden: ['published', 'archived'], archived: ['published', 'hidden'] };
export async function setPostStatus(id: string, status: PostStatus, actor: Actor) {
  const post = await Post.findOne({ _id: id, deletedAt: null });
  if (!post) throw notFound('POST');
  if (post.status === status) return;
  if (!TRANSITIONS[post.status as PostStatus].includes(status)) throw invalid('BAD_TRANSITION', `A ${post.status} post cannot become ${status}`);
  if (status === 'published') {
    const category = await Category.findById(post.categoryId).lean();
    if (!category) throw invalid('CATEGORY_NOT_FOUND', 'Choose a category');
    checkPublishable(category, post as never);
  }
  const from = post.status;
  // Republishing keeps the first publication date, so old posts do not jump to the top.
  post.set({ status, ...(status === 'published' && !post.publishedAt ? { publishedAt: new Date() } : {}) });
  await post.save();
  await logActivity({ actorId: actor.userId, action: 'post.status_changed', targetType: 'post', targetId: post._id, targetLabel: post.title, changes: { from, to: status }, requestId: actor.requestId });
}
export async function deletePost(id: string, actor: Actor) {
  // Soft delete: recoverable from the database for 30 days, then purged with its images.
  const post = await Post.findOneAndUpdate({ _id: id, deletedAt: null }, { deletedAt: new Date(), status: 'hidden' });
  if (!post) throw notFound('POST');
  await logActivity({ actorId: actor.userId, action: 'post.deleted', targetType: 'post', targetId: post._id, targetLabel: post.title, requestId: actor.requestId });
}
