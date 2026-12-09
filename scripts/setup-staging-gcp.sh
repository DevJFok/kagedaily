#!/usr/bin/env bash
# One-time setup so GitHub Actions can deploy staging without a key file.
# Run in Google Cloud Shell (https://shell.cloud.google.com), signed in as the project owner.
# Safe to re-run: existing resources are left alone.
set -euo pipefail

PROJECT=swift-implement-516522-s8
REPO=DevJFok/kagedaily
BRANCH=staging-platform
SA_NAME=github-deployer
POOL=github
PROVIDER=github-provider

gcloud config set project "$PROJECT"
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
SA_EMAIL="$SA_NAME@$PROJECT.iam.gserviceaccount.com"

gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com sheets.googleapis.com firestore.googleapis.com

if ! gcloud iam service-accounts describe "$SA_EMAIL" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_NAME" --display-name="GitHub deployer (staging)"
fi

for role in roles/firebase.admin roles/cloudfunctions.admin roles/cloudbuild.builds.editor \
  roles/iam.serviceAccountUser roles/run.admin roles/artifactregistry.admin \
  roles/serviceusage.serviceUsageConsumer roles/storage.admin roles/firebaseauth.admin roles/datastore.user; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA_EMAIL" --role="$role" --condition=None >/dev/null
done

if ! gcloud iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub"
fi

if ! gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global --workload-identity-pool="$POOL" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --location=global \
    --workload-identity-pool="$POOL" --display-name="GitHub Actions" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository == '$REPO' && assertion.ref == 'refs/heads/$BRANCH'"
fi

gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository/$REPO" >/dev/null

# Read-only access to production Firestore so the on-demand copy can read project kagedaily.
# roles/datastore.viewer cannot write to production.
gcloud projects add-iam-policy-binding kagedaily \
  --member="serviceAccount:$SA_EMAIL" \
  --role="roles/datastore.viewer" \
  --condition=None >/dev/null
echo "Granted roles/datastore.viewer on kagedaily to $SA_EMAIL (read only)."

echo
echo "Add these two repository VARIABLES in GitHub: Settings > Secrets and variables > Actions > Variables"
echo "GCP_WIF_PROVIDER = projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER"
echo "GCP_DEPLOY_SA    = $SA_EMAIL"
echo
echo "Share both staging sheets with $SA_EMAIL as Viewer (Share button, uncheck Notify):"
echo "  words:   1iazJdPIEY1HSpf_B42T3hM9N1m7B0n2Dw6lwIp4ssPM"
echo "  archive: 1VMeVhQK16GwzaQ_x_raqZWczSsoxmfoB-3gqds3Gtzo"
