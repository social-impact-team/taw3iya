import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

// Commands run from backend/ (npm workspace) or from the repository root (Docker).
for (const p of ['.env', '../.env']) {
  if (process.env.NODE_ENV !== 'test' && existsSync(path.resolve(p))) { process.loadEnvFile(path.resolve(p)); break; }
}

const optional = z.string().trim().optional().transform((v) => v || undefined);
const flag = (d: 'true' | 'false') => z.enum(['true', 'false']).default(d).transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  APP_URL: z.url().transform((u) => u.replace(/\/+$/, '')),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a mongodb:// or mongodb+srv:// address').refine((u) => !/<[^>]*>/.test(u), 'replace <db_password>, including the < and >, with the database password').refine((u) => /^[^/]+\/\/[^/]+\/[^?]+/.test(u), 'add a database name after the address, for example …mongodb.net/taw3iya'),
  JWT_SECRET: z.string().min(32),
  DATA_KEY: z.string().regex(/^[a-f\d]{64}$/i, 'must be 64 hex characters'),
  /** Where development images are kept when no provider is configured. */
  DEV_FILES_DIR: z.string().default('.'),
  CLOUDINARY_URL: optional.refine((v) => !v || /^cloudinary:\/\/\d+:[^@<>]+@[\w-]+$/.test(v), 'must look like cloudinary://API_KEY:API_SECRET@CLOUD_NAME'),
  TURNSTILE_SITE_KEY: optional,
  TURNSTILE_SECRET_KEY: optional,
  REQUIRE_ADMIN_2FA: flag('true'),
  ANALYTICS_TZ: z.string().default('UTC').refine((tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } }, 'unknown time zone'),
  SEARCH_PROVIDER: z.enum(['basic', 'atlas']).default('basic'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  ML_SERVICE_URL: optional,
  ML_SERVICE_SECRET: optional,
}).superRefine((e, ctx) => {
  if (e.NODE_ENV !== 'production') return;
  const need = (ok: unknown, key: string, message: string) => { if (!ok) ctx.addIssue({ code: 'custom', path: [key], message }); };
  need(e.APP_URL.startsWith('https://'), 'APP_URL', 'must be https in production');
  need(e.CLOUDINARY_URL, 'CLOUDINARY_URL', 'required in production: local disks are not durable');
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Names and reasons only: never print the values.
  console.error('Invalid configuration:\n' + parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n') + '\nRun `npm run setup`, then edit .env.');
  process.exit(1);
}
export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
