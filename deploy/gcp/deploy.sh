#!/usr/bin/env bash
# Ship the committed repo to the VM and (re)start the stack.
# Secrets are generated ON the VM into /opt/iskra/deploy/.env the first time and never leave it.
set -euo pipefail
cd "$(dirname "$0")"
source ./config.sh
ROOT="$(cd ../.. && pwd)"
g() { gcloud --project "$GCP_PROJECT" "$@"; }

# DEPLOY_REV picks what to ship (default HEAD). To ship uncommitted tracked changes:
#   DEPLOY_REV=$(git stash create) deploy/gcp/deploy.sh
REV="${DEPLOY_REV:-HEAD}"
if [[ "$REV" == HEAD && -n "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ]]; then
  echo "提示：有未提交的改动，部署的是最近一次提交（HEAD）。" >&2
fi
bundle="$(mktemp -t iskra-deploy.XXXXXX)"; trap 'rm -f "$bundle"' EXIT
git -C "$ROOT" archive --format=tar.gz -o "$bundle" "$REV"
echo "部署 $(git -C "$ROOT" rev-parse --short "$REV") → $VM_NAME"

g compute scp --tunnel-through-iap --zone "$GCP_ZONE" "$bundle" "$VM_NAME:/tmp/iskra.tar.gz"
g compute ssh "$VM_NAME" --tunnel-through-iap --zone "$GCP_ZONE" -- sudo bash -s -- "$SITE_DOMAIN" "$REMOTE_DIR" "$REGISTRY" <<'REMOTE'
set -euo pipefail
DOMAIN="$1"; DIR="$2"; REGISTRY="$3"
until docker info >/dev/null 2>&1; do echo "等待 Docker 安装完成…"; sleep 5; done
mkdir -p "$DIR"
caddy_before="$(sha256sum "$DIR/deploy/Caddyfile" 2>/dev/null || true)"
tar -xzf /tmp/iskra.tar.gz -C "$DIR" && rm /tmp/iskra.tar.gz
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
# Registry for the console image + .env entries added after the first release
gcloud auth configure-docker "${REGISTRY%%/*}" --quiet >/dev/null 2>&1
grep -q '^REGISTRY=' .env || echo "REGISTRY=$REGISTRY" >> .env
sed -i "s|^NEWAPI_URL=.*|NEWAPI_URL=https://$DOMAIN|" .env
docker compose up -d --build --remove-orphans
# The Caddyfile is a single-file bind mount: a changed file needs a container restart to be seen.
if [ -n "$caddy_before" ] && [ "$caddy_before" != "$(sha256sum "$DIR/deploy/Caddyfile")" ]; then
  echo "Caddyfile 有变化，重启 caddy"
  docker compose restart caddy
fi
docker image prune -f >/dev/null
docker compose ps
REMOTE

cat <<MSG

已部署。DNS 生效且证书签发后可访问：
  https://$SITE_DOMAIN            官网（营销页）
  https://$SITE_DOMAIN/sign-in    登录 / 控制台（首次打开进入 /setup 创建管理员）
  https://$SITE_DOMAIN/v1         API（api.$SITE_DOMAIN/v1 同样可用）
查看日志：gcloud compute ssh $VM_NAME --tunnel-through-iap --zone $GCP_ZONE -- sudo docker compose -f $REMOTE_DIR/deploy/compose.yaml logs -f --tail 100
MSG
