# Iskra API

Russian API gateway to Chinese AI models (Seedance, DeepSeek, GLM, Qwen, Kimi, MiniMax).

| Path | What | Owner |
|---|---|---|
| [`web/`](web) | Brand site `iskraapi.com` — Next.js 16, ru/en/zh, SEO/GEO, live prices from New API | ours |
| [`deploy/`](deploy) | Docker Compose stack, Caddy routing, New API pin + settings-as-code | ours |
| [`scripts/`](scripts) | New API upgrade check & settings sync | ours |
| New API | Accounts, API keys, wallet, billing, model routing, admin — `console.` / `api.` subdomains | **upstream, unmodified** ([QuantumNous/new-api](https://github.com/QuantumNous/new-api), AGPL-3.0) |

Design and the New API integration rules: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Develop the site

```bash
cd web
npm install
npm run dev            # http://localhost:3000, /en, /zh
# optional: live prices from a local New API
NEWAPI_INTERNAL_URL=http://localhost:3001 npm run dev
```

## Run the whole stack

```bash
cp deploy/.env.example deploy/.env   # fill in domain + secrets
cd deploy && docker compose up -d --build
# first start: create the root user in the console, issue an access token, then
node ../scripts/newapi-apply-options.mjs
```

On GCP (europe-north1): `deploy/gcp/create.sh` (VM + IP + firewall), `deploy/gcp/cloudsql.sh`
(private-IP Cloud SQL PostgreSQL 17 for New API; writes the DSN into the VM's `.env` and turns off
the bundled Postgres), then `deploy/gcp/deploy.sh`. Settings live in `deploy/gcp/config.sh`.

## Upgrade New API

```bash
scripts/newapi-upgrade.sh            # release notes → contract check → pin new digest
```
