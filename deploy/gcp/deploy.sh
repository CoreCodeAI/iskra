#!/usr/bin/env bash
# Ship one commit to the VM by hand and (re)start the stack. Every push to main
# already does this through CoreCodeAI/iskra-release; use this to redeploy or to
# roll back, from a machine whose gcloud account may SSH to the VM.
#
#   deploy/gcp/deploy.sh            # deploy HEAD (it must be committed)
#   DEPLOY_REV=<commit> deploy/gcp/deploy.sh
#
# The New API image is the corecode-app server pinned in that commit's
# deploy/new-api/image when the file exists; otherwise the console image for its
# console/ tree, which CI publishes or scripts/console-build.sh builds.
set -euo pipefail
cd "$(dirname "$0")"
source ./config.sh
ROOT="$(cd ../.. && pwd)"
g() { gcloud --project "$GCP_PROJECT" "$@"; }

REV="$(git -C "$ROOT" rev-parse "${DEPLOY_REV:-HEAD}^{commit}")"
if [[ -z "${DEPLOY_REV:-}" && -n "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ]]; then
  echo "提示：有未提交的改动，部署的是最近一次提交（HEAD）。" >&2
fi
if pin="$(git -C "$ROOT" show "$REV:deploy/new-api/image" 2>/dev/null)"; then
  image="$(printf '%s' "$pin" | tr -d '[:space:]')"
  tag="${image##*/new-api:}"; tag="${tag%%@*}"
  # remote.sh refuses the placeholder too; failing here saves the upload.
  case "$image" in
    *@sha256:0000000000000000000000000000000000000000000000000000000000000000)
      echo "deploy/new-api/image 里还是占位 digest：先把 mirror-app-to-iskra 打印的引用写进去。" >&2; exit 1 ;;
  esac
  if ! g artifacts docker images describe "${image%%:srv-*}@${image#*@}" >/dev/null 2>&1; then
    echo "镜像 $image 不存在：先运行 corecode-infra 的 mirror-app-to-iskra。" >&2
    exit 1
  fi
else
  tag="$(git -C "$ROOT" rev-parse --short=12 "$REV:console")"
  digest="$(g artifacts docker images describe "$REGISTRY/console:$tag" --format='value(image_summary.digest)' 2>/dev/null || true)"
  if [[ -z "$digest" ]]; then
    echo "镜像 $REGISTRY/console:$tag 不存在：先等 CI 发布，或运行 DEPLOY_REV=$REV scripts/console-build.sh。" >&2
    exit 1
  fi
  image="$REGISTRY/console:$tag@$digest"
fi

bundle="$(mktemp -t iskra-deploy.XXXXXX)"; trap 'rm -f "$bundle"' EXIT
git -C "$ROOT" archive --format=tar.gz -o "$bundle" "$REV"
echo "部署 $(git -C "$ROOT" rev-parse --short "$REV") → $VM_NAME（console $tag）"

g compute scp --tunnel-through-iap --zone "$GCP_ZONE" "$bundle" "$VM_NAME:/tmp/iskra.tar.gz"
g compute ssh "$VM_NAME" --tunnel-through-iap --zone "$GCP_ZONE" -- \
  sudo bash -s -- "$SITE_DOMAIN" "$REMOTE_DIR" "$REGISTRY" "$image" "$REV" < "$ROOT/deploy/gcp/bootstrap.sh"

cat <<MSG

已部署。
  https://$SITE_DOMAIN            官网（营销页）
  https://$SITE_DOMAIN/sign-in    登录 / 控制台
  https://$SITE_DOMAIN/v1         API（api.$SITE_DOMAIN/v1 同样可用）
查看日志：gcloud compute ssh $VM_NAME --tunnel-through-iap --zone $GCP_ZONE -- sudo docker compose -f $REMOTE_DIR/deploy/compose.yaml logs -f --tail 100
MSG
