import { randomUUID } from 'node:crypto';
import { inTransaction } from '../config/db';
import { logger } from '../config/logger';
import { AuthToken, Comment, JobLock, Post, Reaction, SavedPost, User } from '../models';
import { rollupRecent } from '../modules/analytics/rollup';
import { attachImages, purgeOrphans } from '../modules/media/service';

const me = randomUUID();
/** Only one server instance runs a job in each period, and a missed run happens as soon as the server is up again. */
async function claim(name: string, everyMs: number) {
  const now = new Date();
  try {
    return !!(await JobLock.findOneAndUpdate({ _id: name, $or: [{ expiresAt: { $lte: now } }, { expiresAt: null }] }, { holder: me, expiresAt: new Date(now.getTime() + everyMs) }, { upsert: true, returnDocument: 'after' }));
  } catch (e: any) { if (e.code === 11000) return false; throw e; }
}

/** Compares cached post totals with the real records and repairs any difference. */
export async function reconcileCounts() {
  let fixed = 0;
  const count = async (m: { aggregate: (p: any[]) => any }, match: object) => new Map<string, number>((await m.aggregate([{ $match: match }, { $group: { _id: '$postId', n: { $sum: 1 } } }])).map((x: any) => [String(x._id), x.n]));
  const [r, c, s] = await Promise.all([count(Reaction, {}), count(Comment, { status: 'visible' }), count(SavedPost, {})]);
  for await (const p of Post.find().select('counts').lean().cursor()) {
    const id = String(p._id);
    const real = { reactions: r.get(id) ?? 0, comments: c.get(id) ?? 0, saves: s.get(id) ?? 0 };
    if (Object.entries(real).every(([k, v]) => (p.counts as any)?.[k] === v)) continue;
    // Conditional on the values just read, so a like arriving now is not overwritten.
    const res = await Post.updateOne({ _id: p._id, 'counts.reactions': p.counts!.reactions, 'counts.comments': p.counts!.comments, 'counts.saves': p.counts!.saves },
      { 'counts.reactions': real.reactions, 'counts.comments': real.comments, 'counts.saves': real.saves }, { timestamps: false });
    fixed += res.modifiedCount;
  }
  if (fixed) logger.warn({ fixed }, 'Post totals were repaired');
  return fixed;
}
export async function purgeDeleted() {
  const stale = await User.find({ activatedAt: null, isOwner: false, deletedAt: null, createdAt: { $lt: new Date(Date.now() - 14 * 864e5) } }).select('_id').lean();
  const ids = stale.map((u) => u._id);
  await User.deleteMany({ _id: { $in: ids }, activatedAt: null });
  await AuthToken.deleteMany({ userId: { $in: ids } });
  for (const p of await Post.find({ deletedAt: { $lt: new Date(Date.now() - 30 * 864e5) } }).limit(200)) {
    await inTransaction(async (session) => {
      for (const m of [Reaction, SavedPost, Comment] as any[]) await m.deleteMany({ postId: p._id }, { session });
      await attachImages([], p.images as never, session); // the image files go with the next orphan clean-up
      await p.deleteOne({ session });
    });
  }
}

const HOUR = 3600e3;
const jobs = [
  { name: 'rollup', every: HOUR, run: rollupRecent },
  { name: 'reconcile', every: 24 * HOUR, run: reconcileCounts },
  { name: 'purge', every: 24 * HOUR, run: purgeDeleted },
  { name: 'orphans', every: 24 * HOUR, run: purgeOrphans },
];
export function startJobs() {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    for (const j of jobs) {
      try { if (await claim(j.name, j.every)) { const t = Date.now(); await j.run(); logger.info({ job: j.name, ms: Date.now() - t }, 'Job finished'); } }
      catch (err) { logger.error({ err, job: j.name }, 'Job failed'); await JobLock.deleteOne({ _id: j.name }).catch(() => {}); }
    }
    busy = false;
  };
  const timer = setInterval(() => void tick(), 60_000);
  void tick();
  return () => clearInterval(timer);
}
