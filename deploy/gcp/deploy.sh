#!/usr/bin/env bash
# Ship the committed repo to the VM and (re)start the stack.
# Secrets are generated ON the VM into /opt/iskra/deploy/.env the first time and never leave it.
set -euo pipefail
cd "$(dirname "$0")"
source ./config.sh
ROOT="$(cd ../.. && pwd)"
g() { gcloud --project "$GCP_PROJECT" "$@"; }

if [[ -n "$(git -C "$ROOT" status --porcelain)" ]]; then
  echo "提示：有未提交的改动，部署的是最近一次提交（HEAD）。" >&2
fi
bundle="$(mktemp --suffix=.tar.gz)"; trap 'rm -f "$bundle"' EXIT
git -C "$ROOT" archive --format=tar.gz -o "$bundle" HEAD
echo "部署 $(git -C "$ROOT" rev-parse --short HEAD) → $VM_NAME"

g compute scp --zone "$GCP_ZONE" "$bundle" "$VM_NAME:/tmp/iskra.tar.gz"
g compute ssh "$VM_NAME" --zone "$GCP_ZONE" -- sudo bash -s -- "$SITE_DOMAIN" "$REMOTE_DIR" <<'REMOTE'
set -euo pipefail
DOMAIN="$1"; DIR="$2"
until command -v docker >/dev/null 2>&1; do echo "等待 Docker 安装完成…"; sleep 5; done
mkdir -p "$DIR"
tar -xzf /tmp/iskra.tar.gz -C "$DIR" && rm /tmp/iskra.tar.gz
cd "$DIR/deploy"
if [ ! -f .env ]; then
  r() { openssl rand -hex 24; }
  PG="$(r)"; RD="$(r)"
  cat > .env <<ENV
SITE_DOMAIN=$DOMAIN
RUB_PER_USD=82
COMPOSE_PROFILES=bundled-db
POSTGRES_PASSWORD=$PG
REDIS_PASSWORD=$RD
NEWAPI_SQL_DSN=postgresql://iskra:$PG@postgres:5432/newapi
NEWAPI_REDIS_URL=redis://:$RD@redis:6379
NEWAPI_SESSION_SECRET=$(r)
NEWAPI_CRYPTO_SECRET=$(r)
NEWAPI_NODE_NAME=fi-1
NEWAPI_URL=https://console.$DOMAIN
NEWAPI_ADMIN_TOKEN=
ENV
  chmod 600 .env
  echo "已在服务器生成 deploy/.env（随机密钥，仅保存在服务器上）"
fi
docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null
docker compose ps
REMOTE

cat <<MSG

已部署。DNS 生效且证书签发后可访问：
  https://$SITE_DOMAIN            官网
  https://console.$SITE_DOMAIN    New API 控制台（首次打开进入 /setup 创建管理员）
  https://api.$SITE_DOMAIN/v1     API
查看日志：gcloud compute ssh $VM_NAME --zone $GCP_ZONE -- sudo docker compose -f $REMOTE_DIR/deploy/compose.yaml logs -f --tail 100
MSG
