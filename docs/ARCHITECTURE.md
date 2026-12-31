# TAW3IYA: System Architecture

Status: **proposed, awaiting approval**. Covers deliverables 5, 7, 8 and 15.

## 1. System architecture diagram

```mermaid
flowchart TB
    subgraph Clients
        V[Visitors and users]
        A[Administrators]
    end

    CF[Cloudflare: DNS, TLS, CDN, Turnstile]

    subgraph Host[Application host: one Node.js service]
        WEB[Static React build and per-post link previews]
        API[Express REST API /api/v1]
        JOBS[Background jobs: daily rollup, clean-up]
    end

    subgraph Data
        DB[(MongoDB Atlas)]
        IMG[Cloudinary images]
    end

    subgraph Python[Python layer, added in Phases 10 and 11]
        ETL[Scheduled ETL and batch ML]
        ML[FastAPI service, only for live predictions]
    end

    MON[Sentry and logs]
    BI[Power BI Desktop]

    V --> CF
    A --> CF
    CF --> WEB
    CF --> API
    V -. images .-> IMG
    API --> DB
    API --> IMG
    JOBS --> DB
    API --> MON
    ETL -->|read-only on source data| DB
    ETL -->|write derived data only| DB
    API -->|signed request, short timeout| ML
    A -. CSV or Excel export .-> BI
```

### Key decisions

**One deployable service (modular monolith).** Express serves both the API and the built React app. Compared with React on Vercel plus an API on Render:

| | One origin (recommended) | Vercel + Render |
|---|---|---|
| Auth cookies | Same-site, just work | On default `vercel.app` and `onrender.com` domains, cookies are cross-site and Safari blocks them. Needs a custom domain or a proxy |
| CORS | None needed in production | Must be configured and maintained |
| Link previews for shared posts | Express inserts the tags | Needs an extra serverless function |
| Deploys | One; frontend and API never mismatch | Two to coordinate |
| Global static speed | Good, assets cached by Cloudflare | Slightly better |
| Licence | No restriction found | Vercel's free plan is limited to personal or non-commercial use |

The cost is that a backend restart also affects the site. At this scale that is acceptable, and the React build can move to a CDN host later without code changes.

**Link previews without server-side rendering.** For `/p/:slug`, Express reads the post and inserts `<title>`, description and Open Graph tags (HTML-escaped) into `index.html`. This avoids adopting Next.js, which would leave the MERN stack you asked for. Trade-off: search engines must run JavaScript to see the full page body.

**No email.** The site sends no messages, so it needs no email provider or domain for sending. Administrators pass one-time links on by hand. This keeps things simple but does not scale to many forgotten passwords, and addresses are never proven to belong to anyone.

**In-process jobs first.** A small scheduler handles clean-up and rollups, using a database lock so that a second instance cannot run them twice. No Redis or queue is needed. On sleeping free hosting jobs run late, so they must catch up on start.

## 2. Backend folder structure

```text
backend/
├── src/
│   ├── app.ts            # middleware and routes
│   ├── server.ts         # start-up, graceful shutdown
│   ├── config/           # validated environment, database, logging with redaction
│   ├── http/             # route() helper, permissions, rate limits, errors
│   ├── models/           # account, content, engagement, system
│   ├── modules/          # auth, users, posts, categories, campaigns, engagement,
│   │                     # media, analytics, activity, settings, share
│   ├── integrations/     # turnstile, ml (client only)
│   ├── jobs/             # daily metrics, counters, clean-up
│   └── utils/
├── scripts/              # setup, local database, create-owner, seed, search index
└── tests/
```

Every endpoint is declared with `route()`, which must be told who may call it. It checks the session, account state, permission, recent password and input before the handler runs, so none of these can be forgotten.

## 3. Frontend folder structure

```text
frontend/
├── src/
│   ├── main.tsx          # router
│   ├── app/              # store, API definitions, types
│   ├── pages/            # public site, sign-in, post, profile
│   ├── admin/            # loaded only when an administrator opens it
│   ├── components/       # shared interface pieces
│   ├── i18n/             # Arabic and French
│   └── lib/              # Axios, view tracking, formatting
└── tests/
e2e/                      # browser journeys
shared/                   # rules used by both client and server
python/                   # data pipeline
```

- **State:** RTK Query holds server data; Redux holds only messages and the person's latest likes and saves; filters stay in the URL.
- **Axios** is the transport underneath RTK Query, so session renewal exists once.
- Hiding an admin button is only convenience. The server decides.

