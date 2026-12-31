# TAW3IYA: Requirements

Status: **proposed, awaiting approval**. Covers deliverables 1 to 4.
Decision numbers (D1, D2...) refer to the table in [README.md](../README.md).

## 1. Requirements analysis

### What the product is

A single publisher (TAW3IYA) broadcasts awareness content. The public reads it, and registered users react, comment, save and share. Administrators run the content, the community and the analytics.

This is **not** a social network: users do not post, follow or message each other. That keeps moderation, feed ranking and scaling much simpler than the Instagram comparison suggests.

### Gaps and conflicts found in the brief

| # | Finding | Why it matters | Proposed resolution |
|---|---|---|---|
| G1 | Interface and content languages are never stated | Arabic needs right-to-left layout, its own search analyzer and different NLP models. Retrofitting RTL is expensive | D1 |
| G2 | "Approve registrations" exists, but no rule says when approval is needed | Manual approval of everyone stalls growth; none leaves the feature unused | D4: a setting, automatic by default |
| G3 | Every Admin can create and manage Admins | One stolen admin account can create more admins and remove the others | Rule kept as written, with safeguards (section 4); D5 and D6 |
| G4 | Share links must preview well, but a plain React SPA serves the same empty HTML for every URL | WhatsApp and Facebook would show no title or image for a shared post, hurting the main growth channel | Express injects Open Graph tags per post ([ARCHITECTURE.md](ARCHITECTURE.md)) |
| G5 | Secondary colour `#2DD4BF` has only 1.86:1 contrast on white | Fails the WCAG AA minimum of 4.5:1 for text | Use it for decoration, or as a fill under `#164E4A` text (5.08:1). Never as text on white, nor white text on it |
| G6 | Event collection is scheduled for Phase 9, but ML in Phase 11 needs history | Months of usable data would be lost | Record events from Phase 6; dashboards stay in Phase 9 |
| G7 | "Suspended" users must see their status, yet suspended access must be blocked | Contradictory if suspension simply blocks login | Restricted session that can only read status and log out |
| G8 | Health content is published with no accuracy rule | Wrong health advice can cause harm | Optional `sources[]` on posts, required by the form for Health |
| G9 | Audience country and minimum age are not stated | Determines privacy law, consent and retention duties | D8 |
| G10 | Campaigns are featured and analysed but not defined | Cannot measure a campaign without a start, an end and a post list | A `campaigns` collection; a post belongs to zero or one campaign |

### Assumptions used until you say otherwise

- MVP traffic: up to 5,000 registered users, 500 daily active users, 50 concurrent.
- Up to 20 administrators and 10 new posts a day.
- Images only, no video.
- One reaction type ("like") at launch. The `type` field exists from day one, so more can be added without a migration.
- Comments are visible immediately and moderated afterwards. Posts can have comments turned off.
- Comments are one level deep, with no replies to replies.

## 2. Functional requirements

Priority: **M** = MVP, **P** = production release, **L** = later, data-dependent.

### Accounts and authentication

| ID | Requirement | Pri |
|---|---|---|
| FR-A1 | Register with display name, email and password | M |
| FR-A2 | ~~Email verification~~ Removed on 2026-12-31: the site sends no email | - |
| FR-A3 | Login, logout, and logout from all devices | M |
| FR-A4 | Forgot and reset password; a reset revokes all sessions | M |
| FR-A5 | Rotating refresh tokens with reuse detection | M |
| FR-A6 | Admin-created accounts get an invite link, passed on by the administrator, that lets the person set their own password | M |
| FR-A7 | View and edit profile, change password, view account status | M |
| FR-A8 | Delete own account; export own data | P |
| FR-A9 | TOTP two-factor authentication for administrators | P, or M under D6 |

### Public website

| ID | Requirement | Pri |
|---|---|---|
| FR-P1 | Home page: featured campaigns, highlighted and latest posts, popular categories | M |
| FR-P2 | Cursor-paginated feed with TAW3IYA branding on every post | M |
| FR-P3 | Post page with stable public URL, link preview and image carousel | M |
| FR-P4 | Categories loaded from the database, with a page per category | M |
| FR-P5 | Search by text with category filter and sorting | M |
| FR-P6 | Like, change or remove a reaction; at most one per user per post | M |
| FR-P7 | Create, edit and delete own comments | M |
| FR-P8 | Save posts and see the saved list | M |
| FR-P9 | Share by native share sheet or copied link | M |
| FR-P10 | Loading, empty, error and offline states on every data view | M |
| FR-P11 | Personalised "Recommended for you" row | L |

### Administration

