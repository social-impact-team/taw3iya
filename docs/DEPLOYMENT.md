# TAW3IYA: Configuration and Deployment

Every setting lives in `.env` locally, and in the host's environment settings online. [.env.example](../.env.example) lists them all. Never commit `.env`.

## Accounts and credentials to obtain

| Service | Variable | Where to find it | Without it |
|---|---|---|---|
| MongoDB Atlas | `MONGODB_URI` | Database > Connect > Drivers. Put a database name after the address, such as `/taw3iya`, and replace `<db_password>` | Local database |
| Cloudinary | `CLOUDINARY_URL` | Dashboard > API keys | Images are kept in `backend/uploads` |
| Cloudflare Turnstile, optional | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Turnstile > Add widget | No bot check on registration |

In production the server **refuses to start** without an `https` `APP_URL` and Cloudinary.

If the server stops with `querySrv ECONNREFUSED`, your computer cannot look up `mongodb+srv://` addresses. Use the standard `mongodb://` form of the connection string, with the three server names.

To move from the local database to Atlas, run `npm run use-atlas` while the app is running. It asks for the password, copies the local data if Atlas is empty, and updates `.env`.

## Other production settings

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `APP_URL` | The exact public address, for example `https://taw3iya.example` |
| `JWT_SECRET`, `DATA_KEY` | New random values, different from development. Losing `DATA_KEY` disables existing two-factor logins |
| `TRUST_PROXY` | Number of proxies in front of the app: Render 1, Cloudflare and Render 2. A wrong value breaks limits per visitor |
| `ANALYTICS_TZ` | Your audience's time zone, for example `Africa/Tunis`. Set it before launch |
| `REQUIRE_ADMIN_2FA` | Keep `true` |
| `SEARCH_PROVIDER` | `basic`, or `atlas` after running `npm run search-index -w backend` once |

## Deploying

1. Build: `npm ci --include=dev && npm run build`. Start: `npm start`. One service serves both the site and the API.
2. Health check address: `/health/ready`.
3. Create the owner against the production database: `node dist/scripts/create-owner.js --email … --name …`, run from `backend/`.
4. Keep **one** instance for now: general rate limits are held in memory.

## Before opening to the public

- Decide the minimum age that applies in your country (Settings), and publish a privacy policy and terms. Both need local legal advice.
- Test real image upload and the bot check on a staging address.
- Set up backups and rehearse a restore. The free Atlas cluster has none.
- Add continuous integration, uptime and error monitoring, then run a security scan on staging.
