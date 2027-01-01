# TAW3IYA (توعية)

A social awareness platform: one trusted publisher, an engaged community, and measured impact.

**Status:** the application works locally, from registration to the admin dashboard. It has not been deployed, and the outside services below have not been tested with real accounts.

## Run it in VS Code

You need [Node.js](https://nodejs.org) **24.24 or newer**. Check with `node --version`. Older 24.x versions crashed at random with the MongoDB driver on Windows during development.

To download the project on a new computer: `git clone https://github.com/social-impact-team/taw3iya.git`. Each developer keeps their own `.env`, which is never uploaded.

1. In VS Code choose **File > Open Folder** and open this folder (the one that contains `frontend` and `backend`).
2. Choose **Terminal > New Terminal** and run:

   ```powershell
   npm install
   npm run setup
   npm run dev
   ```

   `setup` creates `.env` with random secrets, or does nothing if it exists. `dev` starts the database, the API and the website together. Leave it running.
3. Open <http://localhost:5173>.
4. The first time, open a second terminal with the **+** button and run:

   ```powershell
   npm run create-owner -- --email you@example.com --name "Your name"
   npm run seed
   ```

   `create-owner` prints a link: open it to choose a password, then sign in at `/admin/login` and set up two-factor login. Run it again with the same address if you forget the password. `seed` adds nine starting categories; `npm run seed -- --demo` also adds sample posts, for development only.

Press **Ctrl+C** in the first terminal to stop.

## Folders

| Folder | Content |
|---|---|
| `frontend/` | Website and admin dashboard (React) |
| `backend/` | API and database models (Express, MongoDB) |
| `shared/` | Validation rules used by both, so they never disagree |
| `python/` | Data pipeline |
| `e2e/` | Browser tests |
| `docs/` | Documentation |

## What works

| Area | Included |
|---|---|
| Accounts | Registration, login, password reset through an administrator's link, profile, data export, account deletion |
| Public site | Home, explore, categories, campaigns, search, post page, likes, comments, saves, sharing with link previews |
| Administration | Overview, posts and images, categories, campaigns, comment moderation, users, admins, statistics, CSV and Excel export, activity log, settings |
| Languages | Arabic (right to left) and French |
| Data | Event recording, daily metrics, Python cleaning and metrics pipeline ([python/README.md](python/README.md)) |

## What does not exist yet

- **No machine learning model.** Only a signed client and a prepared dataset are in place.
- Hosting, continuous integration, Docker image, error monitoring (Sentry) and automated backups.
- **Email.** The site sends none, by choice. Invitations and password links are copied by an administrator and passed on personally.
- Changing the email address of an account, and transferring ownership.

## Commands

| Command | Purpose |
|---|---|
| `npm test` | Server and interface tests |
| `npm run build`, then `npm run test:e2e` | Whole journeys in Chrome; needs the local database running |
| `npm run typecheck`, `npm run lint` | Code checks |
| `npm run build`, then `npm start` | Runs the compiled application |

## Documents

- [DEPLOYMENT.md](docs/DEPLOYMENT.md): accounts and credentials to obtain, settings, going live
- [API.md](docs/API.md): every endpoint
- [TESTING.md](docs/TESTING.md): what is tested, and what is not
- [ARCHITECTURE.md](docs/ARCHITECTURE.md), [DATABASE.md](docs/DATABASE.md), [SECURITY.md](docs/SECURITY.md), [DATA_ARCHITECTURE.md](docs/DATA_ARCHITECTURE.md)
- [REQUIREMENTS.md](docs/REQUIREMENTS.md), [ROADMAP.md](docs/ROADMAP.md): scope and remaining phases

## Authors

- Toujani Mohamed Rayen ([@mohamedRayen10](https://github.com/mohamedRayen10))
- Yassmine Menjli ([@yassmine147](https://github.com/yassmine147))

© 2026 Toujani Mohamed Rayen and Yassmine Menjli. All rights reserved. See [LICENSE](LICENSE).
