#!/usr/bin/env bash
# Builds the service from this checkout and runs it on iskra-deposit.
# Only someone who may log in to that machine can run this, which is the
# project owner alone (README.md, "The machine").
#
#   deploy/deploy.sh            build, copy, restart
#   deploy/deploy.sh --env      also replace the machine's env with deploy/deposit.env
set -euo pipefail
cd "$(dirname "$0")/.."
VM=iskra-deposit ZONE=europe-north1-a
if [[ -n "$(git status --porcelain -- .)" ]]; then
  echo "deploy: deposit/ has uncommitted changes" >&2; exit 1
fi
git fetch -q origin
if [[ -z "$(git branch -r --contains HEAD)" ]]; then
  echo "deploy: HEAD is not pushed; only code on GitHub is deployed" >&2; exit 1
fi
version=$(git rev-parse --short=12 HEAD)
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "-s -w -X main.Version=$version" -o "$out/deposit" ./cmd/deposit
cp deploy/Dockerfile deploy/deposit.env "$out/"
tar -C "$out" -czf "$out/release.tgz" deposit Dockerfile deposit.env
echo "deploy: $version, $(du -h "$out/release.tgz" | cut -f1) to copy"
gcloud compute instances add-metadata "$VM" --zone "$ZONE" --metadata-from-file startup-script=deploy/firewall.sh >/dev/null
gcloud compute ssh "$VM" --zone "$ZONE" --tunnel-through-iap --command 'sudo bash -s' < deploy/firewall.sh
gcloud compute scp --zone "$ZONE" --tunnel-through-iap "$out/release.tgz" "$VM:/tmp/deposit-release.tgz"
replace_env=""
[[ "${1:-}" == "--env" ]] && replace_env=1
gcloud compute ssh "$VM" --zone "$ZONE" --tunnel-through-iap --command "sudo VERSION=$version REPLACE_ENV=$replace_env bash -s" <<'REMOTE'
set -euo pipefail
base=/var/lib/iskra-deposit
work=$(mktemp -d)
tar -C "$work" -xzf /tmp/deposit-release.tgz && rm -f /tmp/deposit-release.tgz
mkdir -p "$base/data"
chown 65532:65532 "$base/data" && chmod 700 "$base/data"
if [[ ! -f "$base/env" || "$REPLACE_ENV" == "1" ]]; then
  install -m 600 "$work/deposit.env" "$base/env"
fi
docker build -q -t "iskra-deposit:$VERSION" "$work" >/dev/null
rm -rf "$work"
previous=$(docker inspect --format '{{.Config.Image}}' iskra-deposit 2>/dev/null || true)
start() {
  docker run -d --name iskra-deposit --restart unless-stopped --network host \
    --read-only --tmpfs /tmp:size=64m --cap-drop ALL --security-opt no-new-privileges --ulimit core=0 \
    --log-opt max-size=50m --log-opt max-file=5 \
    --env-file "$base/env" -v "$base/data:/data" "$1" >/dev/null
}
# SIGTERM first: the service finishes its writes and closes the database.
docker stop -t 30 iskra-deposit >/dev/null 2>&1 || true
docker rm iskra-deposit >/dev/null 2>&1 || true
start "iskra-deposit:$VERSION"
# Healthy means it logged "serving" and is still running a while later. Not
# grep -q: it exits at the first match, and under pipefail the SIGPIPE that
# docker logs then gets would fail the check.
for _ in $(seq 1 60); do
  sleep 5
  if docker logs iskra-deposit 2>&1 | grep '"msg":"serving"' >/dev/null; then break; fi
  [[ "$(docker inspect --format '{{.State.Restarting}}' iskra-deposit)" == "true" ]] && break
done
sleep 10
if docker logs iskra-deposit 2>&1 | grep '"msg":"serving"' >/dev/null && \
   [[ "$(docker inspect --format '{{.State.Running}} {{.RestartCount}}' iskra-deposit)" == "true 0" ]]; then
  echo "deploy: iskra-deposit:$VERSION is serving"
  docker logs --tail 15 iskra-deposit 2>&1
  exit 0
fi
echo "deploy: iskra-deposit:$VERSION did not come up:" >&2
docker logs --tail 30 iskra-deposit >&2 2>&1
docker rm -f iskra-deposit >/dev/null
if [[ -n "$previous" ]]; then
  start "$previous" && echo "deploy: rolled back to $previous" >&2
fi
exit 1
REMOTE
