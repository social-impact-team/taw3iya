import { z } from 'zod';

export const LANGS = ['ar', 'fr'] as const;
export const REACTION_TYPES = ['like'] as const;
export const POST_STATUSES = ['draft', 'published', 'hidden', 'archived'] as const;
export const ROLES = ['user', 'admin'] as const;
export const ACCOUNT_STATES = ['active', 'invited', 'pending', 'rejected', 'suspended', 'banned'] as const;
export const BROWSER_EVENTS = ['post_view', 'share_clicked', 'category_opened', 'campaign_opened'] as const;
export const CATEGORY_ICONS = [
  'heart-pulse', 'leaf', 'graduation-cap', 'cpu', 'shield-check', 'users', 'car', 'coins', 'palette',
  'baby', 'droplets', 'flame', 'scale', 'megaphone', 'book-open', 'globe', 'brain', 'utensils',
] as const;
export const EXPORT_DATASETS = ['daily', 'posts', 'categories', 'campaigns'] as const;
export const LIMITS = { imagesPerPost: 10, imageBytes: 5 * 1024 * 1024, comment: 1000, title: 160, description: 8000 } as const;

export type Lang = (typeof LANGS)[number];
export type PostStatus = (typeof POST_STATUSES)[number];
export type Role = (typeof ROLES)[number];
export type AccountState = (typeof ACCOUNT_STATES)[number];

const id = z.string().regex(/^[a-f\d]{24}$/i);
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const COMMON = ['password', 'passw0rd', 'motdepasse', 'qwerty', 'qwertyuiop', 'azerty', 'azertyuiop', 'taw3iya', 'taweiya', 'iloveyou', 'administrator', 'administrateur', 'admin', 'welcome', 'bienvenue', 'letmein', 'abcdefghij', 'abcdefgh', 'abcdef', 'abc', '1q2w3e4r5t', 'bonjour', 'football', 'tunisia', 'tunisie', 'algerie', 'maroc'];
/** A common word stays easy to guess when digits or symbols are added around it, or when it is repeated. */
export function isEasyToGuess(p: string) {
  const low = p.toLowerCase();
  const letters = low.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  return new Set(low).size < 5 || !letters || COMMON.some((w) => low === w || letters.split(w).join('').replace(/[^\p{L}]/gu, '') === '');
}
export const password = z.string().min(10).max(128).refine((p) => !isEasyToGuess(p), { message: 'too_common' });
const displayName = z.string().trim().min(2).max(60);
const reason = z.string().trim().min(3).max(500);
const text = (max: number) => z.string().trim().max(max);
const date = z.iso.datetime({ offset: true });
const localized = (max: number, min = 1) => z.strictObject({ ar: z.string().trim().min(min).max(max), fr: z.string().trim().min(min).max(max) });

