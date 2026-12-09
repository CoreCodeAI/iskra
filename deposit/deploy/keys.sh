#!/usr/bin/env bash
# Generates the deposit seed (24 words) and the gas wallet's key ON iskra-deposit
# and writes them straight into Secret Manager; only the two addresses are
# printed. Refuses to run if either secret already has a version: every issued
# address derives from the seed, so it is never replaced.
#
#   deploy/keys.sh     (from a laptop with owner rights; grants and revokes the write)
set -euo pipefail
P=alphafox-506201 ZONE=europe-north1-a VM=iskra-deposit
SA=iskra-deposit@$P.iam.gserviceaccount.com
grant() {
  for s in seed gas-key; do
    gcloud --project "$P" secrets "$1" "iskra-deposit-$s" --member "serviceAccount:$SA" \
      --role roles/secretmanager.secretVersionAdder >/dev/null
  done
}
grant add-iam-policy-binding
trap 'grant remove-iam-policy-binding' EXIT
sleep 30 # IAM propagation
gcloud --project "$P" compute ssh "$VM" --zone "$ZONE" --tunnel-through-iap --command 'sudo bash -s' <<'REMOTE'
set -euo pipefail
P=alphafox-506201
umask 077
work=$(mktemp -d -p /dev/shm)
trap 'rm -rf "$work"' EXIT
tok=$(curl -sf -H 'Metadata-Flavor: Google' \
  http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token |
  sed -E 's/.*"access_token":"([^"]+)".*/\1/')
sm="https://secretmanager.googleapis.com/v1/projects/$P/secrets"
for s in iskra-deposit-seed iskra-deposit-gas-key; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $tok" "$sm/$s/versions/latest:access")
  if [[ "$code" != 404 ]]; then
    echo "keys: $s answered $code instead of 404 (no version yet); nothing written" >&2; exit 1
  fi
done
image=ghcr.io/foundry-rs/foundry:stable
docker pull -q "$image" >/dev/null
docker run --rm --network none --user 0 -v "$work:/out" --entrypoint sh "$image" \
  -c 'cast wallet new-mnemonic --words 24 > /out/m && cast wallet new > /out/g'
phrase=$(awk 'f{print; exit} /^Phrase:/{f=1}' "$work/m")
addr0=$(grep -m1 -oE '^Address: +0x[0-9a-fA-F]{40}' "$work/m" | awk '{print $2}')
gas_addr=$(grep -m1 -oE '^Address: +0x[0-9a-fA-F]{40}' "$work/g" | awk '{print $2}')
gas_key=$(grep -m1 -oE '^Private key: +0x[0-9a-fA-F]{64}' "$work/g" | awk '{print $3}')
if [[ "$(wc -w <<<"$phrase")" -ne 24 || -z "$addr0" || -z "$gas_addr" || -z "$gas_key" ]]; then
  echo "keys: cast's output was not understood; nothing written" >&2; exit 1
fi
put() {
  curl -sf -o /dev/null -X POST -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' \
    "$sm/$1:addVersion" --data-binary @- <<<"{\"payload\":{\"data\":\"$(printf '%s' "$2" | base64 -w0)\"}}"
}
put iskra-deposit-seed "$phrase"
put iskra-deposit-gas-key "$gas_key"
unset phrase gas_key
echo "DEPOSIT_ADDRESS0=$addr0"
echo "DEPOSIT_GAS_ADDRESS=$gas_addr"
REMOTE
