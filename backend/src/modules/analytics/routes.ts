import { Router } from 'express';
import { EXPORT_DATASETS, schemas } from '@shared';
import { route } from '../../http/api';
import { notFound } from '../../http/errors';
import { ActivityLog, Post, Reaction, User } from '../../models';
import { addDays, dayOf } from '../../utils/days';
import { activityOut } from '../activity/routes';
import { logActivity } from '../activity/log';
import { dataset, toCsv, toXlsx } from './export';
import { campaignsReport, categoriesReport, contentReport, engagementReport, topSearches, usersReport } from './queries';

export const analyticsRouter = Router();
const r = analyticsRouter;
route(r, 'get', '/admin/overview', { access: 'analytics:read' }, async () => {
  const live = { deletedAt: null };
  const to = dayOf(new Date());
  const [published, draft, hidden] = await Promise.all((['published', 'draft', 'hidden'] as const).map((status) => Post.countDocuments({ ...live, status })));
  const [users, admins, pending, posts, reactions, recent, activity] = await Promise.all([
    User.countDocuments(live), User.countDocuments({ ...live, role: 'admin' }),
    User.countDocuments({ ...live, approvalStatus: 'pending', activatedAt: { $ne: null }, ban: null }),
    Post.countDocuments(live),
    Reaction.estimatedDocumentCount(), ActivityLog.find({ action: { $not: /^auth\./ } }).sort({ createdAt: -1 }).limit(8).populate('actorId', 'displayName').lean(),
    engagementReport({ from: addDays(to, -13), to })]);
  return { users, admins, pending, posts, published, draft, hidden, reactions, recent: recent.map(activityOut), series: activity.series };
});
route(r, 'get', '/admin/analytics/users', { access: 'analytics:read', query: schemas.analytics }, ({ query }) => usersReport(query));
route(r, 'get', '/admin/analytics/content', { access: 'analytics:read', query: schemas.analytics }, ({ query }) => contentReport(query));
route(r, 'get', '/admin/analytics/categories', { access: 'analytics:read', query: schemas.analytics }, ({ query }) => categoriesReport(query));
route(r, 'get', '/admin/analytics/engagement', { access: 'analytics:read', query: schemas.analytics }, async ({ query }) => ({ ...(await engagementReport(query)), searches: await topSearches(query) }));
route(r, 'get', '/admin/analytics/campaigns', { access: 'analytics:read' }, () => campaignsReport());
route(r, 'get', '/admin/exports/:dataset', { access: 'analytics:export', query: schemas.exportQuery, stepUp: true, limit: { max: 20, windowMs: 3600e3 } }, async ({ req, res, params, query, auth }) => {
  if (!(EXPORT_DATASETS as readonly string[]).includes(params.dataset)) throw notFound('DATASET');
  const rows = await dataset(params.dataset, query);
  const body = query.format === 'csv' ? toCsv(rows) : await toXlsx(rows);
  await logActivity({ actorId: auth.user._id, action: 'data.exported', targetType: 'dataset', targetLabel: params.dataset, changes: { from: query.from, to: query.to, format: query.format, rows: rows.length - 1 }, requestId: req.id });
  res.setHeader('Content-Disposition', `attachment; filename="taw3iya-${params.dataset}-${query.from}-${query.to}.${query.format}"`);
  res.type(query.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(body);
});
