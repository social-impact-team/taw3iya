import type { Request } from 'express';
import type { z } from 'zod';
import type { schemas } from '@shared';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { Auth } from '../../http/api';
import { AnalyticsEvent, Campaign, Category, DailySalt, Post } from '../../models';
import { hmac, randomToken, sha256 } from '../../utils/crypto';
import { addDays, dayOf, startOfDay } from '../../utils/days';
import { randomUUID } from 'node:crypto';

type ServerEvent = 'user_registered' | 'user_activated' | 'login' | 'reaction_added' | 'reaction_removed' | 'comment_added' | 'post_saved' | 'post_unsaved' | 'search_performed';
interface Who { userId?: unknown; actorKey?: string; post?: { _id: unknown; categoryId?: unknown; campaignId?: unknown } }

/** Records a fact the server observed itself. Analytics must never break the action being measured. */
export async function track(type: ServerEvent, w: Who) {
  try {
    await AnalyticsEvent.create({
      _id: randomUUID(), type, actorKey: w.actorKey ?? String(w.userId), isAuthenticated: !!w.userId,
      postId: w.post?._id ?? null, categoryId: w.post?.categoryId ?? null, campaignId: w.post?.campaignId ?? null, occurredAt: new Date(),
    } as never);
  } catch (err) { logger.warn({ err, type }, 'Event not recorded'); }
}

async function saltFor(day: string): Promise<string> {
  const found = await DailySalt.findById(day).lean();
  if (found) return found.salt;
  try { await DailySalt.create({ _id: day, salt: randomToken(), expiresAt: startOfDay(addDays(day, 1)) }); } catch (e: any) { if (e.code !== 11000) throw e; }
  return (await DailySalt.findById(day).lean()).salt;
}
/** Signed-in users by id; visitors by a hash that cannot be linked across days. */
export async function actorKey(req: Request, auth?: Auth) {
  return auth ? auth.user.id as string : `v:${sha256(`${await saltFor(dayOf(new Date()))}|${req.ip}|${req.get('user-agent')}`).slice(0, 32)}`;
}

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|curl|wget|python|axios|node-fetch|undici|postman|monitor/i;
export const looksAutomated = (req: Request) => { const ua = req.get('user-agent'); return !ua || BOT.test(ua); };
export const VIEW_WINDOW_MS = 30 * 60_000;

type BrowserEvent = z.output<typeof schemas.events>['events'][number];
export async function recordBrowserEvents(req: Request, auth: Auth | undefined, events: BrowserEvent[]) {
  if (looksAutomated(req) || auth?.user.role === 'admin') return 0;
  const actor = await actorKey(req, auth);
  const now = new Date();
  const mobile = /mobi|android|iphone/i.test(req.get('user-agent') ?? '');
  let recorded = 0;
  for (const e of events) {
    const once = (scope: string) => hmac(env.JWT_SECRET, `${e.type}|${actor}|${scope}`).slice(0, 40);
    let target: { postId?: unknown; categoryId?: unknown; campaignId?: unknown };
    let id: string;
    if (e.type === 'post_view' || e.type === 'share_clicked') {
      const post = e.postId && (await Post.findOne({ _id: e.postId, status: { $in: ['published', 'archived'] } }).select('categoryId campaignId').lean());
      if (!post) continue;
      target = { postId: post._id, categoryId: post.categoryId, campaignId: post.campaignId };
      if (e.type === 'post_view') {
        const recent = await AnalyticsEvent.exists({ actorKey: actor, postId: post._id, type: 'post_view', occurredAt: { $gt: new Date(now.getTime() - VIEW_WINDOW_MS) } });
        if (recent) continue;
        id = once(`${e.postId}|${Math.floor(now.getTime() / VIEW_WINDOW_MS)}`);
      } else id = once(`${e.postId}|${dayOf(now)}`);
    } else if (e.type === 'category_opened') {
      if (!e.categoryId || !(await Category.exists({ _id: e.categoryId }))) continue;
      target = { categoryId: e.categoryId };
      id = once(`${e.categoryId}|${dayOf(now)}`);
    } else {
      if (!e.campaignId || !(await Campaign.exists({ _id: e.campaignId }))) continue;
      target = { campaignId: e.campaignId };
      id = once(`${e.campaignId}|${dayOf(now)}`);
    }
    try {
      await AnalyticsEvent.create({ _id: id, type: e.type, actorKey: actor, isAuthenticated: !!auth, ...target, occurredAt: now, meta: { source: e.source, device: mobile ? 'mobile' : 'desktop' } } as never);
    } catch (err: any) { if (err.code === 11000) continue; throw err; }
    recorded++;
    if (e.type === 'post_view') await Post.updateOne({ _id: e.postId }, { $inc: { 'counts.views': 1 } }, { timestamps: false });
    if (e.type === 'share_clicked') await Post.updateOne({ _id: e.postId }, { $inc: { 'counts.shares': 1 } }, { timestamps: false });
  }
  return recorded;
}
/** Search words are kept apart from the person: the key cannot be linked to an account or to other searches. */
export async function trackSearch(req: Request, auth: Auth | undefined, term: string) {
  if (looksAutomated(req) || auth?.user.role === 'admin') return;
  try {
    const actor = await actorKey(req, auth);
    const day = dayOf(new Date());
    const base = { isAuthenticated: false, occurredAt: new Date(), postId: null, categoryId: null, campaignId: null };
    await AnalyticsEvent.create({ ...base, _id: randomUUID(), type: 'search_performed', actorKey: actor, isAuthenticated: !!auth } as never);
    const key = hmac(await saltFor(day), `${actor}|${term}`).slice(0, 40);
    await AnalyticsEvent.updateOne({ _id: key }, { $setOnInsert: { ...base, type: 'search_term', actorKey: key, meta: { term } } }, { upsert: true });
  } catch (err) { logger.warn({ err }, 'Search not recorded'); }
}
