import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { schemas, type AccountState } from '@shared';
import { env, isTest } from '../config/env';
import { accountState, Session, User, type UserDoc } from '../models';
import { readAccessToken } from '../modules/auth/sessions';
import { AppError, forbidden, invalid } from './errors';
import { can, type Permission } from './permissions';

/**
 * public   no session needed
 * optional public, but knows who you are when signed in
 * session  any session, including suspended or pending accounts (status page, logout)
 * user     account in good standing
 * other    a permission from the matrix (also requires 2FA for administrators)
 */
export type Access = 'public' | 'optional' | 'session' | 'user' | Permission;

export interface Auth { user: UserDoc; sessionId: string; state: AccountState }
export interface Ctx<B = unknown, Q = unknown> { req: Request; res: Response; body: B; query: Q; params: Record<string, string>; auth: Auth }

interface Options<B extends z.ZodType, Q extends z.ZodType> {
  access: Access; body?: B; query?: Q; status?: number;
  /** Requires the password to have been re-entered in the last 10 minutes. */
  stepUp?: boolean;
  limit?: { max: number; windowMs: number };
  before?: RequestHandler[];
}

/** Every route ever registered; a test checks that none lacks an access rule. */
export const registry: { method: string; path: string; access: Access; stepUp: boolean }[] = [];

export class Page { constructor(public data: unknown, public meta: Record<string, unknown>) {} }

const auths = new WeakMap<Request, Auth>();
const slug = z.string().min(1).max(200);

async function authenticate(req: Request): Promise<Auth | null> {
  const claims = await readAccessToken(req);
  if (!claims) return null;
  // Loaded on every request so bans, demotions and password resets apply immediately.
  const user = await User.findById(claims.sub).select('+totp');
  if (!user || user.deletedAt || user.sessionVersion !== claims.sv) return null;
  return { user, sessionId: claims.sid, state: accountState(user) };
}

export async function requireStepUp(auth: Auth) {
  const s = await Session.findOne({ _id: auth.sessionId, userId: auth.user._id }).lean();
  if (!s) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in');
  if (!s.stepUpAt || Date.now() - s.stepUpAt.getTime() > 10 * 60_000) throw forbidden('STEP_UP_REQUIRED', 'Please confirm your password');
}

function parse<T extends z.ZodType>(schema: T, value: unknown, where: string): z.output<T> {
  const r = schema.safeParse(value ?? {});
  if (!r.success) {
    throw invalid('VALIDATION_ERROR', 'Some fields are not valid', r.error.issues.map((i) => ({ in: where, path: i.path.join('.'), code: i.message === 'too_common' ? 'too_common' : i.code })));
  }
  return r.data;
}

export function route<B extends z.ZodType = z.ZodUndefined, Q extends z.ZodType = z.ZodUndefined>(
  router: Router, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, o: Options<B, Q>,
  handler: (c: Ctx<z.output<B>, z.output<Q>>) => unknown,
) {
  registry.push({ method, path, access: o.access, stepUp: !!o.stepUp });

  const guard = async (req: Request, _res: Response, next: NextFunction) => {
    if (o.access === 'public') return next();
    const auth = await authenticate(req);
    if (o.access === 'optional') {
      if (auth?.state === 'active') auths.set(req, auth);
      return next();
    }
    if (!auth) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in');
    if (o.access !== 'session') {
      if (auth.state !== 'active') throw forbidden('ACCOUNT_RESTRICTED', 'Your account is currently restricted');
      if (o.access !== 'user') {
        if (!can(auth.user.role, o.access)) throw forbidden();
        if (env.REQUIRE_ADMIN_2FA && !auth.user.totp?.enabledAt) throw forbidden('TWO_FACTOR_SETUP_REQUIRED', 'Turn on two-factor login first');
      }
      if (o.stepUp) await requireStepUp(auth);
    }
    auths.set(req, auth);
    next();
  };

  const limiter: RequestHandler[] = o.limit ? [rateLimit({
    windowMs: o.limit.windowMs, limit: o.limit.max, standardHeaders: 'draft-8', legacyHeaders: false,
    skip: () => isTest,
    keyGenerator: (req) => auths.get(req)?.user.id ?? ipKeyGenerator(req.ip ?? 'unknown', 64),
    handler: (_q, _s, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many requests, please slow down')),
  })] : [];

  router[method](path, guard, ...limiter, ...(o.before ?? []), async (req: Request, res: Response) => {
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.params)) params[k] = parse(k === 'slug' || k === 'dataset' ? slug : schemas.id, v, 'params');
    const out = await handler({
      req, res, params, auth: auths.get(req) as Auth,
      body: (o.body ? parse(o.body, req.body, 'body') : undefined) as z.output<B>,
      query: (o.query ? parse(o.query, req.query, 'query') : undefined) as z.output<Q>,
    });
    if (res.headersSent) return;
    if (out === undefined) { res.status(204).end(); return; }
    res.status(o.status ?? 200).json(out instanceof Page ? { data: out.data, meta: out.meta } : { data: out });
  });
}

/** IPv6 clients control a whole /64, so they are limited by that prefix. */
export const clientKey = (req: Request) => ipKeyGenerator(req.ip ?? 'unknown', 64);
