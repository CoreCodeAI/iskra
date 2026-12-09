#!/usr/bin/env bash
# Build the console image (our fork of New API, ./console) with Cloud Build and push it
# to Artifact Registry, tagged by the console/ tree it is built from. Every push to main
# already publishes it through CoreCodeAI/iskra-release; use this by hand only when CI
# cannot, for example to deploy a commit with deploy/gcp/deploy.sh before CI has run.
#
#   GCP_PROJECT=<project> [DEPLOY_REV=<commit>] scripts/console-build.sh
#
# The tag is `git rev-parse --short=12 <commit>:console`, so a commit that leaves console/
# unchanged reuses the image already published. Nothing is deployed.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/deploy/gcp/config.sh"
REGISTRY="${REGISTRY:-$GCP_REGION-docker.pkg.dev/$GCP_PROJECT/iskra}"

REV="$(git -C "$ROOT" rev-parse "${DEPLOY_REV:-HEAD}^{commit}")"
tag="$(git -C "$ROOT" rev-parse --short=12 "$REV:console")"
if gcloud --project "$GCP_PROJECT" artifacts docker images describe "$REGISTRY/console:$tag" >/dev/null 2>&1; then
  echo "镜像 $REGISTRY/console:$tag 已存在，无需构建。"
  exit 0
fi

src="$(mktemp -d)"; trap 'rm -rf "$src"' EXIT
git -C "$ROOT" archive "$REV" console | tar -x -C "$src"
gcloud --project "$GCP_PROJECT" builds submit "$src/console" --region "$GCP_REGION" \
  --tag "$REGISTRY/console:$tag" --machine-type=e2-highcpu-8 --timeout=3600s

digest="$(gcloud --project "$GCP_PROJECT" artifacts docker images describe "$REGISTRY/console:$tag" \
  --format='value(image_summary.digest)')"
echo "镜像: $REGISTRY/console:$tag@$digest"
