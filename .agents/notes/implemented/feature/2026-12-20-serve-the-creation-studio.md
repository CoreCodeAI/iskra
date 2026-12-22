# Agent Note: Serve the Creation Studio at canvas.iskraapi.com

Status: implemented

## Problem

CoreCode customers have a Creation Studio at `canvas.corecode.live`: a browser-only canvas
that generates images and videos with the customer's own key. Iskra's customers had none, and
CoreCode's studio is Chinese-only, connects to corecode.live and prices in dollars.

## Decision

Since 2026-12-22 the build comes from `corecode-canvas`, which builds both studios from one
source ([decision](../architecture/2026-12-22-take-the-studio-from-corecode-canvas.md)); how this
repository pins and serves it is unchanged.

- **The studio is its own private repository, `CoreCodeAI/iskra-canvas`**: a copy of
  `corecode-canvas` with a Russian interface, the Iskra name and icon, iskraapi.com as its
  built-in channel and balances in rubles. Its CI publishes the static build to
  `europe-north1-docker.pkg.dev/alphafox-506201/iskra/canvas`; it deploys nothing.
- **This repository pins and serves it.** `deploy/canvas/Dockerfile` copies the files out of
  one published tag, pinned by digest, into a Caddy image; `deploy/Caddyfile` routes
  `canvas.{$SITE_DOMAIN}` to it. The release builds it on iskra-1 like `web`, so a studio
  release or rollback is a change to that pin, reviewed and shipped like any other commit.
  iskra-1 already pulls the console from the same registry.
- **No CORS change.** New API already answers `/v1/*` and `/api/*` with
  `Access-Control-Allow-Origin: *`, which is what the studio's browser requests need.
- **One menu.** The console header and the site's bar both gain a `canvas` module, on by
  default, after the console link; the site reads the same `HeaderNavModules` as the console.

## Alternatives considered

- **Keep the studio in this repository.** This repository is public, and the studio carries
  CoreCode's private modifications of the upstream canvas.
- **Let iskra-canvas's CI deploy to iskra-1.** That repository would need an SSH key and IAP
  access to the server, and the server would have a second release path beside this one.

## Verification

- `console/web`: `bun run typecheck` and `bunx vitest run src/components/layout src/hooks`
  (17 pass) exit 0.
- `web`: `npm run lint` and `npm run build` exit 0.
- After the release: `https://canvas.iskraapi.com/` serves the studio's page over HTTPS, and
  both menus link to it.
- The studio's server runs Caddy 2.11. Behind the edge, Caddy 2.10.2 answered every
  `Accept-Encoding: br` or `gzip` request for a precompressed file with `206 Partial Content`
  and no Range header; 2.11.9 serving the same files with the same Caddyfile answers `200`.
