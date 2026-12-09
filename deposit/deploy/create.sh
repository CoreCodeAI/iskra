#!/usr/bin/env bash
# One-time GCP resources for iskra-deposit: its service account, fixed internal
# IP, firewall rules, machine and secrets. Safe to re-run: each step skips what
# exists. The seed and the gas key are generated afterwards ON the machine by
# deploy/keys.sh, so they never pass through this laptop.
set -euo pipefail
P=alphafox-506201 REGION=europe-north1 ZONE=europe-north1-a
VPC=alphafox-runtime SUBNET=iskra-fi IP=10.240.15.4 APP_IP=10.240.15.2
SA_NAME=iskra-deposit SA=iskra-deposit@$P.iam.gserviceaccount.com
g() { gcloud --project "$P" "$@"; }
exists() { "$@" >/dev/null 2>&1; }

exists g iam service-accounts describe "$SA" ||
  g iam service-accounts create "$SA_NAME" --display-name "Iskra deposit addresses (watch and sweep)"
for role in roles/logging.logWriter roles/monitoring.metricWriter; do
  # A new account takes a while to be visible to IAM.
  for try in 1 2 3 4 5 6; do
    g projects add-iam-policy-binding "$P" --member "serviceAccount:$SA" --role "$role" --condition None >/dev/null && break
    [[ $try == 6 ]] && exit 1; sleep 10
  done
done

exists g compute addresses describe iskra-deposit-internal --region "$REGION" ||
  g compute addresses create iskra-deposit-internal --region "$REGION" --subnet "$SUBNET" --addresses "$IP"
exists g compute firewall-rules describe iskra-deposit-iap-ssh ||
  g compute firewall-rules create iskra-deposit-iap-ssh --network "$VPC" --direction INGRESS \
    --source-ranges 35.235.240.0/20 --target-tags iskra-deposit --allow tcp:22
exists g compute firewall-rules describe iskra-deposit-from-app ||
  g compute firewall-rules create iskra-deposit-from-app --network "$VPC" --direction INGRESS \
    --source-ranges "$APP_IP/32" --target-tags iskra-deposit --allow tcp:8080,tcp:8081

for s in seed gas-key app-hmac; do
  exists g secrets describe "iskra-deposit-$s" ||
    g secrets create "iskra-deposit-$s" --replication-policy user-managed --locations "$REGION" --labels component=iskra-deposit
  g secrets add-iam-policy-binding "iskra-deposit-$s" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
done
# Alchemy is shared with corecode-deposit: read its key and auth token.
for s in corecode-deposit-alchemy-api-key corecode-deposit-alchemy-auth-token; do
  g secrets add-iam-policy-binding "$s" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
done
if [[ -z "$(g secrets versions list iskra-deposit-app-hmac --format='value(name)' --limit 1)" ]]; then
  openssl rand -hex 32 | tr -d '\n' | g secrets versions add iskra-deposit-app-hmac --data-file=- >/dev/null
fi

exists g compute instances describe iskra-deposit --zone "$ZONE" ||
  g compute instances create iskra-deposit --zone "$ZONE" --machine-type e2-small \
    --subnet "$SUBNET" --private-network-ip iskra-deposit-internal \
    --image-family cos-stable --image-project cos-cloud --boot-disk-size 20GB --boot-disk-type pd-balanced \
    --service-account "$SA" --scopes cloud-platform --tags iskra-deposit \
    --shielded-secure-boot --shielded-vtpm --shielded-integrity-monitoring --deletion-protection \
    --labels component=iskra-deposit,environment=prod \
    --metadata enable-oslogin=TRUE,google-logging-enabled=true,google-monitoring-enabled=true,block-project-ssh-keys=TRUE
exists g compute resource-policies describe iskra-deposit-daily --region "$REGION" ||
  g compute resource-policies create snapshot-schedule iskra-deposit-daily --region "$REGION" --daily-schedule \
    --start-time 19:00 --max-retention-days 14 --on-source-disk-delete keep-auto-snapshots --storage-location "$REGION"
g compute disks add-resource-policies iskra-deposit --zone "$ZONE" --resource-policies iskra-deposit-daily >/dev/null 2>&1 || true
echo "create: done. Next: deploy/keys.sh, then fill DEPOSIT_ADDRESS0 and DEPOSIT_GAS_ADDRESS in deploy/deposit.env"
