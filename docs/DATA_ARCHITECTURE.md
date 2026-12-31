# TAW3IYA: Data, Analytics and Machine Learning Architecture

Status: **proposed, awaiting approval**. Covers deliverables 11 to 14.

## 1. Data collection

```mermaid
flowchart LR
    B[Browser: views, shares, search clicks] -->|batched, every 10 s or on leaving| I[POST /events]
    S[Server: registrations, logins, reactions, comments, saves] --> W
    I --> Q[Validate, filter bots, deduplicate]
    Q --> W[(analyticsEvents, 90 days)]
    W --> R[Nightly rollup]
    R --> D[(dailyMetrics, kept)]
    D --> K[Admin dashboard]
    D --> X[CSV, Excel, Power BI]
```

**Trust rule:** anything the server can observe itself is recorded by the server. The browser reports only what the server cannot see, and those figures are treated as estimates.

### Event structure

```json
{
  "eventId": "uuid created by the sender, unique",
  "type": "post_view",
  "schemaVersion": 1,
  "actorKey": "user ID, or anonymous daily hash",
  "isAuthenticated": false,
  "postId": "...", "categoryId": "...", "campaignId": "...",
  "occurredAt": "2027-01-01T10:00:00Z",
  "meta": { "source": "feed", "device": "mobile" }
}
```

Types: `user_registered`, `user_activated`, `login`, `post_view`, `reaction_added`, `reaction_removed`, `comment_added`, `share_clicked`, `post_saved`, `post_unsaved`, `category_opened`, `search_performed`, `campaign_opened`.

The category and campaign are copied onto the event, so history stays correct if a post moves later.

### What counts as a genuine view

All of these must hold:

1. At least 50% of the post is on screen for at least 2 continuous seconds in a visible tab.
2. No view of the same post by the same actor in the previous 30 minutes.
3. The user agent is not a known bot or link-preview fetcher.
4. The viewer is not an administrator.

This filters accidental and simple automated views. It **cannot** stop a determined bot running a real browser, so views are labelled as estimates.

Likes, comments, shares and saves count **once per person, post and day**, so repeated clicking does not raise a figure.

### Privacy

- Anonymous visitors are identified by a hash of IP, user agent and a random salt that is replaced and destroyed every day. They cannot be followed across days, so **retention and monthly active users cover signed-in users only**.
- No raw IP address, email or name in events.
- Search terms are stored without a user ID, and shown only when at least 3 people used them.
- Account deletion replaces the user's `actorKey` with a random value.

## 2. KPI definitions

All days use one configured time zone. "Period" is the selected date range.

| KPI | Formula |
|---|---|
| New registrations | Accounts with `createdAt` in the period |
| User growth | (Activated accounts at end − at start) ÷ at start; shown as "n/a" if the start is 0 |
| Active user | A signed-in user with at least one view, reaction, comment, save, share or search. **Login alone does not count** |
| DAU, WAU, MAU | Distinct active users in 1, 7 and 30 days |
| Week-N retention | Users of a registration week active in week N ÷ all accounts activated that week |
| Engagements | Reactions + comments + shares + saves added in the period, counting each actor, post and action once |
| **Engagement rate** | **Engagements in the period ÷ genuine views in the period**, for the same posts. Hidden below 30 views |
| Category engagement rate | The same formula over all posts in the category. Not an average of post rates |
| Category growth | (Engagements this period − previous equal period) ÷ previous period |
| Campaign performance | Views, engagements and engagement rate of its posts between `startsAt` and `endsAt` |
| Campaign comparison | Per post and per day, because campaigns differ in size and length |

**Limitations:** engagement rate can exceed 100%, since one view can produce several actions. "Shares" means the share button was used; whether anything was sent is unknowable. **Reach and impressions are not displayed**, because the platform cannot measure them reliably.

### Dashboard

Five tabs (Users, Content, Categories, Engagement, Campaigns) with KPI cards, line and bar charts, tables, and date and category filters. Donut charts only for shares of a whole with five or fewer parts. History comes from `dailyMetrics`; today comes from a small live query and is marked "partial".

Distinct counts such as WAU **cannot be summed from daily values**. The rollup stores 1, 7 and 30-day figures separately each day.

**Power BI** starts from exported files. A direct connection would give a desktop tool production database credentials, so it is deferred.

## 3. ETL architecture

Two stages, so Python arrives only when it earns its place:

| | Phase 9 | Phase 10 |
|---|---|---|
| Tool | MongoDB aggregation run by the Node scheduler | Python, pandas |
| Job | Daily KPIs | Cohort retention, data quality, cleaned datasets, ML features |

```mermaid
flowchart LR
    E[Extract new events since last run] --> V{Validate schema, ranges, references}
    V -->|bad rows| Z[Reject file and count]
    V --> C[Clean: duplicates, missing values, time zone]
    C --> T[Transform: sessions, cohorts, features]
    T --> M[Calculate metrics]
    M --> K{Consistency checks}
    K -->|pass| L[Upsert results]
    K -->|fail| F[Stop, keep previous results, alert]
```

