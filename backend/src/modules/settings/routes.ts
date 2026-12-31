import { Router } from 'express';
import { schemas } from '@shared';
import { env } from '../../config/env';
import { route } from '../../http/api';
import { mlConfigured } from '../../integrations/ml';
import { getSettings, Settings } from '../../models';
import { logActivity } from '../activity/log';

export const settingsRouter = Router();
const view = async () => { const s = await getSettings(); return { registrationMode: s.registrationMode, commentsEnabled: s.commentsEnabled, minimumAge: s.minimumAge ?? null }; };
route(settingsRouter, 'get', '/config', { access: 'public' }, async () => { const s = await view(); return { minimumAge: s.minimumAge, commentsEnabled: s.commentsEnabled, turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? null, adminTwoFactor: env.REQUIRE_ADMIN_2FA }; });
route(settingsRouter, 'get', '/admin/settings', { access: 'settings:manage' }, async () => ({
  ...(await view()),
  // Whether each service is configured. Never the values.
  services: { images: !!env.CLOUDINARY_URL, botCheck: !!env.TURNSTILE_SECRET_KEY, atlasSearch: env.SEARCH_PROVIDER === 'atlas', mlService: mlConfigured() },
  timeZone: env.ANALYTICS_TZ,
}));
route(settingsRouter, 'put', '/admin/settings', { access: 'settings:manage', body: schemas.settings }, async ({ req, auth, body }) => {
  const before = await view();
  await Settings.updateOne({ _id: 'site' }, body, { upsert: true });
  await logActivity({ actorId: auth.user._id, action: 'settings.updated', targetType: 'settings', changes: { from: before, to: body }, requestId: req.id });
  return view();
});
