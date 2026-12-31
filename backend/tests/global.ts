import { MongoMemoryReplSet } from 'mongodb-memory-server';

import 'vitest';
declare module 'vitest' { interface ProvidedContext { mongo: string } }
export default async function setup({ provide }: { provide: (k: 'mongo', v: string) => void }) {
  const rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  provide('mongo', rs.getUri());
  return () => rs.stop();
}
