#!/usr/bin/env bash
# Bring a new upstream New API release into console/.
#
#   scripts/newapi-vendor-update.sh v1.0.0-rc.53
#
# 1. imports the unmodified release into the `vendor/new-api` branch (as console/…)
# 2. merges that branch into the current branch — our modifications are kept, conflicts
#    (if any) are resolved by hand like any merge
# Then: run tests (cd console/web && bun run test), scripts/console-build.sh, deploy.
set -euo pipefail
tag="${1:?usage: scripts/newapi-vendor-update.sh vX.Y.Z}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"

[[ -z "$(git status --porcelain)" ]] || { echo "工作区不干净，先提交或 stash。" >&2; exit 1; }
git rev-parse --verify -q vendor/new-api >/dev/null || { echo "缺少 vendor/new-api 分支" >&2; exit 1; }

echo "当前: $(cat console/UPSTREAM | head -1)"
echo "目标: QuantumNous/new-api $tag"
echo "发布说明（先读迁移与破坏性变更）: https://github.com/QuantumNous/new-api/releases/tag/$tag"

work="$(mktemp -d)"; wt="$(mktemp -d)"
trap 'git worktree remove --force "$wt" 2>/dev/null || true; rm -rf "$work" "$wt"' EXIT
curl -fsSL "https://codeload.github.com/QuantumNous/new-api/tar.gz/refs/tags/$tag" | tar -xz -C "$work"
src="$(echo "$work"/new-api-*)"

git worktree add -q "$wt" vendor/new-api
find "$wt/console" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
cp -R "$src"/. "$wt/console/"
printf 'QuantumNous/new-api %s\nhttps://github.com/QuantumNous/new-api/releases/tag/%s\n' "$tag" "$tag" > "$wt/console/UPSTREAM"
git -C "$wt" add -A
git -C "$wt" commit -q -m "Import upstream New API $tag (unmodified)"
git worktree remove --force "$wt"

git merge --no-ff vendor/new-api -m "Merge upstream New API $tag into console/" || {
  echo "合并有冲突：解决后 git commit。冲突通常只会出现在我们改过的文件（见 console/ISKRA-CHANGES.md）。" >&2
  exit 2
}
echo "完成。接下来：cd console/web && bun install && bun run test；然后 scripts/console-build.sh。"
