# Shared settings for the GCP scripts. Override any of them via environment variables.
GCP_PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
GCP_REGION="${GCP_REGION:-europe-north1}"        # Hamina, Finland — closest GCP region to Russia
GCP_ZONE="${GCP_ZONE:-europe-north1-a}"
VM_NAME="${VM_NAME:-iskra-1}"
VM_MACHINE="${VM_MACHINE:-e2-medium}"            # 2 vCPU / 4 GB (+4 GB swap for builds)
VM_DISK_GB="${VM_DISK_GB:-40}"
IP_NAME="${IP_NAME:-iskra-ip}"
NET_TAG="${NET_TAG:-iskra-web}"
SITE_DOMAIN="${SITE_DOMAIN:-iskraapi.com}"
REMOTE_DIR="/opt/iskra"

if [[ -z "$GCP_PROJECT" ]]; then
  echo "No GCP project: run 'gcloud config set project <id>' or export GCP_PROJECT." >&2
  exit 1
fi
