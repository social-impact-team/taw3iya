import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@shared': path.resolve(import.meta.dirname, '../shared/index.ts') } },
  test: {
    globalSetup: './tests/global.ts', testTimeout: 30_000, hookTimeout: 60_000, maxWorkers: 4,
    env: { NODE_ENV: 'test', APP_URL: 'http://localhost:5173', MONGODB_URI: 'mongodb://127.0.0.1/unused', JWT_SECRET: 'test-only-secret-test-only-secret-test', DATA_KEY: 'ab'.repeat(32), ANALYTICS_TZ: 'UTC', REQUIRE_ADMIN_2FA: 'true' },
  },
});
