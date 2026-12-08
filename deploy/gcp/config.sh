# Shared settings for the GCP scripts. Override any of them via environment variables.
GCP_PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
GCP_REGION="${GCP_REGION:-europe-north1}"        # Hamina, Finland — closest GCP region to Russia
GCP_ZONE="${GCP_ZONE:-europe-north1-a}"
VM_NAME="${VM_NAME:-iskra-1}"
VM_MACHINE="${VM_MACHINE:-e2-medium}"            # 2 vCPU / 4 GB (+4 GB swap for builds)
VM_DISK_GB="${VM_DISK_GB:-40}"
IP_NAME="${IP_NAME:-iskra-ip}"
VPC_NETWORK="${VPC_NETWORK:-alphafox-runtime}"       # existing custom VPC (project has no default network)
VPC_SUBNET="${VPC_SUBNET:-iskra-fi}"
VPC_SUBNET_RANGE="${VPC_SUBNET_RANGE:-10.240.15.0/28}"
NET_TAG="${NET_TAG:-iskra}"
SITE_DOMAIN="${SITE_DOMAIN:-iskraapi.com}"
SQL_INSTANCE="${SQL_INSTANCE:-iskra-pg}"           # Cloud SQL, private IP only (see cloudsql.sh)
SQL_TIER="${SQL_TIER:-db-custom-1-3840}"         # 1 vCPU / 3.75 GB, Enterprise edition
SQL_DB="${SQL_DB:-newapi}"
SQL_USER="${SQL_USER:-newapi}"
PSA_RANGE="${PSA_RANGE:-alphafox-managed-services}" # existing private-services-access range on the VPC
REGISTRY="${REGISTRY:-$GCP_REGION-docker.pkg.dev/$GCP_PROJECT/iskra}"  # Artifact Registry repo with the console image
REMOTE_DIR="/opt/iskra"

if [[ -z "$GCP_PROJECT" ]]; then
  echo "No GCP project: run 'gcloud config set project <id>' or export GCP_PROJECT." >&2
  exit 1
fi
