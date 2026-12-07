#!/usr/bin/env bash
# Upgrade the pinned New API image (deploy/compose.yaml) to a newer upstream release.
#
#   scripts/newapi-upgrade.sh              # list newer releases, check the latest one
#   scripts/newapi-upgrade.sh v1.0.0-rc.53 # check and pin a specific release
#   scripts/newapi-upgrade.sh --check v1.0.0-rc.53   # check only, don't change anything
#
# Steps: show release notes → verify deploy/new-api/contract.tsv against the target's source
# → resolve the multi-arch image digest → rewrite the `# newapi-pin` line. Nothing is deployed.
set -euo pipefail

REPO=QuantumNous/new-api
IMAGE=calciumion/new-api
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="$ROOT/deploy/compose.yaml"
CONTRACT="$ROOT/deploy/new-api/contract.tsv"

check_only=0
if [[ "${1:-}" == "--check" ]]; then check_only=1; shift; fi
target="${1:-}"

need() { command -v "$1" >/dev/null || { echo "需要 $1" >&2; exit 1; }; }
need curl; need python3

current="$(grep -E '# newapi-pin' "$COMPOSE" | sed -E 's/.*new-api:([^@]+)@.*/\1/')"
echo "当前版本: $current"

releases="$(mktemp)"; trap 'rm -f "$releases"' EXIT
curl -fsSL "https://api.github.com/repos/$REPO/releases?per_page=30" -o "$releases"
if [[ -z "$target" ]]; then
  target="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[0]["tag_name"])' "$releases")"
fi
echo "目标版本: $target"
if [[ "$target" == "$current" ]]; then echo "已是该版本。"; exit 0; fi

echo; echo "== $current 之后的发布（请阅读变更说明，尤其是数据库迁移和破坏性变更）"
python3 - "$current" "$releases" <<'PY'
import json, sys
cur, path = sys.argv[1], sys.argv[2]
for r in json.load(open(path)):
    if r["tag_name"] == cur:
        break
    print(f'- {r["tag_name"]}  {r["published_at"][:10]}  {r["html_url"]}')
PY

echo; echo "== 校验依赖约定 (deploy/new-api/contract.tsv)"
fail=0
src="$(mktemp -d)"; trap 'rm -rf "$releases" "$src"' EXIT
while IFS=$'\t' read -r file pattern; do
  [[ -z "$file" || "$file" == \#* ]] && continue
  local_copy="$src/$(printf '%s' "$file" | tr '/()$' '____')"
  if [[ ! -f "$local_copy" ]]; then
    curl -fsSL "https://raw.githubusercontent.com/$REPO/$target/$file" -o "$local_copy" 2>/dev/null || : > "$local_copy"
  fi
  if ! grep -qF -- "$pattern" "$local_copy"; then
    echo "  ✗ $file  →  $pattern"; fail=1
  fi
done < "$CONTRACT"
if [[ $fail -ne 0 ]]; then
  echo "约定不满足：上游改动了我们依赖的接口。先调整 web/ 或 options.json，再升级。" >&2
  exit 2
fi
echo "  ✓ 全部满足"

digest="$(curl -fsSL "https://hub.docker.com/v2/repositories/$IMAGE/tags/$target" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["digest"])')"
echo; echo "镜像: $IMAGE:$target@$digest"

if [[ $check_only -eq 1 ]]; then echo "(--check：未修改文件)"; exit 0; fi

python3 - "$COMPOSE" "$IMAGE:$target@$digest" <<'PY'
import re, sys
path, ref = sys.argv[1], sys.argv[2]
s = open(path).read()
s, n = re.subn(r"image: \S+ # newapi-pin", f"image: {ref} # newapi-pin", s)
assert n == 1, "pin line not found"
open(path, "w").write(s)
PY
echo "已更新 deploy/compose.yaml。"
cat <<MSG

接下来（在服务器上）：
  1. 备份数据库（pg_dump），新版本可能包含数据迁移
  2. cd deploy && docker compose pull new-api && docker compose up -d new-api
  3. curl -s https://console.\$SITE_DOMAIN/api/status | grep '"version"'   # 确认版本
  4. node scripts/newapi-apply-options.mjs                                 # 重新套用品牌配置
  5. 抽查：注册/登录、创建密钥、一次对话调用、一次视频任务、官网价格表
然后提交：git commit -am "chore(new-api): upgrade to $target"
MSG
