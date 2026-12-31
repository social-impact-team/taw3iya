# TAW3IYA: Database Architecture

Status: **proposed, awaiting approval**. Covers deliverable 6. Exact Mongoose schemas are the output of Phase 3.

## 1. Relationship diagram

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ AUTH_TOKENS : "receives"
    USERS ||--o{ POSTS : "creates (internal)"
    USERS ||--o{ REACTIONS : gives
    USERS ||--o{ COMMENTS : writes
    USERS ||--o{ SAVED_POSTS : saves
    USERS ||--o{ ACTIVITY_LOGS : "acts in"
    CATEGORIES ||--o{ POSTS : contains
    CAMPAIGNS |o--o{ POSTS : groups
    POSTS ||--o{ REACTIONS : receives
    POSTS ||--o{ COMMENTS : receives
    POSTS ||--o{ SAVED_POSTS : "is saved in"
    POSTS |o--o{ ANALYTICS_EVENTS : "is subject of"
    ANALYTICS_EVENTS }o--|| DAILY_METRICS : "rolled up into"

    USERS {
        ObjectId _id PK
        string displayName
        string email UK
        string passwordHash
        string role "user or admin"
        boolean isOwner
        date activatedAt
        string approvalStatus "pending, approved, rejected"
        object suspension "reason, by, startsAt, endsAt"
        object ban "reason, by, at"
        int sessionVersion
        ObjectId createdBy FK
        date deletedAt
    }
    SESSIONS {
        ObjectId _id PK
        ObjectId userId FK
        string tokenHash
        string previousHash
        date rotatedAt
        date stepUpAt
        date expiresAt
    }
    AUTH_TOKENS {
        ObjectId _id PK
        ObjectId userId FK
        string type "reset, invite"
        string tokenHash UK
        date usedAt
        date expiresAt
    }
    CATEGORIES {
        ObjectId _id PK
        object name "per language"
        string slug UK
        string icon
        string color
        object image
        boolean isActive
        int order
    }
    CAMPAIGNS {
        ObjectId _id PK
        string title
        string slug UK
        date startsAt
        date endsAt
        string status
        boolean isFeatured
    }
    POSTS {
        ObjectId _id PK
        string title
        string slug UK
        string description
        string lang
        ObjectId categoryId FK
        ObjectId campaignId FK
        array images "publicId, width, height, alt, order"
        array sources
        ObjectId createdBy FK
        string status
        boolean isHighlighted
        boolean commentsEnabled
        object counts "reactions, comments, saves, shares, views"
        date publishedAt
        date deletedAt
    }
    REACTIONS {
        ObjectId _id PK
        ObjectId userId FK
        ObjectId postId FK
        string type
    }
    COMMENTS {
        ObjectId _id PK
        ObjectId postId FK
        ObjectId userId FK
        string body
        string status "visible, hidden, deleted"
        date editedAt
    }
    SAVED_POSTS {
        ObjectId _id PK
        ObjectId userId FK
        ObjectId postId FK
    }
    ACTIVITY_LOGS {
        ObjectId _id PK
        ObjectId actorId FK
        string action
        string targetType
        ObjectId targetId
        object changes
        string requestId
        date createdAt
    }
    ANALYTICS_EVENTS {
        string _id PK
        string type
        string actorKey "user id or daily visitor hash"
        ObjectId postId FK
        ObjectId categoryId FK
        object meta
        date occurredAt
    }
    DAILY_METRICS {
        ObjectId _id PK
        string day "YYYY-MM-DD"
        string scope "platform, post, category, campaign"
        ObjectId scopeId
        object metrics
    }
```

Sessions are one document per login; signing out deletes it, and presenting a replaced token ends the login.

Supporting collections are not drawn: `media` (uploads), `settings`, `rateCounters`, `jobLocks` and `dailySalts`. Link tokens are shown once and only their hash is kept.

## 2. Indexes

| Collection | Index | Serves |
|---|---|---|
| users | `{ email: 1 }` unique, stored lowercase | Login, duplicates |
| users | `{ role: 1, createdAt: -1 }`, `{ approvalStatus: 1, createdAt: -1 }` | Admin filters |
| sessions | `{ userId: 1 }` | Revoke every login of a person |
| sessions, authTokens | `{ expiresAt: 1 }` TTL | Automatic cleanup |
| posts | `{ slug: 1 }` unique | Post page |
| posts | `{ status: 1, publishedAt: -1, _id: -1 }` | Feed |
| posts | `{ status: 1, categoryId: 1, publishedAt: -1, _id: -1 }` | Category feed |
| posts | `{ campaignId: 1 }` sparse | Campaign page |
| posts | Atlas Search on `title`, `description` | Search |
| reactions | **`{ userId: 1, postId: 1 }` unique**, `{ postId: 1 }` | One per user per post; counting |
| savedPosts | `{ userId: 1, postId: 1 }` unique, `{ userId: 1, createdAt: -1 }` | No duplicates; saved list |
| comments | `{ postId: 1, status: 1, createdAt: -1 }`, `{ userId: 1 }` | Thread; account deletion |
| activityLogs | `{ createdAt: -1 }`, `{ actorId: 1, createdAt: -1 }`, `{ targetId: 1, createdAt: -1 }` | Audit views |
| analyticsEvents | `{ type: 1, occurredAt: 1 }`, `{ occurredAt: 1 }` TTL | Rollups, retention |
| dailyMetrics | `{ scope: 1, scopeId: 1, day: 1 }` unique | Dashboards; safe re-runs |

**Search:** MongoDB's built-in `$text` index does not support Arabic. Atlas Search does, through its `lucene.arabic` analyzer. The free cluster allows 3 search indexes; we need one.

## 3. Main design choices

- **Separate reaction, comment and save collections** instead of arrays inside posts: documents stay small and uniqueness is enforced by the database.
- **Stored counters on posts** (`counts`): the feed never counts on the fly. Each counter changes in the same transaction as its record, and a nightly job recounts and logs any mismatch. The records are the truth; the counters are a cache.
- **Four independent account states**, as you required. Nothing is merged into one "status" field.
- **Suspension expiry is calculated** from `endsAt` on each check, so it never depends on a job running on time.
- **Validation twice:** Zod at the API edge, Mongoose and unique indexes at the database.
- **Transactions** for: reaction plus counter, role change plus session revocation plus log, category reassignment and deletion, account deletion.

## 4. Lifecycle of a post

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> published
    published --> hidden
    hidden --> published
    published --> archived
    archived --> published
    draft --> deleted
    hidden --> deleted
    archived --> deleted
    published --> deleted
    deleted --> [*] : purged after 30 days
```

*Hidden* is temporary removal from everywhere. *Archived* leaves the feed, but its direct link still works.

## 5. Retention and deletion

Periods are proposals and depend on D8.

| Data | Kept for | On deletion |
|---|---|---|
| User account | Until deleted | Personal fields erased at once; the row stays as an anonymous "Deleted user" for reference integrity |
| Comments of a deleted user | n/a | Text removed, placeholder kept |
| Reactions and saves of a deleted user | n/a | Deleted, counters adjusted |
| Invitations never used | 14 days | Purged, freeing the email address |
| Posts | Until deleted | Soft delete for 30 days, then purge the post, its engagement and its Cloudinary images |
| Categories | Until deleted | Refused while any post uses it, including drafts and archived posts; admin picks a replacement |
| Admin activity logs | 24 months | TTL, append-only |
| Login attempt logs | 90 days | TTL |
| Raw analytics events | 90 days | TTL, after rollup |
| Daily metrics | Indefinitely | Contain no personal data |
| Sessions and tokens | Until expiry | TTL |

An admin's `createdBy` reference survives account deletion as an anonymous ID, so audit history stays coherent.

## 6. Storage estimate on the free cluster (0.5 GB)

At about 400 bytes per event including indexes (an assumption to verify), 200 MB holds roughly 500,000 events. With 90-day retention that is about **5,500 events a day**, or 11 per daily active user at 500 DAU. That is tight. An alert at 70% storage triggers either shorter retention or the move to Flex (5 GB).
