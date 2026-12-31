import { Router } from 'express';
import { schemas } from '@shared';
import { inTransaction } from '../../config/db';
import { route } from '../../http/api';
import { conflict, invalid, notFound } from '../../http/errors';
import { Category, Post } from '../../models';
import { slugify, uniqueSlug } from '../../utils/text';
import { logActivity } from '../activity/log';
import { attachImages } from '../media/service';

export const categoriesRouter = Router();
const r = categoriesRouter;
const image = (i: any) => (i ? { url: i.url, width: i.width, height: i.height, mediaId: String(i.mediaId) } : null);
const out = (c: any, posts?: number) => ({ id: String(c._id), slug: c.slug, name: c.name, description: c.description, icon: c.icon, color: c.color, image: image(c.image), order: c.order, posts, requiresSources: c.requiresSources });

async function counts(match: Record<string, unknown>) {
  const rows = await Post.aggregate([{ $match: match }, { $group: { _id: '$categoryId', n: { $sum: 1 } } }]);
  return new Map(rows.map((x) => [String(x._id), x.n as number]));
}
route(r, 'get', '/categories', { access: 'public' }, async () => {
  const [cats, n] = await Promise.all([Category.find({ isActive: true }).sort({ order: 1, _id: 1 }).lean(), counts({ status: 'published' })]);
  return cats.map((c) => out(c, n.get(String(c._id)) ?? 0));
});
route(r, 'get', '/admin/categories', { access: 'categories:manage' }, async () => {
  const [cats, n] = await Promise.all([Category.find().sort({ order: 1, _id: 1 }).lean(), counts({ deletedAt: null })]);
  return cats.map((c) => ({ ...out(c, n.get(String(c._id)) ?? 0), isActive: c.isActive }));
});
route(r, 'post', '/admin/categories', { access: 'categories:manage', body: schemas.category, status: 201 }, async ({ req, body, auth }) => {
  const { imageMediaId, ...rest } = body;
  const base = slugify(body.name.fr);
  const slug = base && !(await Category.exists({ slug: base })) ? base : uniqueSlug(body.name.fr);
  const [img] = imageMediaId ? await attachImages([{ mediaId: imageMediaId }], []) : [null];
  const c = await Category.create({ ...rest, slug, image: img } as never) as any;
  await logActivity({ actorId: auth.user._id, action: 'category.created', targetType: 'category', targetId: c._id, targetLabel: c.name.fr, requestId: req.id });
  return { id: c.id };
});
route(r, 'put', '/admin/categories/:id', { access: 'categories:manage', body: schemas.category }, async ({ req, params, body, auth }) => {
  const c = await Category.findById(params.id);
  if (!c) throw notFound('CATEGORY');
  const { imageMediaId, ...rest } = body;
  if (imageMediaId !== undefined) {
    const [img] = await attachImages(imageMediaId ? [{ mediaId: imageMediaId }] : [], c.image ? [c.image as never] : []);
    c.set({ image: img ?? null });
  }
  c.set(rest);
  const fields = c.modifiedPaths().filter((p) => !p.includes('.'));
  await c.save();
  await logActivity({ actorId: auth.user._id, action: 'category.updated', targetType: 'category', targetId: c._id, targetLabel: c.name?.fr, changes: { fields }, requestId: req.id });
  return { id: c.id };
});
route(r, 'delete', '/admin/categories/:id', { access: 'categories:manage', body: schemas.deleteCategory }, async ({ req, params, body, auth }) => {
  await inTransaction(async (session) => {
    const c = await Category.findById(params.id).session(session);
    if (!c) throw notFound('CATEGORY');
    // Includes drafts, archived and recently deleted posts: none may be left pointing at nothing.
    const used = await Post.countDocuments({ categoryId: c._id }).session(session);
    if (used) {
      if (!body.reassignTo) throw conflict('CATEGORY_IN_USE', 'Move its posts to another category first', { posts: used });
      if (body.reassignTo === c.id || !(await Category.exists({ _id: body.reassignTo }).session(session))) throw invalid('CATEGORY_NOT_FOUND', 'Choose another category');
      await Post.updateMany({ categoryId: c._id }, { categoryId: body.reassignTo }, { session, timestamps: false });
    }
    if (c.image) await attachImages([], [c.image as never], session);
    await c.deleteOne({ session });
    await logActivity({ actorId: auth.user._id, action: 'category.deleted', targetType: 'category', targetId: c._id, targetLabel: c.name?.fr, changes: { reassigned: used, to: body.reassignTo ?? null }, requestId: req.id }, session);
  });
});
