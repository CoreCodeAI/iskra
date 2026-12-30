#!/usr/bin/env bash
# Runs ON the VM, as root, from an unpacked release: installs it into $DIR and
# (re)starts the stack. deploy/gcp/deploy.sh (by hand) and CoreCodeAI/iskra-release
# (on every main push) both ship `git archive` of one commit and call this.
#
#   remote.sh <unpacked-release-dir> <site-domain> <install-dir> <registry> <console-image> <commit>
#
# <console-image> is the New API image with its digest. It is written to deploy/.env as
# CONSOLE_IMAGE, which deploy/compose.yaml runs. When the release carries
# deploy/new-api/image, that pinned corecode-app server image is run instead of the one
# passed, so CoreCodeAI/iskra-release, which still builds console/, needs no change.
# <commit> is recorded in $DIR/DEPLOYED once the stack is healthy, so a release can tell
# what is live. Secrets are generated here into $DIR/deploy/.env the first time and never
# leave it.
set -euo pipefail
SRC="$1"; DOMAIN="$2"; DIR="$3"; REGISTRY="$4"; CONSOLE_IMAGE="$5"; COMMIT="$6"

# Checked before anything is installed, so a bad pin leaves the running stack alone.
PIN_FILE="$SRC/deploy/new-api/image"
if [ -f "$PIN_FILE" ]; then
  CONSOLE_IMAGE="$(tr -d '[:space:]' < "$PIN_FILE")"
  case "$CONSOLE_IMAGE" in
    *@sha256:0000000000000000000000000000000000000000000000000000000000000000)
      echo "remote: deploy/new-api/image still holds the placeholder digest; nothing was installed" >&2; exit 2 ;;
    "$REGISTRY"/new-api:srv-*@sha256:*) echo "remote: running the pinned corecode-app server $CONSOLE_IMAGE" ;;
    *) echo "remote: deploy/new-api/image must be $REGISTRY/new-api:srv-<tag>@sha256:<digest>, got $CONSOLE_IMAGE" >&2; exit 2 ;;
  esac
else
  case "$CONSOLE_IMAGE" in
    "$REGISTRY"/console:*@sha256:*) ;;
    *) echo "remote: console image must be $REGISTRY/console:<tag>@sha256:<digest>, got $CONSOLE_IMAGE" >&2; exit 2 ;;
  esac
fi

until docker info >/dev/null 2>&1; do echo "等待 Docker 安装完成…"; sleep 5; done
mkdir -p "$DIR"
caddy_before="$(sha256sum "$DIR/deploy/Caddyfile" 2>/dev/null || true)"

# The install mirrors the release; it does not merge into it. Copying over the
# old tree only adds and overwrites, so a file the release deleted stayed behind
# and was still built: on 2026-12-19 a removed web/src/components/Pricing.tsx
# compiled against the i18n that no longer declares it and failed the build.
# $DIR holds nothing of the host's but deploy/.env, written here on the first
# release, and DEPLOYED. Everything else is the commit. Databases are in named
# Docker volumes, not here. The path stays the same, so the Caddyfile bind mount
# keeps pointing at a real file.
keep_env=""
if [ -f "$DIR/deploy/.env" ]; then
  keep_env="$(mktemp)"
  cat "$DIR/deploy/.env" > "$keep_env"
fi
# Nothing is removed until the replacement is known to be a release, so a
# truncated archive leaves the running install alone.
for required in deploy/compose.yaml deploy/Caddyfile web/package.json; do
  [ -e "$SRC/$required" ] || { echo "remote: the release has no $required; nothing was installed" >&2; exit 2; }
done
find "$DIR" -mindepth 1 -maxdepth 1 ! -name DEPLOYED -exec rm -rf {} +
cp -a "$SRC/." "$DIR/"
if [ -n "$keep_env" ]; then
  cat "$keep_env" > "$DIR/deploy/.env"
  chmod 600 "$DIR/deploy/.env"
  rm -f "$keep_env"
