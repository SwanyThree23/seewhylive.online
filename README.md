# SeeWhy LIVE

Live streaming studio for creators: live rooms with guests on stage, OBS/RTMP
and WHIP ingest, co-streaming to other platforms, replays and clips, and
creator payouts (creators keep 90%).

Live site: https://seewhylive.online · API: https://api.seewhylive.online

## What's in this repo

| Folder | What it is |
|---|---|
| `frontend/` | The main website (React + Vite). Built into `frontend/dist` and served by the server. |
| `server/` | Node 22 API and media server: Express, Socket.IO, mediasoup (WebRTC), RTMP ingest, Stripe, Postgres (Supabase) with a SQLite fallback. |
| `src/` (repo root) | The second app, built with Base44 (React Router + Tailwind). Changes pushed here sync to the Base44 Builder. |
| `base44/` | Base44 entities, functions and agents for the second app. |
| `supabase/migrations/` | Database migrations for the Supabase project. |
| `scripts/` | Server helpers, including `go-live.sh` (guided production setup). |
| `deploy/`, `nginx/`, `ecosystem.config.cjs` | Production config (MediaMTX, nginx, pm2). |
| `docs/` | Feature and architecture notes. |

## Run it locally

Requires Node 22.

```bash
# API + media server (http://localhost:3001)
cd server && npm install && cp .env.example .env   # fill in what you need
npm run dev

# Main website (Vite dev server)
cd frontend && npm install && npm run dev

# Second app (Base44)
npm install && npm run dev
```

Every setting the server reads is listed, without values, in
`server/.env.example`. Never commit real keys. `VITE_*` variables end up in the
browser, so no secret may go in one.

## Tests and checks

```bash
cd server && npm test     # server suite (node --test)
npm run lint              # second app: eslint
npm run build             # second app: vite build
cd frontend && npm run build
```

The same checks run on every pull request (`.github/workflows/ci.yml`).

## Deploys

A merge to `main` runs `.github/workflows/deploy.yml`. It builds the frontend,
calls the server's deploy webhook (authenticated with the `DEPLOY_TOKEN`
secret, which must match `DEPLOY_TOKEN` in the server's `.env`), and waits
until `/api/health` reports the new commit.

On the server the webhook runs `scripts/deploy-release.sh`: install, build,
reload, then wait for `/api/health` to report the new commit. If it doesn't,
the script **rolls back to the previous version by itself**. Log:
`/opt/seewhy/logs/deploy.log`.

To go back on purpose, run **Actions → Roll back production → Run workflow**
(empty = the merge before the current one, or paste a commit of main). Only
commits that are on main can be deployed. The next merge deploys as usual.

First-time or repair setup on the server: `bash scripts/go-live.sh`. It
checks the database connection, the deploy token, media settings and Node,
then updates and restarts the server.

## Base44 (second app)

The second app can also be edited in the Base44 Builder; changes pushed to
this repo appear there. Docs: https://docs.base44.com/Integrations/Using-GitHub
