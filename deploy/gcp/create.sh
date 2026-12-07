#!/usr/bin/env bash
# One-time: static IP + firewall + VM (Debian 12 + Docker) in europe-north1.
set -euo pipefail
cd "$(dirname "$0")"
source ./config.sh
g() { gcloud --project "$GCP_PROJECT" "$@"; }

g services enable compute.googleapis.com

g compute addresses describe "$IP_NAME" --region "$GCP_REGION" >/dev/null 2>&1 \
  || g compute addresses create "$IP_NAME" --region "$GCP_REGION"
IP="$(g compute addresses describe "$IP_NAME" --region "$GCP_REGION" --format='value(address)')"

g compute networks subnets describe "$VPC_SUBNET" --region "$GCP_REGION" >/dev/null 2>&1 \
  || g compute networks subnets create "$VPC_SUBNET" --network "$VPC_NETWORK" \
       --region "$GCP_REGION" --range "$VPC_SUBNET_RANGE"

g compute firewall-rules describe "$NET_TAG-https" >/dev/null 2>&1 \
  || g compute firewall-rules create "$NET_TAG-https" --network "$VPC_NETWORK" --direction INGRESS \
       --allow tcp:80,tcp:443,udp:443 --target-tags "$NET_TAG" --source-ranges 0.0.0.0/0
# SSH only through IAP (gcloud compute ssh --tunnel-through-iap)
g compute firewall-rules describe "$NET_TAG-iap-ssh" >/dev/null 2>&1 \
  || g compute firewall-rules create "$NET_TAG-iap-ssh" --network "$VPC_NETWORK" --direction INGRESS \
       --allow tcp:22 --target-tags "$NET_TAG" --source-ranges 35.235.240.0/20

if ! g compute instances describe "$VM_NAME" --zone "$GCP_ZONE" >/dev/null 2>&1; then
  g compute instances create "$VM_NAME" --zone "$GCP_ZONE" \
    --machine-type "$VM_MACHINE" \
    --image-family debian-12 --image-project debian-cloud \
    --boot-disk-size "${VM_DISK_GB}GB" --boot-disk-type pd-balanced \
    --subnet "$VPC_SUBNET" --address "$IP" --tags "$NET_TAG" \
    --shielded-secure-boot --shielded-vtpm --shielded-integrity-monitoring \
    --metadata-from-file startup-script=startup.sh
fi

cat <<MSG

VM: $VM_NAME ($GCP_ZONE)   公网 IP: ${IP}

在域名服务商处为 $SITE_DOMAIN 添加 DNS A 记录（都指向 $IP）：
  @        → $IP
  www      → $IP
  console  → $IP
  api      → $IP

DNS 生效后运行 deploy/gcp/deploy.sh，HTTPS 证书会自动签发。
MSG