fi
cd "$DIR/deploy"
if [ ! -f .env ]; then
  r() { openssl rand -hex 24; }
  PG="$(r)"; RD="$(r)"
  cat > .env <<ENV
SITE_DOMAIN=$DOMAIN
RUB_PER_USD=82
COMPOSE_PROFILES=bundled-pg,bundled-redis
POSTGRES_PASSWORD=$PG
REDIS_PASSWORD=$RD
NEWAPI_SQL_DSN=postgresql://iskra:$PG@postgres:5432/newapi
NEWAPI_REDIS_URL=redis://:$RD@redis:6379
NEWAPI_SESSION_SECRET=$(r)
NEWAPI_CRYPTO_SECRET=$(r)
NEWAPI_NODE_NAME=fi-1
NEWAPI_URL=https://$DOMAIN
NEWAPI_ADMIN_TOKEN=
ENV
  chmod 600 .env
  echo "已在服务器生成 deploy/.env（随机密钥，仅保存在服务器上）"
fi
# Registry for the console image + .env entries added after the first release.
gcloud auth configure-docker "${REGISTRY%%/*}" --quiet >/dev/null 2>&1
grep '^REGISTRY=' .env >/dev/null || echo "REGISTRY=$REGISTRY" >> .env
sed -i "s|^NEWAPI_URL=.*|NEWAPI_URL=https://$DOMAIN|" .env
sed -i '/^CONSOLE_IMAGE=/d' .env
echo "CONSOLE_IMAGE=$CONSOLE_IMAGE" >> .env

docker compose pull new-api
docker compose up -d --build --remove-orphans
# The Caddyfile is a single-file bind mount: a changed file needs a container restart to be seen.
if [ -n "$caddy_before" ] && [ "$caddy_before" != "$(sha256sum "$DIR/deploy/Caddyfile")" ]; then
  echo "Caddyfile 有变化，重启 caddy"
  docker compose restart caddy
fi

# Healthy means the new console container passes its own health check and the
# site answers through Caddy. The health check runs every 30 s.
container="$(docker compose ps -q new-api)"
running="$(docker inspect --format '{{.Config.Image}}' "$container")"
if [ "$running" != "$CONSOLE_IMAGE" ]; then
  echo "remote: new-api runs $running, expected $CONSOLE_IMAGE" >&2
  exit 1
fi
for _ in $(seq 1 40); do
  health="$(docker inspect --format '{{.State.Health.Status}}' "$container")"
  [ "$health" = healthy ] && break
  sleep 5
done
if [ "$health" != healthy ]; then
  echo "remote: new-api is $health after 200 s" >&2
  docker compose logs --tail 50 new-api >&2
  exit 1
fi
# Not `grep -q`: under pipefail an early exit fails the pipeline on SIGPIPE.
if ! curl -fsS --max-time 10 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/status" | grep '"success":true' >/dev/null; then
  echo "remote: https://$DOMAIN/api/status does not answer success through Caddy" >&2
  exit 1
fi
# A release that leaves the console alone gets here within a second of the site's start, so a
# 502 is retried: on 2026-12-30 it failed a release whose site was up moments later.
if ! curl -fsS --max-time 20 --retry 10 --retry-delay 2 --retry-connrefused -o /dev/null --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/"; then
  echo "remote: https://$DOMAIN/ (the site) does not answer through Caddy" >&2
  exit 1
fi

echo "$COMMIT" > "$DIR/DEPLOYED"
# Yandex hears about the pages that changed. The state file is outside $DIR, which every
# release replaces. The script reports its own failures; none of them fails the release.
python3 "$DIR/scripts/indexnow.py" "https://$DOMAIN" /var/lib/iskra/indexnow.json || true
docker image prune -f >/dev/null
docker compose ps
echo "remote: $COMMIT is live, console $CONSOLE_IMAGE"
