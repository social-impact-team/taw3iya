# TAW3IYA: Testing

| Suite | Command | Covers |
|---|---|---|
| Server, 42 tests | `npm test -w backend` | Account flows, permissions on every route, attacks (role escalation, token replay, injection, cross-site requests, hostile files), publishing, metrics against hand-calculated values, exports |
| Interface, 20 tests | `npm test -w frontend` | Both translations complete, password rules, dialogs, error messages |
| Browser, 23 tests | `npm run build`, then `npm run test:e2e` | 11 steps from owner setup to audit log; then every page in Arabic and French, phone and desktop, for overflow, console errors and automated WCAG 2.2 AA rules |
| Python, 8 tests | `uv run pytest` in `python/` | Rejected rows, metrics, time zones, retention, safe re-runs |

Server tests use a real temporary MongoDB. Browser tests use Chrome, a database named `taw3iya_e2e` that is erased at each run, and the compiled application. The local database must be running (`npm run db:local`), even when `.env` points to Atlas.

## Not tested

- Real MongoDB Atlas (including Atlas Search), Cloudinary and Turnstile: they need your accounts.
- Browsers other than Chrome, real phones, and screen readers. Automated accessibility rules find only part of the problems.
- Load, and an independent security review.
- The Python pipeline connecting to a live database (see below).

**Note on Windows application control.** On the development PC, Windows blocked the Python virtual environment, so the Python tests were run with Pyodide (Python compiled for Node.js). They were also run on documents exported from the browser tests, where the results matched the dashboard. If Windows blocks Python for you too, run the pipeline on another machine or on a server.
