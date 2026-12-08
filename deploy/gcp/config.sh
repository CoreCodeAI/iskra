# Shared settings for the GCP scripts. Override any of them via environment variables,
# or put them in deploy/gcp/config.local.sh (git-ignored) — that is where project-specific
# names such as the VPC and the private-services range belong.
[[ -f "$(dirname "${BASH_SOURCE[0]}")/config.local.sh" ]] && source "$(dirname "${BASH_SOURCE[0]}")/config.local.sh"
GCP_PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
GCP_REGION="${GCP_REGION:-europe-north1}"        # Hamina, Finland — closest GCP region to Russia
GCP_ZONE="${GCP_ZONE:-europe-north1-a}"
VM_NAME="${VM_NAME:-iskra-1}"
VM_MACHINE="${VM_MACHINE:-e2-medium}"            # 2 vCPU / 4 GB (+4 GB swap for builds)
VM_DISK_GB="${VM_DISK_GB:-40}"
IP_NAME="${IP_NAME:-iskra-ip}"
VPC_NETWORK="${VPC_NETWORK:-default}"                # VPC the VM and Cloud SQL live in (set a custom one in config.local.sh)
VPC_SUBNET="${VPC_SUBNET:-iskra-fi}"
VPC_SUBNET_RANGE="${VPC_SUBNET_RANGE:-10.240.15.0/28}"
NET_TAG="${NET_TAG:-iskra}"
SITE_DOMAIN="${SITE_DOMAIN:-iskraapi.com}"
SQL_INSTANCE="${SQL_INSTANCE:-iskra-pg}"           # Cloud SQL, private IP only (see cloudsql.sh)
SQL_TIER="${SQL_TIER:-db-custom-1-3840}"         # 1 vCPU / 3.75 GB, Enterprise edition
SQL_DB="${SQL_DB:-newapi}"
SQL_USER="${SQL_USER:-newapi}"
PSA_RANGE="${PSA_RANGE:-google-managed-services-$VPC_NETWORK}" # private-services-access range on that VPC (created if missing, see cloudsql.sh)
REGISTRY="${REGISTRY:-$GCP_REGION-docker.pkg.dev/$GCP_PROJECT/iskra}"  # Artifact Registry repo with the console image
REMOTE_DIR="/opt/iskra"

if [[ -z "$GCP_PROJECT" ]]; then
  echo "No GCP project: run 'gcloud config set project <id>' or export GCP_PROJECT." >&2
  exit 1
fi
