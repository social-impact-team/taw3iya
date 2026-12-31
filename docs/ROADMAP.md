# TAW3IYA: Technology, Scope, Risks and Roadmap

Status: **proposed, awaiting approval**. Covers deliverables 16 to 19.

## 1. MVP versus production

| Area | MVP (end of Phase 8) | Production (end of Phase 14) |
|---|---|---|
| Purpose | Prove people read and engage | Serve the public reliably |
| Features | Accounts, feed, search, engagement, full admin panel, campaigns | Plus analytics, exports, account export and deletion, admin 2FA |
| Data | Events recorded, basic counters | Dashboards, Python ETL, quality checks |
| Machine learning | None; "popular" and "latest" | Only models that passed their data gate |
| Hosting | Free, sleeps when idle | Always-on paid host, custom domain |
| Database | Atlas free | Flex if measurements require it |
| Backups | Manual before risky changes | Nightly, with a tested restore |
| Monitoring | Logs, health check | Sentry, uptime alerts, documented incident steps |
| Testing | Unit, integration, authorization, main journeys | Plus load, ZAP, accessibility, restore drill |
| Audience | Invited testers | Public |

**An MVP that looks finished is not production-ready.** The gate is the Phase 13 evidence, not appearance.

## 2. Technology selection matrix

### REQUIRED NOW

| Technology | Why it suits TAW3IYA |
|---|---|
| React, Vite, React Router | Your chosen stack; fast builds and easy code splitting for the admin area |
| Tailwind CSS | Brand palette as theme tokens; logical properties support RTL |
| Redux Toolkit with RTK Query, Axios | Server cache, loading states and optimistic likes with little code |
| Node.js 24 LTS, Express | Main stack. Node 24 is a listed LTS line and is already on your machine |
| MongoDB Atlas, Mongoose | Main stack; the free tier covers the MVP; Atlas Search handles Arabic |
| Zod | One schema validates both the form and the API |
| Argon2id | Modern password hashing, as you required |
| Helmet, rate limiting | Baseline HTTP protection |
| Pino | Structured logs with built-in redaction. Chosen over Winston for speed and simplicity |
| Cloudinary | Storage, resizing and CDN in one free service |
| Cloudflare Turnstile | Free bot check on registration |
| Test runner, Supertest, Playwright | Security rules need automated proof |
| Git, GitHub | Review and history |

### RECOMMENDED NOW

| Technology | Why it suits TAW3IYA |
|---|---|
| TypeScript (D2) | Catches errors in role and permission code; shares types between client and server |
| Vitest instead of Jest (D7) | Understands Vite and modern modules natively; near-identical syntax to Jest |
| GitHub Actions | Free checks on every pull request, from Phase 4 |
| Docker Compose | Local MongoDB with transactions. Optional if you use Atlas for development |
| Lucide React | Consistent icons, small bundle |
| Dependabot, `npm audit` | Free vulnerability alerts |
| Sentry | Free tier; useful as soon as testers arrive |
| Cloudflare DNS and CDN | Free protection, once a domain exists |

### OPTIONAL, or scheduled for a later phase

| Technology | When and why |
|---|---|
| Python, pandas, NumPy | Phase 10: ETL. Planned, just not needed on day one |
| scikit-learn | Phase 11: first models |
| FastAPI | Phase 11: live category suggestion only |
| Matplotlib, Plotly | Phases 10 and 11: analysis reports, not the web dashboard |
| Recharts | Phase 9: dashboard charts in React |
| Power BI Desktop | Phase 9: from exported files |
| MLflow | Phase 11: local tracking |
| Hugging Face Transformers | Phase 11: only if simpler sentiment methods fail |
| Postman | Manual API exploration |
| k6, OWASP ZAP | Phase 13: load and security testing |
| DuckDB | Phase 10: SQL practice and analysis on files |

### Part 21 evaluation

