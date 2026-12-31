# TAW3IYA: API

All paths start with `/api/v1`.

- **Sign-in** uses HttpOnly cookies. Changes need the header `X-Requested-With: taw3iya` and must come from the site's own address.
- **Answers:** `{ "data": …, "meta": … }`. **Errors:** `{ "error": { "code", "message", "details", "requestId" } }`.
- **Lists:** public lists return `meta.nextCursor`, passed back as `cursor`. Admin lists use `page`.
- **Password confirmed:** the person must have re-entered the password in the last 10 minutes (`POST /auth/step-up`); otherwise the answer is `STEP_UP_REQUIRED`.
- **Request bodies** are defined once in [shared/index.ts](../shared/index.ts). Unknown fields are refused.

## Accounts

| Method | Path | Access |
|---|---|---|
| POST | `/auth/2fa/enable` | Active account |
| POST | `/auth/2fa/setup` | Active account, password confirmed |
| POST | `/auth/accept-invite` | Anyone |
| POST | `/auth/change-password` | Active account |
| POST | `/auth/login` | Anyone |
| POST | `/auth/login/2fa` | Anyone |
| POST | `/auth/logout` | Anyone |
| POST | `/auth/logout-all` | Signed in, any state |
| POST | `/auth/refresh` | Anyone |
| POST | `/auth/register` | Anyone |
| POST | `/auth/reset-password` | Anyone |
| POST | `/auth/step-up` | Active account |
| GET | `/me` | Signed in, any state |
| PATCH | `/me` | Active account |
| DELETE | `/me` | Active account |
| GET | `/me/export` | Active account |
| GET | `/me/saved` | Active account |
| GET | `/me/status` | Signed in, any state |

## Public content and participation

| Method | Path | Access |
|---|---|---|
| GET | `/campaigns` | Anyone |
| GET | `/campaigns/:slug` | Anyone |
| GET | `/categories` | Anyone |
| PATCH | `/comments/:id` | Active account |
| DELETE | `/comments/:id` | Active account |
| GET | `/config` | Anyone |
| POST | `/events` | Anyone |
| GET | `/posts` | Anyone |
| GET | `/posts/:id/comments` | Anyone |
| POST | `/posts/:id/comments` | Active account |
| PUT | `/posts/:id/reaction` | Active account |
| DELETE | `/posts/:id/reaction` | Active account |
| PUT | `/posts/:id/save` | Active account |
| DELETE | `/posts/:id/save` | Active account |
| GET | `/posts/:slug` | Anyone |

## Administration

| Method | Path | Access |
|---|---|---|
| GET | `/admin/activity` | Admin: `activity:read` |
| POST | `/admin/admins` | Admin: `admins:manage`, password confirmed |
| GET | `/admin/analytics/campaigns` | Admin: `analytics:read` |
| GET | `/admin/analytics/categories` | Admin: `analytics:read` |
| GET | `/admin/analytics/content` | Admin: `analytics:read` |
| GET | `/admin/analytics/engagement` | Admin: `analytics:read` |
| GET | `/admin/analytics/users` | Admin: `analytics:read` |
| GET | `/admin/campaigns` | Admin: `campaigns:manage` |
| POST | `/admin/campaigns` | Admin: `campaigns:manage` |
| PUT | `/admin/campaigns/:id` | Admin: `campaigns:manage` |
| DELETE | `/admin/campaigns/:id` | Admin: `campaigns:manage` |
| GET | `/admin/categories` | Admin: `categories:manage` |
| POST | `/admin/categories` | Admin: `categories:manage` |
| PUT | `/admin/categories/:id` | Admin: `categories:manage` |
| DELETE | `/admin/categories/:id` | Admin: `categories:manage` |
| GET | `/admin/comments` | Admin: `comments:moderate` |
| PATCH | `/admin/comments/:id` | Admin: `comments:moderate` |
| DELETE | `/admin/comments/:id` | Admin: `comments:moderate` |
| GET | `/admin/exports/:dataset` | Admin: `analytics:export`, password confirmed |
| POST | `/admin/media` | Admin: `media:upload` |
| GET | `/admin/overview` | Admin: `analytics:read` |
| GET | `/admin/posts` | Admin: `posts:manage` |
| POST | `/admin/posts` | Admin: `posts:manage` |
| GET | `/admin/posts/:id` | Admin: `posts:manage` |
| PUT | `/admin/posts/:id` | Admin: `posts:manage` |
| DELETE | `/admin/posts/:id` | Admin: `posts:manage` |
| PATCH | `/admin/posts/:id/status` | Admin: `posts:manage` |
| GET | `/admin/settings` | Admin: `settings:manage` |
| PUT | `/admin/settings` | Admin: `settings:manage` |
| GET | `/admin/users` | Admin: `users:read` |
| POST | `/admin/users` | Admin: `users:create` |
| DELETE | `/admin/users/:id` | Admin: `users:delete`, password confirmed |
| POST | `/admin/users/:id/approve` | Admin: `users:approve` |
| POST | `/admin/users/:id/ban` | Admin: `users:sanction` |
| POST | `/admin/users/:id/demote` | Admin: `admins:manage`, password confirmed |
| POST | `/admin/users/:id/promote` | Admin: `admins:manage`, password confirmed |
| POST | `/admin/users/:id/reject` | Admin: `users:approve` |
| POST | `/admin/users/:id/access-link` | Admin: `users:create`, password confirmed |
| POST | `/admin/users/:id/restore` | Admin: `users:sanction` |
| POST | `/admin/users/:id/suspend` | Admin: `users:sanction` |

`GET /admin/exports/:dataset` accepts `daily`, `posts`, `categories` or `campaigns`, with `from`, `to` and `format=csv|xlsx`.
