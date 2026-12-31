import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORT = 4100;
const files = path.resolve('test-results/server');
process.env.E2E_FILES = files;
export default defineConfig({
  testDir: 'e2e', testMatch: '*.e2e.ts', outputDir: 'test-results/run',
  workers: 3, timeout: 90_000, expect: { timeout: 7_000 }, forbidOnly: !!process.env.CI, reporter: [['list']],
  use: { navigationTimeout: 15_000, actionTimeout: 10_000, baseURL: `http://localhost:${PORT}`, channel: process.env.CI ? undefined : 'chrome', screenshot: 'only-on-failure', trace: 'retain-on-failure',
    // Headless browsers are ignored by analytics, so identify as an ordinary one.
    userAgent: devices['Desktop Chrome'].userAgent.replace('Headless', '') },
  projects: [
    { name: 'journeys', testMatch: 'journeys.e2e.ts' },
    { name: 'pages', testMatch: 'pages.e2e.ts', dependencies: ['journeys'] },
  ],
  webServer: {
    command: 'node ../e2e/start.mjs', cwd: 'backend', url: `http://localhost:${PORT}/api/v1/config`, timeout: 60_000, reuseExistingServer: false, stdout: 'ignore', gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 },
    env: {
      NODE_ENV: 'development', PORT: String(PORT), APP_URL: `http://localhost:${PORT}`, DEV_FILES_DIR: files, CLOUDINARY_URL: '', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', REQUIRE_ADMIN_2FA: 'true', SEARCH_PROVIDER: 'basic',
      // A database of its own: never the one you develop with.
      MONGODB_URI: process.env.E2E_MONGODB_URI ?? 'mongodb://127.0.0.1:27018/taw3iya_e2e?replicaSet=rs0',
      JWT_SECRET: 'end-to-end-tests-only-not-a-real-secret-value', DATA_KEY: 'e2'.repeat(32),
    },
  },
});
