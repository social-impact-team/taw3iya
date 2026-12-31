import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';
import '../models';

mongoose.set('strictQuery', true);

export async function connectDb(uri = env.MONGODB_URI) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20_000, maxPoolSize: 20, autoIndex: false });
  // Accounts created before email was removed.
  await mongoose.connection.collection('users').updateMany({ emailVerifiedAt: { $exists: true } }, { $rename: { emailVerifiedAt: 'activatedAt' } });
  for (const m of Object.values(mongoose.models)) await m.createIndexes();
  logger.info('Database connected, indexes ready');
}
export const dbReady = () => mongoose.connection.readyState === 1;
export const inTransaction = <T>(fn: (s: mongoose.ClientSession) => Promise<T>) =>
  mongoose.connection.transaction(fn as (s: mongoose.ClientSession) => Promise<T>) as Promise<T>;
