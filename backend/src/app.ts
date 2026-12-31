import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express, { Router, type RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { dbReady } from './config/db';
import { env, isProd, isTest } from './config/env';
import { logger } from './config/logger';
import { AppError, errorHandler, forbidden, notFound } from './http/errors';
import { activityRouter } from './modules/activity/routes';
import { analyticsRouter } from './modules/analytics/routes';
import { authRouter } from './modules/auth/routes';
import { campaignsRouter } from './modules/campaigns/routes';
import { categoriesRouter } from './modules/categories/routes';
import { engagementRouter } from './modules/engagement/routes';
import { mediaRouter } from './modules/media/routes';
import { uploadsDir } from './modules/media/service';
import { postsRouter } from './modules/posts/routes';
import { settingsRouter } from './modules/settings/routes';
import { siteRouter } from './modules/share/site';
import { usersRouter } from './modules/users/routes';

/** Cross-site forms cannot set a custom header, and browsers always report the real origin. */
const csrf: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (req.get('x-requested-with') !== 'taw3iya' || (origin && origin !== env.APP_URL)) return next(forbidden('CSRF_REJECTED', 'Request refused'));
  next();
};

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(pinoHttp({
    logger, genReqId: (_req, res) => { const id = randomUUID(); res.setHeader('X-Request-Id', id); return id; },
    autoLogging: { ignore: (req) => !!req.url?.startsWith('/health') },
    // No headers or query strings: they can hold cookies and search words.
    serializers: { req: (r) => ({ id: r.id, method: r.method, url: String(r.url).split('?')[0] }), res: (r) => ({ statusCode: r.statusCode }) },
    customLogLevel: (_q, r, e) => (e || r.statusCode >= 500 ? 'error' : r.statusCode >= 400 ? 'warn' : 'info'),
  }));
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://challenges.cloudflare.com'], frameSrc: ['https://challenges.cloudflare.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com'], styleSrc: ["'self'", "'unsafe-inline'"], fontSrc: ["'self'", 'data:'], connectSrc: ["'self'"],
      objectSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], upgradeInsecureRequests: isProd ? [] : null,
    } },
    strictTransportSecurity: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));

  app.get('/health/live', (_q, r) => void r.json({ ok: true }));
  app.get('/health/ready', (_q, r) => void r.status(dbReady() ? 200 : 503).json({ ok: dbReady() }));

  const api = Router();
  api.use((_q, r, next) => { r.setHeader('Cache-Control', 'no-store'); next(); });
  api.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => isTest, keyGenerator: (req) => ipKeyGenerator(req.ip ?? 'unknown', 64), handler: (_q, _r, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many requests, please slow down')) }));
  api.use(csrf, cookieParser(), express.json({ limit: '100kb' }));
  api.use(authRouter, usersRouter, postsRouter, categoriesRouter, campaignsRouter, engagementRouter, mediaRouter, analyticsRouter, activityRouter, settingsRouter);
  api.use((_q, _r, next) => next(notFound('ROUTE')));
  app.use('/api/v1', api);

  if (!env.CLOUDINARY_URL) app.use('/uploads', express.static(uploadsDir, { immutable: true, maxAge: '1y', index: false, fallthrough: false }));
  app.use(siteRouter());
  app.use((_q, _r, next) => next(notFound('PAGE')));
  app.use(errorHandler);
  return app;
}
