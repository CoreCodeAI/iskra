#!/usr/bin/env bash
# One-time: Cloud SQL for PostgreSQL (private IP only, same zone as the VM) for New API,
# then point the VM's deploy/.env at it. Idempotent; run deploy.sh afterwards.
#
# The DB password is generated here, held only in a shell variable, and written straight
# into /opt/iskra/deploy/.env on the VM over SSH. It is never printed or stored locally.
set -euo pipefail
cd "$(dirname "$0")"
source ./config.sh
g() { gcloud --project "$GCP_PROJECT" "$@"; }

g services enable sqladmin.googleapis.com servicenetworking.googleapis.com

# Private services access: reserve a range and peer it with the VPC (no-op if already there).
g compute addresses describe "$PSA_RANGE" --global >/dev/null 2>&1 \
  || g compute addresses create "$PSA_RANGE" --global --purpose=VPC_PEERING --prefix-length=24 --network="$VPC_NETWORK"
g services vpc-peerings list --network="$VPC_NETWORK" --service=servicenetworking.googleapis.com --format='value(network)' 2>/dev/null | grep -q . \
  || g services vpc-peerings connect --service=servicenetworking.googleapis.com --ranges="$PSA_RANGE" --network="$VPC_NETWORK"

if ! g sql instances describe "$SQL_INSTANCE" >/dev/null 2>&1; then
  # Enterprise edition, zonal, private IP through the VPC's private-services-access range.
  # Daily backups (14 kept) + 7 days point-in-time recovery; TLS required.
  g beta sql instances create "$SQL_INSTANCE" \
    --database-version=POSTGRES_17 --edition=ENTERPRISE --tier="$SQL_TIER" \
    --zone="$GCP_ZONE" --availability-type=ZONAL \
    --network="projects/$GCP_PROJECT/global/networks/$VPC_NETWORK" --no-assign-ip \
    --allocated-ip-range-name="$PSA_RANGE" \
    --storage-type=SSD --storage-size=10GB --storage-auto-increase \
    --backup-start-time=01:00 --enable-point-in-time-recovery \
    --retained-backups-count=14 --retained-transaction-log-days=7 \
    --maintenance-window-day=SUN --maintenance-window-hour=2 \
    --ssl-mode=ENCRYPTED_ONLY --deletion-protection \
    --insights-config-query-insights-enabled \
    --labels=app=iskra,env=prod
fi
SQL_IP="$(g sql instances describe "$SQL_INSTANCE" --format='value(ipAddresses[0].ipAddress)')"

g sql databases describe "$SQL_DB" --instance "$SQL_INSTANCE" >/dev/null 2>&1 \
  || g sql databases create "$SQL_DB" --instance "$SQL_INSTANCE"

if g sql users list --instance "$SQL_INSTANCE" --format='value(name)' | grep -qx "$SQL_USER"; then
  echo "用户 $SQL_USER 已存在，不改密码；VM 上的 .env 保持不变。"
  echo "如需重置：gcloud sql users set-password $SQL_USER --instance $SQL_INSTANCE --prompt-for-password，再手动更新 VM 上的 NEWAPI_SQL_DSN。"
  exit 0
fi

PW="$(openssl rand -hex 24)"
g sql users create "$SQL_USER" --instance "$SQL_INSTANCE" --password="$PW" >/dev/null
DSN="postgresql://$SQL_USER:$PW@$SQL_IP:5432/$SQL_DB?sslmode=require"

# Write the DSN on the VM and drop the bundled Postgres (Redis stays bundled).
printf '%s\n' "$DSN" | g compute ssh "$VM_NAME" --tunnel-through-iap --zone "$GCP_ZONE" -- \
  sudo bash -c "'
set -euo pipefail
read -r DSN
f=$REMOTE_DIR/deploy/.env
test -f \$f
cp -p \$f \$f.bak.\$(date +%s)
sed -i \"/^NEWAPI_SQL_DSN=/d; /^POSTGRES_PASSWORD=/d; s/^COMPOSE_PROFILES=.*/COMPOSE_PROFILES=bundled-redis/\" \$f
printf \"NEWAPI_SQL_DSN=%s\n\" \"\$DSN\" >> \$f
chmod 600 \$f
echo .env 已更新
'"

cat <<MSG

Cloud SQL: $SQL_INSTANCE  私网 IP ${SQL_IP}  数据库 $SQL_DB  用户 $SQL_USER
VM 上的 .env 已改为连接 Cloud SQL，并关闭内置 Postgres。
接下来运行 deploy/gcp/deploy.sh 让 New API 重启并连接新数据库。
MSG
