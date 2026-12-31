import { Router } from 'express';
import { schemas } from '@shared';
import { Page, route } from '../../http/api';
import { ActivityLog } from '../../models';
import { escapeRegex } from '../../utils/text';

export const activityRouter = Router();
export const activityOut = (a: any) => ({ id: String(a._id), action: a.action, actor: a.actorId?.displayName ?? null, targetType: a.targetType, targetLabel: a.targetLabel ?? null, changes: a.changes, at: a.createdAt });
const PAGE = 30;
route(activityRouter, 'get', '/admin/activity', { access: 'activity:read', query: schemas.activity }, async ({ query: q }) => {
  const f: Record<string, unknown> = {};
  if (q.action) f.action = { $regex: `^${escapeRegex(q.action)}` };
  if (q.actorId) f.actorId = q.actorId;
  if (q.targetId) f.targetId = q.targetId;
  const [rows, total] = await Promise.all([ActivityLog.find(f as never).sort({ createdAt: -1 }).skip((q.page - 1) * PAGE).limit(PAGE).populate('actorId', 'displayName').lean(), ActivityLog.countDocuments(f as never)]);
  return new Page(rows.map(activityOut), { page: q.page, pages: Math.max(1, Math.ceil(total / PAGE)), total });
});