| ID | Requirement | Pri |
|---|---|---|
| FR-D1 | Overview with the nine counters in the brief and recent activity | M |
| FR-D2 | Post lifecycle: draft, published, hidden, archived, deleted | M |
| FR-D3 | Upload, reorder and remove several images, each with alt text | M |
| FR-D4 | Category create, edit, activate and deactivate; deletion requires reassignment of posts | M |
| FR-D5 | User list with search and filters by role and status | M |
| FR-D6 | Create User and Admin accounts | M |
| FR-D7 | Approve or reject pending registrations | M |
| FR-D8 | Suspend (24 h, 3, 7, 30 days, custom), ban, and lift either, with a mandatory reason | M |
| FR-D9 | Comment moderation: hide, restore, delete | M |
| FR-D10 | Searchable, append-only activity log | M |
| FR-D11 | Campaign management | M |
| FR-D12 | Analytics sections: users, content, categories, engagement, campaigns | P |
| FR-D13 | CSV and Excel export | P |
| FR-D14 | Review queue for suspicious activity | L |
| FR-D15 | Suggested category while writing a post, always confirmed by the admin | L |
| FR-D16 | Aggregate comment sentiment | L |

## 3. Non-functional requirements

These are **targets to be measured**, not claims.

| Area | Target | How it will be checked |
|---|---|---|
| API latency | p95 under 300 ms for feed and post reads; under 800 ms for login (Argon2 is slow by design) | k6 against staging, server logs |
| Load | 50 concurrent users, 20 requests/s sustained, errors under 1% | k6 |
| Page speed | Largest Contentful Paint under 2.5 s on mid-range mobile over 4G | Lighthouse in CI |
| Initial JS | Under 200 KB gzipped for public pages; admin code split out | Build size check |
| Availability | 99.5% a month (about 3.6 hours of downtime) on a paid host. Free hosting cannot meet this because it sleeps | Uptime monitor |
| Recovery | Lose at most 24 h of data (RPO); restore within 4 h (RTO) | Restore drill before launch |
| Security | No known high or critical findings open at launch | ZAP, `npm audit`, authorization tests |
| Accessibility | WCAG 2.2 AA on public pages | axe in Playwright plus a keyboard check |
| Test coverage | 80% or more on services; **every** protected route has a denied-access test | CI |
| Privacy | No raw IP addresses in analytics; documented retention | Schema review and data tests |
| Browsers | Last two versions of Chrome, Edge, Firefox, Safari; iOS 16+ | Playwright, plus manual iOS |

## 4. Roles and permissions

### Roles

- **Visitor**: not signed in.
- **User**: signed in, approved, and neither suspended nor banned.
- **Admin**: everything an administrator needs, including creating other Admins.
- **Owner**: *not a third role*. It is an Admin with `isOwner: true`, set only by the server's setup command. No API route can set or clear it.

### Matrix

✅ allowed · 🔐 allowed after re-entering the password · ❌ denied · "own" = only their own records

| Action | Visitor | User | Admin | Owner |
|---|:-:|:-:|:-:|:-:|
| Read published posts and categories, search | ✅ | ✅ | ✅ | ✅ |
| React, save, comment | ❌ | ✅ | ✅ | ✅ |
| Edit a comment | ❌ | own | own | own |
| Delete a comment | ❌ | own | ✅ | ✅ |
| Hide or restore any comment | ❌ | ❌ | ✅ | ✅ |
| View and edit own profile, view status | ❌ | own | own | own |
| Create, edit, publish, hide, archive, delete posts | ❌ | ❌ | ✅ | ✅ |
| See which admin created a post (`createdBy`) | ❌ | ❌ | ✅ | ✅ |
| Manage categories and campaigns | ❌ | ❌ | ✅ | ✅ |
| List and view users | ❌ | ❌ | ✅ | ✅ |
| Create a User account | ❌ | ❌ | ✅ | ✅ |
| **Create an Admin account** | ❌ | ❌ | 🔐 | 🔐 |
| Approve or reject registrations | ❌ | ❌ | ✅ | ✅ |
| Suspend, ban or restore a User | ❌ | ❌ | ✅ | ✅ |
| Delete a User account | ❌ | ❌ | 🔐 | 🔐 |
| Promote a User to Admin | ❌ | ❌ | 🔐 | 🔐 |
| Suspend, ban, demote or delete another Admin (D5) | ❌ | ❌ | 🔐 | 🔐 |
| Any of the above against the **Owner** | ❌ | ❌ | ❌ | ❌ |
| Change own role or lift own sanction | ❌ | ❌ | ❌ | ❌ |
| View analytics and activity log | ❌ | ❌ | ✅ | ✅ |
| Export datasets | ❌ | ❌ | 🔐 | 🔐 |
| Edit or delete activity log entries | ❌ | ❌ | ❌ | ❌ |
| Transfer ownership | ❌ | ❌ | ❌ | server command only |

### Safeguards around "every Admin can create Admins"

1. The password is re-entered (step-up, valid 10 minutes) before the action.
2. The new Admin has no access until they use the invite link.
3. Creating, promoting, demoting or removing an Admin is recorded in the activity log. The Owner is not notified, because the site sends no email.
4. Each Admin can create at most 5 Admins a day.
5. The request body never contains a trusted role. Creating an Admin uses its own route with its own permission check.
6. Role change, session revocation and log entry happen in one database transaction.

**Remaining risk:** a hijacked Admin session whose password is also known can still remove other Admins until the Owner reacts. Admin 2FA (D6) is the control that really reduces this.
