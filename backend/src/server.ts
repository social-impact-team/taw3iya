import mongoose from 'mongoose';
import { createApp } from './app';
import { connectDb } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { startJobs } from './jobs';

process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled rejection'));

// In development the local database starts at the same time, so allow it a moment.
for (let i = 1; ; i++) {
  try { await connectDb(); break; }
  catch (err) {
    if (i >= (env.NODE_ENV === 'development' ? 30 : 3)) { logger.fatal({ err }, 'Cannot reach the database'); process.exit(1); }
    logger.warn(`Database not reachable yet (attempt ${i})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}
const server = createApp().listen(env.PORT, () => logger.info(`API ready on port ${env.PORT}`));
const stopJobs = startJobs();

let stopping = false;
const shutdown = (signal: string) => {
  if (stopping) return;
  stopping = true;
  logger.info(`${signal}: finishing current requests`);
  stopJobs();
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => { await mongoose.disconnect(); process.exit(0); });
  server.closeIdleConnections();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
