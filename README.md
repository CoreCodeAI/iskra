# Iskra API

Russian API gateway to Chinese AI models (Seedance, DeepSeek, GLM, Qwen, Kimi, MiniMax).

| Path | What |
|---|---|
| [`web/`](web) | Marketing site (`iskraapi.com/`, `/en`, `/zh`) — Next.js 16, SEO/GEO. Its menu bar is the console's, read from New API; prices live on the console's `/pricing` |
| [`console/`](console) | Our fork of [New API](https://github.com/QuantumNous/new-api) (Go backend + React console): accounts, API keys, wallet, billing, routing, admin, relay. Iskra look and feel; changes listed in [console/ISKRA-CHANGES.md](console/ISKRA-CHANGES.md) |
| [`deploy/`](deploy) | Docker Compose stack, Caddy routing, GCP scripts, New API settings-as-code |
| [`scripts/`](scripts) | Console image build, upstream update, settings sync |

This repository is licensed under the **GNU AGPL-3.0** ([LICENSE](LICENSE)). `console/` is derived from New API and additionally carries the attribution terms in [console/NOTICE](console/NOTICE) (AGPLv3 §7), which must be preserved.

Development workflow (worktree per task, Agent Notes, lessons, checks): [AGENTS.md](AGENTS.md).

One domain: the marketing paths go to `web/`, everything else (`/sign-in`, `/dashboard`, `/keys`, `/api/*`, `/v1/*`) to the console. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Develop the site

```bash
cd web
npm install
npm run dev            # http://localhost:3000, /en, /zh
# optional: the console's menu bar from a local New API
NEWAPI_INTERNAL_URL=http://localhost:3001 npm run dev
```

## Run the whole stack

```bash
cp deploy/.env.example deploy/.env   # fill in domain + secrets
cd deploy && docker compose up -d --build
# first start: create the root user in the console, issue an access token, then
node ../scripts/newapi-apply-options.mjs
node ../scripts/newapi-apply-pricing.mjs   # model prices from deploy/new-api/pricing.json
```

On GCP (europe-north1): `deploy/gcp/create.sh` (VM + IP + firewall), `deploy/gcp/cloudsql.sh`
(private-IP Cloud SQL PostgreSQL 17 for New API; writes the DSN into the VM's `.env` and turns off
the bundled Postgres), then `deploy/gcp/deploy.sh`. Settings live in `deploy/gcp/config.sh`.

## Console image and upstream updates

```bash
scripts/console-build.sh                     # by hand only: Cloud Build -> Artifact Registry, tagged by the console/ tree
scripts/newapi-vendor-update.sh v1.0.0-rc.X  # import a new upstream release into vendor/new-api and merge it into console/
```