- **Safe to re-run:** results are upserted by `(scope, scopeId, day)`. The last 3 days are recalculated each night to catch late events.
- **Checks:** required fields present, no duplicate `eventId`, no future dates, references exist, reaction events reconcile with the reactions collection, daily volume within an expected band.
- **Run record:** start, end, rows read, rejected and written, and code version.
- **Access:** a separate database user that can read source collections, excluding credentials and tokens, and write only derived ones.
- **Where it runs:** a scheduled job on the application host, billed per minute, so likely cents a month. GitHub Actions is avoided for production data because its changing IP addresses would force the database open to the whole internet.
- **SQL:** optional, using DuckDB over exported files for analysis. No SQL server is needed.
- **Data warehouse:** reconsider only when nightly processing exceeds 30 minutes or reports need several data sources.

## 4. Data science and ML architecture

No model is trained merely because its phase has arrived. Each feature has a **data gate** and a **simple baseline it must beat**. The gates are starting estimates.

| Feature | Baseline (ships first) | First model | Data gate | Main metric |
|---|---|---|---|---|
| Recommendations | Popular recently, plus the user's top categories | Content-based (TF-IDF similarity), then hybrid | Content-based: 200 posts. Collaborative: 1,000 users with 5+ engagements | Precision@10, coverage; then an A/B test on engagement rate |
| Category suggestion | Most frequent category | TF-IDF (word and character) + logistic regression | 50+ posts in **each** category | Macro F1, at least 0.75 to launch |
| Comment sentiment | Majority class | Pretrained multilingual transformer, checked on our own comments | 500+ hand-labelled comments per language | Macro F1 per class |
| Trend forecasts | Same day last week | Seasonal smoothing or regression | 6+ months of daily data | Error compared with baseline, interval coverage |
| Anomalies | Fixed rules and robust z-scores | Isolation Forest | 3+ months, plus reviewed cases | Precision of flagged cases |

**Rules**

- New users get popular posts spread across categories, then personalisation after 5 interactions. Users can turn it off.
- Category suggestions show the top 2 with confidence. The administrator always chooses.
- Sentiment appears **only as aggregates** over 20 or more comments, never beside a person's name.
- Forecasts show a range, not one number. If the model does not beat the baseline, the baseline is shown.
- Anomalies create review items. Nothing is punished automatically.

**Language warning:** Arabic models are mostly trained on Modern Standard Arabic. Dialect, Arabic in Latin letters ("3aslema") and mixed French perform much worse. Sentiment must be tested on real comments and may be judged not good enough to ship.

### Model lifecycle

```mermaid
flowchart LR
    D[Versioned dataset snapshot] --> F[Features]
    F --> T[Train, split by time]
    T --> E{Beats baseline on untouched test set?}
    E -- no --> D
    E -- yes --> C[Model card and version]
    C --> S[Shadow run on staging]
    S --> A{Human approval}
    A --> P[Deploy]
    P --> M[Monitor inputs, quality, admin overrides]
    M -->|quality drops| D
```

Splits are **by time**, never random, because random splits leak the future into training. Each model card records dataset source, procedure, results, limitations, version and deployment date. MLflow starts as local file tracking; a hosted server is not justified for one developer.

## 5. Python service architecture

**Batch first, live service second.** Most of these outputs do not need an answer in real time:

| Capability | Mode | Reason |
|---|---|---|
| Recommendations | Nightly batch into MongoDB, read by Node | Faster and cheaper; still works if Python is down |
| Sentiment, anomalies, forecasts | Nightly batch | Only aggregates and queues are shown |
| Category suggestion | **Live, FastAPI** | The admin is waiting while writing |

So FastAPI starts with a single model endpoint. The other endpoints in your brief stay reserved under `/ml/v1/` and are built only when a live need appears.

```text
python/                  # target; today: extract, quality, metrics and pipeline, no service or model
├── taw3iya_data/
│   ├── common/          # settings, database access, logging
│   ├── etl/             # extract, validate, clean, transform, load
│   ├── quality/         # data checks
│   ├── features/
│   ├── models/          # recommend, classify, sentiment, forecast, anomaly
│   └── evaluation/      # metrics, baselines, reports
├── service/             # FastAPI: /ml/v1/classify-post, /health
├── notebooks/           # exploration only, never imported by production
├── model_cards/
├── tests/
├── pyproject.toml
└── Dockerfile
```

### Node to Python contract

- Private network where the host supports it. Each request is signed (HMAC over timestamp and body) and rejected after 60 s.
- Only the Node server calls it; the browser never does. Node has already checked the user's permission.
- Payload is minimal: title and description for classification. No user data.
- 2 s timeout, no retry, and a circuit breaker after repeated failures. On failure the form simply shows no suggestion, and **publishing always works without Python**.
- Pydantic validates input; responses include `modelVersion`; request IDs are passed through for tracing.
