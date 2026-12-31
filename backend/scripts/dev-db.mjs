// Real MongoDB for local development, as a single-node replica set (transactions need one).
// Data is kept in .dev-db between runs. Does nothing when .env points at another server, unless started with --always (npm run db:local), which the browser tests need.
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
if (existsSync(root('.env'))) process.loadEnvFile(root('.env'));
const uri = process.env.MONGODB_URI ?? '';
if (!uri.includes('127.0.0.1:27018') && !process.argv.includes('--always')) {
  console.log('MONGODB_URI is not the local development database; not starting it.');
  setInterval(() => {}, 1 << 30);
} else {
  const dbPath = root('.dev-db');
  mkdirSync(dbPath, { recursive: true });
  const rs = await MongoMemoryReplSet.create({
    replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ port: 27018, dbPath, storageEngine: 'wiredTiger' }],
  });
  console.log(`Local MongoDB ready at ${rs.getUri()}`);
  const stop = async () => { await rs.stop({ doCleanup: false }); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
