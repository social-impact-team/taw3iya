import type { ClientSession } from 'mongoose';
import { AnalyticsEvent, AuthToken, Comment, Post, Reaction, SavedPost, User } from '../../models';
import { randomToken } from '../../utils/crypto';
import { revokeAll } from '../auth/sessions';

/** Erases a person: engagement removed, comments emptied, identity replaced by an anonymous shell that keeps history coherent. */
export async function eraseUser(userId: unknown, session: ClientSession) {
  const q = { userId } as never;
  const take = async (rows: { postId: unknown }[], key: string) => {
    if (rows.length) await Post.bulkWrite(rows.map((x) => ({ updateOne: { filter: { _id: x.postId }, update: { $inc: { [`counts.${key}`]: -1 } }, timestamps: false } })) as never, { session });
  };
  await take(await Reaction.find(q).select('postId').session(session).lean(), 'reactions');
  await take(await SavedPost.find(q).select('postId').session(session).lean(), 'saves');
  await take(await Comment.find({ userId, status: 'visible' } as never).select('postId').session(session).lean(), 'comments');
  await Reaction.deleteMany(q, { session });
  await SavedPost.deleteMany(q, { session });
  await Comment.updateMany(q, { status: 'deleted', body: '' }, { session });
  await AuthToken.deleteMany(q, { session });
  await AnalyticsEvent.updateMany({ actorKey: String(userId) }, { actorKey: `deleted:${randomToken()}` }, { session });
  await User.updateOne({ _id: userId } as never, {
    $set: { displayName: 'Deleted user', email: `${userId}@deleted.invalid`, role: 'user', deletedAt: new Date(), suspension: null, ban: null, totp: null },
    $unset: { passwordHash: 1 },
  }, { session });
  await revokeAll(userId as never, session);
}
