# Piped to `sudo bash -s -- <site-domain> <install-dir> <registry> <console-image> <commit>`
# on the VM after /tmp/iskra.tar.gz was copied there: unpacks the release as root and
# runs its deploy/gcp/remote.sh. Used by deploy/gcp/deploy.sh and CoreCodeAI/iskra-release.
set -euo pipefail
src="$(mktemp -d)"
trap 'rm -rf "$src"' EXIT
tar -xzf /tmp/iskra.tar.gz -C "$src"
rm -f /tmp/iskra.tar.gz
bash "$src/deploy/gcp/remote.sh" "$src" "$@"