| Technology | Purpose | Now? | Later? | Cost | Complexity | Simpler alternative | Class |
|---|---|---|---|---|---|---|---|
| Redis | Shared cache and limits | No | Yes, with 2+ instances | Low | Low | In-memory cache, MongoDB counters | FUTURE SCALING |
| WebSockets (Socket.IO) | Live updates | No | Yes, for notifications | Low | Medium | Refetch on focus, polling every 30 to 60 s | FUTURE SCALING |
| RabbitMQ | Job queue | No | Maybe | Low to medium | Medium | In-process scheduler | FUTURE SCALING |
| Kafka | High-volume event streams | No | Very unlikely | High | High | Batched inserts into MongoDB | FUTURE SCALING |
| Kubernetes | Orchestrating many containers | No | Unlikely | High | High | Managed host with one container | FUTURE SCALING |
| Microservices | Independent teams and scaling | No | Only the Python service | Medium | High | Modular monolith | FUTURE SCALING |
| RPC (gRPC) | Fast calls between services | No | Unlikely | Low | Medium | Signed REST | FUTURE SCALING |
| Serverless, AWS Lambda | Run code on demand | No | Possibly, isolated tasks | Low at small scale | Medium | Scheduled job on the host | OPTIONAL |
| Database sharding | Split very large data | No | Not foreseeable | High | High | Indexes, larger cluster, replicas | FUTURE SCALING |
| DynamoDB | AWS key-value database | No | No; would duplicate MongoDB | Usage-based | Medium | MongoDB | OPTIONAL, not recommended |
| TensorFlow | Deep learning | No | Unlikely | Free, heavy to host | High | scikit-learn | OPTIONAL, not recommended |
| PyTorch | Deep learning | No | Only beneath Transformers | Free, heavy to host | High | scikit-learn | FUTURE SCALING |

The architecture keeps these doors open: jobs sit behind one scheduler interface, limits and cache behind one module, and services emit internal events that a WebSocket layer could forward.

## 3. Risk analysis

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|:-:|:-:|---|
| R1 | Scope too large for one developer | High | High | Strict MVP line; each phase ends in something usable; ML may be postponed without harm |
| R2 | Too little data for meaningful ML | High | Medium | Data gates, useful baselines, events recorded from Phase 6 |
| R3 | Compromised admin account | Medium | High | 2FA, step-up, Owner protection and alerts, immediate revocation |
| R4 | Inaccurate health or safety content | Medium | High | Sources field, editorial checklist, quick hide action, visible correction date |
| R5 | Abusive comments | High | Medium | Rate limits, moderation queue, per-post switch, sanctions |
| R6 | Free limits reached (100 operations/s, 0.5 GB) | Medium | Medium | Alerts at 70%, caching, known upgrade prices |
| R7 | Data loss | Low | High | Own off-site backups and restore drills |
| R8 | Privacy non-compliance | Medium | High | Data minimisation, retention limits, deletion; confirm local law (D8) |
| R9 | Anyone can register with an address they do not own | Medium | Medium | Manual approval mode, Turnstile, admin tools to ban or delete |
| R10 | Vendor lock-in | Low | Medium | Vendors wrapped in `integrations/`; Atlas Search is the hardest to replace |
| R11 | Poor NLP on dialect | High | Low | Test on real comments; do not ship if weak |
| R12 | Misleading analytics from bots | Medium | Medium | View rules, server-side facts, figures labelled as estimates |

R8 is a technical view, not legal advice.

## 4. Development roadmap

**Progress (2026-12-31):** phases 1 to 9 are built and tested locally, apart from staging and CI. Phase 10 has its first pipeline. Phases 11 to 14 have not started.

Your 14 phases stay in order. Size is relative effort (S, M, L, XL).

| Phase | Size | Result | Exit gate |
|---|:-:|---|---|
| 1. Requirements | S | This package | **Your approval** |
| 2. Architecture | M | This package | **Your approval** |
| 3. Database design | S | Final schemas, indexes, event contract | **Your approval** |
| 4. Security foundation | M | App skeleton, config, middleware, logging, CI | CI green; server refuses invalid config |
| 5. Authentication | L | All account flows | Every flow and denied path tested |
| 6. Backend | XL | All modules, event recording, `API.md` | Every route has allow and deny tests |
| 7. Frontend | XL | Public site | Main journeys pass on mobile and desktop; accessibility check |
| 8. Admin dashboard | L | All admin screens | **MVP review with you** |
| 9. Analytics | L | KPIs, dashboard, exports | KPIs match hand-calculated fixtures |
| 10. Data engineering | M | Python ETL and quality checks | Re-running gives identical results |
| 11. Data science | L | Models that pass their gates | Beats baseline; model card approved |
| 12. Infrastructure | M | Production pipeline, backups, monitoring | Restore and rollback both rehearsed |
| 13. Testing and optimisation | L | Load, security, data, accessibility reports | No open high or critical issue; targets met or exceptions accepted |
| 14. Deployment | S | Public launch | Post-launch checks pass; **your approval** |

### Two small adjustments that need your approval (D9)

You asked for this exact sequence, so nothing is reordered silently:

1. **Move basic CI and a staging deploy earlier**, from Phase 12 to Phases 4 and 5. Cookies behave differently on a real host, and finding that out in Phase 12 would be costly.
2. **Record analytics events from Phase 6.** Dashboards stay in Phase 9.

One consequence of the order: Phase 11 needs real usage, but public launch is Phase 14. Invited testers after Phase 8 will not generate enough data for most models. The realistic path is to build the baselines and pipelines in Phase 11, launch, then train models as each gate is reached.
