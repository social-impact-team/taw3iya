import { Router } from 'express';
import { schemas } from '@shared';
import { inTransaction } from '../../config/db';
import { route } from '../../http/api';
import { notFound } from '../../http/errors';
import { Campaign, Post } from '../../models';
import { uniqueSlug } from '../../utils/text';
import { logActivity } from '../activity/log';
import { attachImages } from '../media/service';

export const campaignsRouter = Router();
const r = campaignsRouter;
const phase = (c: any) => (c.startsAt > new Date() ? 'upcoming' : c.endsAt < new Date() ? 'ended' : 'running');
const out = (c: any) => ({
  id: String(c._id), slug: c.slug, title: c.title, description: c.description, startsAt: c.startsAt, endsAt: c.endsAt, phase: phase(c), isFeatured: c.isFeatured,
  image: c.image ? { url: c.image.url, width: c.image.width, height: c.image.height, mediaId: String(c.image.mediaId) } : null,
});
route(r, 'get', '/campaigns', { access: 'public' }, async () => {
  const rows = await Campaign.find({ isPublished: true, startsAt: { $lte: new Date() } }).sort({ isFeatured: -1, endsAt: -1 }).limit(30).lean();
  return rows.map(out);
});
route(r, 'get', '/campaigns/:slug', { access: 'public' }, async ({ params }) => {
  const c = await Campaign.findOne({ slug: params.slug, isPublished: true }).lean();
  if (!c) throw notFound('CAMPAIGN');
  return out(c);
});
route(r, 'get', '/admin/campaigns', { access: 'campaigns:manage' }, async () => {
  const [rows, n] = await Promise.all([Campaign.find().sort({ startsAt: -1 }).limit(200).lean(), Post.aggregate([{ $match: { deletedAt: null, campaignId: { $ne: null } } }, { $group: { _id: '$campaignId', n: { $sum: 1 } } }])]);
  return rows.map((c) => ({ ...out(c), isPublished: c.isPublished, posts: n.find((x) => String(x._id) === String(c._id))?.n ?? 0 }));
});
route(r, 'post', '/admin/campaigns', { access: 'campaigns:manage', body: schemas.campaign, status: 201 }, async ({ req, body, auth }) => {
  const { imageMediaId, ...rest } = body;
  const [img] = imageMediaId ? await attachImages([{ mediaId: imageMediaId }], []) : [null];
  const c = await Campaign.create({ ...rest, image: img, slug: uniqueSlug(body.title), createdBy: auth.user._id } as never) as any;
  await logActivity({ actorId: auth.user._id, action: 'campaign.created', targetType: 'campaign', targetId: c._id, targetLabel: c.title, requestId: req.id });
  return { id: c.id };
});
route(r, 'put', '/admin/campaigns/:id', { access: 'campaigns:manage', body: schemas.campaign }, async ({ req, params, body, auth }) => {
  const c = await Campaign.findById(params.id);
  if (!c) throw notFound('CAMPAIGN');
  const { imageMediaId, ...rest } = body;
  if (imageMediaId !== undefined) {
    const [img] = await attachImages(imageMediaId ? [{ mediaId: imageMediaId }] : [], c.image ? [c.image as never] : []);
    c.set({ image: img ?? null });
  }
  c.set(rest);
  await c.save();
  await logActivity({ actorId: auth.user._id, action: 'campaign.updated', targetType: 'campaign', targetId: c._id, targetLabel: c.title, requestId: req.id });
  return { id: c.id };
});
route(r, 'delete', '/admin/campaigns/:id', { access: 'campaigns:manage' }, async ({ req, params, auth }) => {
  await inTransaction(async (session) => {
    const c = await Campaign.findById(params.id).session(session);
    if (!c) throw notFound('CAMPAIGN');
    await Post.updateMany({ campaignId: c._id }, { campaignId: null }, { session, timestamps: false }); // posts stay, ungrouped
    if (c.image) await attachImages([], [c.image as never], session);
    await c.deleteOne({ session });
    await logActivity({ actorId: auth.user._id, action: 'campaign.deleted', targetType: 'campaign', targetId: c._id, targetLabel: c.title, requestId: req.id }, session);
  });
});
