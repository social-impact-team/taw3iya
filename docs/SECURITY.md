# TAW3IYA: Authentication, Authorization and Security

Status: **proposed, awaiting approval**. Covers deliverables 9 and 10.
These controls reduce risk. No system is 100% secure.

## 1. Authentication

### Registration and links

- **Registration** signs the person in at once, or puts the account on hold when manual approval is on.
- **The site sends no email.** An address is only a sign-in name: nothing proves that it belongs to the person. The form also reveals that an address is already registered; a limit of 5 attempts an hour per IP slows down anyone testing addresses.
- **Accounts created by an administrator** come with a link valid for 72 hours. The person chooses the password there.
- **Forgotten password:** an administrator, after re-entering their own password, creates a link valid for 24 hours. Creating it is recorded in the activity log.
- Links work once, a new one cancels the previous one, and only a hash is stored. **Whoever holds the link can set the password**, so an administrator must check who is asking and pass it on privately.
- **Owner:** no administrator can create a link for the owner. The `create-owner` command does, and requires access to the server.
- Passwords are hashed with Argon2id; common passwords are refused.

### Login decision

```mermaid
flowchart TD
    A[Email and password] --> B{Rate limit OK?}
    B -- no --> X1[429, try later]
    B -- yes --> C{Password correct?}
    C -- no --> X2[Generic error]
    C -- yes --> E{Banned?}
    E -- yes --> X4[No session. Show ban reason]
    E -- no --> F{Suspended, pending or rejected?}
    F -- yes --> X5[Restricted session: status and logout only]
    F -- no --> G{2FA enabled?}
    G -- yes --> H[Ask for code]
    G -- no --> I[Full session]
    H --> I
```

Account state is revealed only **after** a correct password. For unknown emails a dummy hash is computed, so response time does not reveal whether an account exists.

### Sessions

| Item | Design |
|---|---|
| Access token | Signed JWT, 10 min, holds only user ID, session ID and `sessionVersion` |
| Refresh token | 256-bit random value, 14 days, stored as a hash, replaced on every use |
| Cookies | `HttpOnly`, `Secure`, `SameSite=Lax`, `__Host-` prefix on the access cookie; refresh cookie limited to `/api/v1/auth` |
| Reuse detection | An already-used refresh token revokes that whole login family. A 10 s grace period covers two tabs refreshing at once |
| Immediate revocation | Every authenticated request loads the user's role, state and `sessionVersion`. Bans, demotions and password resets take effect on the **next request**, not after the token expires |

The last row costs one indexed read per request. It is worth it: role and state are never trusted from the token.

**Password rules:** 10 to 128 characters, no forced symbols, common passwords rejected. Argon2id starts at 19 MiB, 2 iterations, parallelism 1, then is tuned on the real host. Concurrent hashes are capped so that a login flood cannot exhaust a 512 MB server.

## 2. Authorization

1. `authenticate` establishes the user and their current state from the database.
2. `authorize('post:publish')` checks a **permission**, not a role name, against one central matrix.
3. The service checks ownership and target rules: own comment only, never the Owner, never yourself.
4. `stepUp` requires the password again for 🔐 actions in the [matrix](REQUIREMENTS.md).

Routes are **denied by default**. A test lists every registered route and fails if one declares neither a permission nor `public`.

## 3. Security architecture

```mermaid
flowchart LR
    R[Request] --> L1[Cloudflare: TLS, DDoS protection, bot filtering]
    L1 --> L2[Helmet, size limits, rate limit, CSRF]
    L2 --> L3[Zod: strict schemas, unknown fields rejected]
    L3 --> L4[Authentication and account state]
    L4 --> L5[Permission, ownership, step-up]
    L5 --> L6[Service rules and transactions]
    L6 --> L7[(Database: least-privilege user, unique indexes)]
    L6 --> L8[Activity log]
```

| Threat | Controls |
|---|---|
| Stolen or guessed password | Argon2id, limits per IP **and** per account, common passwords refused, admin 2FA; Turnstile on registration when configured |
| Role escalation | Role never accepted from general request bodies; dedicated routes; step-up; Owner protected; every change logged |
| NoSQL injection | Zod requires strings where strings are expected, so `{ "$gt": "" }` is rejected; search text is escaped, so a user regex never reaches a query |
| Mass assignment | Explicit allowlist of updatable fields per route |
| Cross-site scripting | Posts and comments are plain text, escaped by React; strict Content Security Policy; no `dangerouslySetInnerHTML`; escaped values in link previews |
| CSRF | SameSite cookies, `Origin` check, and a custom header on every state-changing request |
| CORS abuse | Same origin in production; exact allowlist elsewhere; never `*` with credentials |
| Malicious uploads | Admin only; 5 MB and 10 images per post; type checked from file bytes; pixel limit; **re-encoded with sharp**, which strips hidden payloads and GPS metadata; SVG rejected; random filenames |
| Account enumeration | Same response and timing for an unknown address and a wrong password. Registration does reveal addresses in use, slowed by its limit |
| Spreadsheet injection in exports | Cells starting with `=`, `+`, `-` or `@` are neutralised |
| Admin identity leak | One public serializer omits `createdBy`; a test asserts that it never appears in public responses |
| Bypassing Cloudflare | Direct access to the host's default address is disabled or refused; client IP is trusted only from the proxy |
| Secrets exposure | Environment variables only, validated at start; `.env` ignored; secret scanning planned with CI; separate secrets per environment |
| Vulnerable packages | Lockfile, `npm audit`; Dependabot planned |

### Initial rate limits

| Route | Limit |
|---|---|
| Login | 5 failures per account and 20 per IP in 15 min; delays rather than permanent lockout, so attackers cannot lock people out |
| Register | 5 per IP an hour |
| Links created by an administrator | 20 an hour |
| Comments | 5 a minute per user |
| Reactions and saves | 60 a minute per user |
| Event intake | 120 a minute per IP |
| General API | 300 a minute per IP |

Shared networks such as schools and mobile carriers put many people behind one IP, so IP limits need tuning with real traffic. Authentication limits are stored in MongoDB so that a restart does not reset them; the others are in memory while there is one instance.

### Logging

- **Activity log** (database): who did what to which target, visible to admins.
- **Technical log** (Pino): requests, errors, latency. Passwords, cookies, tokens and authorization headers are redacted, and a test verifies this.
- Public errors contain a code and request ID, never a stack trace.
- The app cannot edit activity logs, but someone with full database access could. Nightly backups outside Atlas limit this.

### Security testing before launch

OWASP Top 10 checklist, ZAP scan on staging, and automated tests for each case in Part 22: role escalation, invalid and replayed tokens, brute force, injection, CSRF, hostile uploads, suspended access.
