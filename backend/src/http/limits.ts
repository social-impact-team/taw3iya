import { RateCounter } from '../models';
import { AppError } from './errors';

// Stored in MongoDB so restarting the server does not reset login protection.
async function bump(key: string, windowMs: number) {
  const now = new Date();
  const fresh = { $gt: [{ $ifNull: ['$expiresAt', new Date(0)] }, now] };
  const run = () => RateCounter.findOneAndUpdate({ _id: key }, [{ $set: {
    count: { $cond: [fresh, { $add: ['$count', 1] }, 1] },
    expiresAt: { $cond: [fresh, '$expiresAt', new Date(now.getTime() + windowMs)] },
  } }], { upsert: true, returnDocument: 'after', updatePipeline: true }).lean();
  try { return (await run()).count as number; } catch (e: any) { if (e.code === 11000) return (await run()).count as number; throw e; }
}
export async function limitBy(key: string, max: number, windowMs: number) {
  if ((await bump(key, windowMs)) > max) throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Please try again later.');
}
export const clearLimit = (key: string) => RateCounter.deleteOne({ _id: key });
