#!/usr/bin/env bash
# Build the console image (our fork of New API, ./console) with Cloud Build, push it to
# Artifact Registry and rewrite the `# console-pin` line in deploy/compose.yaml.
#
#   GCP_PROJECT=<project> scripts/console-build.sh
#
# Nothing is deployed; commit the pin change, then run deploy/gcp/deploy.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/deploy/gcp/config.sh"
REGISTRY="${REGISTRY:-$GCP_REGION-docker.pkg.dev/$GCP_PROJECT/iskra}"
COMPOSE="$ROOT/deploy/compose.yaml"

if [[ -n "$(git -C "$ROOT" status --porcelain -- console)" ]]; then
  echo "console/ 有未提交的改动：先提交，镜像标签才能对应到源码版本。" >&2
  exit 1
fi
rev="$(git -C "$ROOT" rev-parse --short HEAD)"

gcloud --project "$GCP_PROJECT" builds submit "$ROOT/console" --region "$GCP_REGION" \
  --tag "$REGISTRY/console:$rev" --machine-type=e2-highcpu-8 --timeout=3600s

digest="$(gcloud --project "$GCP_PROJECT" artifacts docker images describe "$REGISTRY/console:$rev" \
  --format='value(image_summary.digest)')"
echo "镜像: $REGISTRY/console:$rev@$digest"

python3 - "$COMPOSE" "$rev" "$digest" <<'PY'
import re, sys
path, rev, digest = sys.argv[1:]
s = open(path).read()
s, n = re.subn(r"/console:\S+ # console-pin", f"/console:{rev}@{digest} # console-pin", s)
assert n == 1, "console-pin line not found"
open(path, "w").write(s)
PY
echo "已更新 deploy/compose.yaml 的 console-pin。提交后运行 deploy/gcp/deploy.sh。"