export const schemas = {
  id,
  register: z.strictObject({ displayName, email, password, locale: z.enum(LANGS).default('ar'), ageConfirmed: z.boolean().optional(), turnstileToken: z.string().max(4096).optional() }),
  login: z.strictObject({ email, password: z.string().min(1).max(128) }),
  twoFactorLogin: z.strictObject({ challenge: z.string().max(2000), code: z.string().trim().min(6).max(20) }),
  tokenPassword: z.strictObject({ token: z.string().min(20).max(200), password }),
  passwordOnly: z.strictObject({ password: z.string().min(1).max(128) }),
  code: z.strictObject({ code: z.string().trim().regex(/^\d{6}$/) }),
  profile: z.strictObject({ displayName: displayName.optional(), locale: z.enum(LANGS).optional() }),
  changePassword: z.strictObject({ currentPassword: z.string().min(1).max(128), newPassword: password }),

  feed: z.strictObject({
    cursor: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(30).default(10),
    category: z.string().max(120).optional(), campaign: z.string().max(200).optional(),
    q: z.string().trim().max(100).optional(), sort: z.enum(['latest', 'popular']).default('latest'),
    highlighted: z.enum(['true']).optional(), lang: z.enum(LANGS).optional(),
  }),
  reaction: z.strictObject({ type: z.enum(REACTION_TYPES).default('like') }),
  comment: z.strictObject({ body: z.string().trim().min(1).max(LIMITS.comment) }),
  cursor: z.strictObject({ cursor: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(50).default(20) }),
  events: z.strictObject({
    events: z.array(z.strictObject({
      eventId: z.uuid(), type: z.enum(BROWSER_EVENTS), postId: id.optional(), categoryId: id.optional(), campaignId: id.optional(),
      source: z.enum(['feed', 'post', 'home', 'category', 'search', 'saved', 'campaign']).optional(),
    })).min(1).max(20),
  }),

  post: z.strictObject({
    title: z.string().trim().min(3).max(LIMITS.title), description: z.string().trim().min(10).max(LIMITS.description),
    lang: z.enum(LANGS), categoryId: id, campaignId: id.nullable().default(null),
    images: z.array(z.strictObject({ mediaId: id, alt: text(300).default('') })).max(LIMITS.imagesPerPost).default([]),
    sources: z.array(z.strictObject({ label: z.string().trim().min(1).max(200), url: z.url({ protocol: /^https?$/ }).max(1000) })).max(10).default([]),
    isHighlighted: z.boolean().default(false), commentsEnabled: z.boolean().default(true),
  }),
  postStatus: z.strictObject({ status: z.enum(POST_STATUSES) }),
  adminPosts: z.strictObject({
    page: z.coerce.number().int().min(1).max(1000).default(1), q: z.string().trim().max(100).optional(),
    status: z.enum(POST_STATUSES).optional(), categoryId: id.optional(), sort: z.enum(['newest', 'views', 'reactions', 'comments']).default('newest'),
  }),
  category: z.strictObject({
    name: localized(60), description: localized(300, 0).default({ ar: '', fr: '' }), icon: z.enum(CATEGORY_ICONS),
    color: z.string().regex(/^#[0-9a-f]{6}$/i), imageMediaId: id.nullable().optional(), isActive: z.boolean().default(true), order: z.number().int().min(0).max(999).default(0),
    requiresSources: z.boolean().default(false),
  }),
  deleteCategory: z.strictObject({ reassignTo: id.optional() }),
  campaign: z.strictObject({
    title: z.string().trim().min(3).max(LIMITS.title), description: text(2000).default(''), startsAt: date, endsAt: date,
    imageMediaId: id.nullable().optional(), isPublished: z.boolean().default(false), isFeatured: z.boolean().default(false),
  }).refine((c) => new Date(c.endsAt) > new Date(c.startsAt), { path: ['endsAt'], message: 'end_before_start' }),
  adminUsers: z.strictObject({
    page: z.coerce.number().int().min(1).max(10000).default(1), q: z.string().trim().max(100).optional(),
    role: z.enum(ROLES).optional(), state: z.enum(ACCOUNT_STATES).optional(),
  }),
  createAccount: z.strictObject({ displayName, email, locale: z.enum(LANGS).default('ar') }),
  reason: z.strictObject({ reason }),
  suspend: z.strictObject({ reason, until: date }),
  adminComments: z.strictObject({ page: z.coerce.number().int().min(1).max(1000).default(1), status: z.enum(['visible', 'hidden']).optional(), q: z.string().trim().max(100).optional() }),
  commentStatus: z.strictObject({ status: z.enum(['visible', 'hidden']) }),
  activity: z.strictObject({ page: z.coerce.number().int().min(1).max(1000).default(1), action: z.string().max(60).optional(), actorId: id.optional(), targetId: id.optional() }),
  analytics: z.strictObject({ from: z.iso.date(), to: z.iso.date(), categoryId: id.optional() })
    .refine((r) => r.from <= r.to && (Date.parse(r.to) - Date.parse(r.from)) / 864e5 <= 366, { path: ['to'], message: 'bad_range' }),
  exportQuery: z.strictObject({ from: z.iso.date(), to: z.iso.date(), categoryId: id.optional(), format: z.enum(['csv', 'xlsx']) })
    .refine((r) => r.from <= r.to && (Date.parse(r.to) - Date.parse(r.from)) / 864e5 <= 366, { path: ['to'], message: 'bad_range' }),
  settings: z.strictObject({ registrationMode: z.enum(['auto', 'manual']), commentsEnabled: z.boolean(), minimumAge: z.number().int().min(5).max(21).nullable() }),
};