## 4. API conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1`; admin routes under `/api/v1/admin` |
| Success | `{ "data": ..., "meta": { "nextCursor": ... } }` |
| Error | `{ "error": { "code": "POST_NOT_FOUND", "message": "...", "requestId": "..." } }` |
| Pagination | Cursor on `(publishedAt, _id)` for the feed; page numbers in admin tables |
| Idempotency | `PUT` and `DELETE /posts/:id/reaction`; repeating a request changes nothing |
| Health | `/health/live` (process) and `/health/ready` (database) |

| Group | Main routes |
|---|---|
| Auth | `POST /auth/register`, `/login`, `/logout`, `/logout-all`, `/refresh`, `/reset-password`, `/accept-invite`, `/step-up` |
| Me | `GET/PATCH /me`, `GET /me/status`, `GET /me/saved` |
| Public | `GET /posts`, `/posts/:slug`, `/categories`, `/campaigns`, `/search` |
| Engagement | `PUT/DELETE /posts/:id/reaction`, `PUT/DELETE /posts/:id/save`, `GET/POST /posts/:id/comments`, `PATCH/DELETE /comments/:id`, `POST /events` |
| Admin | `/admin/posts`, `/admin/media`, `/admin/categories`, `/admin/campaigns`, `/admin/comments`, `/admin/users`, `/admin/admins`, `/admin/activity`, `/admin/analytics/*`, `/admin/exports` |

The full `API.md` is written alongside the modules in Phase 6.

## 5. Production infrastructure strategy

### Environments

| | Development | Staging | Production |
|---|---|---|---|
| App | Local, or Docker Compose | Free host | Paid, always on |
| Database | Local MongoDB as a single-node replica set (transactions need one) | Atlas free cluster | Separate Atlas project |
| Data | Generated seed data | Generated seed data | Real; **never copied down** |
| Deploys | n/a | Automatic from `main` | Manual approval of a release tag |

Local MongoDB does not reproduce Atlas Search, so search is integration-tested on staging.

### Service limits checked on 2026-12-31

| Service | Limits that matter | Consequence |
|---|---|---|
| Render free | Sleeps after 15 min idle, about 1 min to wake; 0.1 CPU, 512 MB; 750 h a month | Staging and demos only |
| Render paid | From $7 a month, 512 MB | Minimum for production |
| Atlas free | 0.5 GB including indexes; **100 operations/s**; no dependable backups (preview only); pauses after 30 idle days | Fine for the MVP; we must make our own backups |
| Atlas Flex | Up to $30 a month, 5 GB | First database upgrade |
| Atlas dedicated | From $56.94 a month | Only when Flex is measured to be insufficient |
| Cloudinary free | 25 credits a month; 1 credit = 1 GB storage, 1 GB image bandwidth, or 1,000 transformations | Generate a fixed set of sizes. The next plan is $99 a month, so watch usage |

**Expected monthly cost:** $0 for development and staging. Production starts at about **$7**, or up to **$37** with Atlas Flex, plus a domain name. Prices change, so recheck in Phase 12.

### Pipeline

```mermaid
flowchart LR
    F[Feature branch] --> PR[Pull request]
    PR --> C[CI: lint, types, unit, integration, build, audit]
    C --> M[Protected main]
    M --> S[Staging deploy]
    S --> E[Playwright, smoke tests, ZAP baseline]
    E --> G{Manual approval}
    G --> P[Production release tag]
    P --> H[Health check]
    H -->|fails| R[Roll back to previous image]
```

- **Branching:** trunk-based. Short `feat/*` and `fix/*` branches, squash-merged; tags `vX.Y.Z`.
- **Docker:** multi-stage build, non-root user, with the React build copied into the server image. The same image goes to staging and production.
- **Database changes:** additive first (add, backfill, switch, remove later), so rolling back code never needs a database rollback.
- **Backups:** nightly encrypted `mongodump` to private storage outside Atlas; keep 7 daily and 4 weekly copies. A restore drill is required before launch.
- **Monitoring:** external uptime check on `/health/ready`, Sentry for client and server errors, Pino JSON logs with a request ID.
- **Shutdown:** on `SIGTERM`, stop accepting requests, finish current ones (10 s limit), then close the database.

### Capacity: where the first limit is

An authenticated feed page needs about 4 database operations (session and user check, posts, own reactions, own saves). At Atlas free's 100 operations/s this gives roughly **25 feed requests/s**, just above the 20/s target. This is an estimate to confirm with a load test.

Scale in this order, moving on only when measurements require it:

1. Cache categories and the anonymous feed in memory for 30 to 60 s; let Cloudflare cache anonymous responses.
2. Atlas Flex, then a dedicated cluster.
3. Larger app instance.
4. Two or more instances behind the host's load balancer. **This is when Redis becomes justified**, for shared rate limits and cache.
5. Read replicas. Sharding is not foreseeable for this product.
