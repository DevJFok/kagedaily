#!/usr/bin/env bash
# One-time setup for the production Firebase project "kagedaily". Run in Cloud Shell as the project owner
# (kagedaily.admin@gmail.com). Safe to re-run: each step checks before it creates.
# Production deploys come only from GitHub repo DevJFok/kagedaily, branch "production", with keyless login.
set -euo pipefail

PROJECT=kagedaily
REPO=DevJFok/kagedaily
BRANCH=production
SA_NAME=github-deployer
SA="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"
POOL=github
PROVIDER=github-provider

gcloud config set project "$PROJECT" >/dev/null
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
echo "Project $PROJECT ($PROJECT_NUMBER)"

echo "Enabling APIs (takes a minute)..."
gcloud services enable \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com \
  sheets.googleapis.com firestore.googleapis.com cloudfunctions.googleapis.com cloudbuild.googleapis.com \
  run.googleapis.com artifactregistry.googleapis.com eventarc.googleapis.com pubsub.googleapis.com \
  firebasehosting.googleapis.com firebasedatabase.googleapis.com identitytoolkit.googleapis.com \
  firebaseappcheck.googleapis.com recaptchaenterprise.googleapis.com \
  --project "$PROJECT"

echo "Firestore database..."
if ! gcloud firestore databases describe --database='(default)' --project "$PROJECT" >/dev/null 2>&1; then
  gcloud firestore databases create --location=nam5 --project "$PROJECT"
else
  echo "  already exists"
fi

echo "Deployer service account..."
if ! gcloud iam service-accounts describe "$SA" --project "$PROJECT" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_NAME" --display-name "GitHub deployer (production)" --project "$PROJECT"
  sleep 20 # new service accounts take a moment to become usable
else
  echo "  already exists"
fi

echo "Roles for the deployer..."
for ROLE in roles/firebase.admin roles/cloudfunctions.admin roles/cloudbuild.builds.editor roles/iam.serviceAccountUser \
            roles/run.admin roles/artifactregistry.admin roles/serviceusage.serviceUsageConsumer roles/storage.admin \
            roles/firebaseauth.admin roles/datastore.user; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:${SA}" --role="$ROLE" \
    --condition=None --quiet >/dev/null
  echo "  $ROLE"
done

echo "Workload Identity pool and provider..."
if ! gcloud iam workload-identity-pools describe "$POOL" --location=global --project "$PROJECT" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub" --project "$PROJECT"
else
  echo "  pool already exists"
fi
if ! gcloud iam workload-identity-pools providers describe "$PROVIDER" --workload-identity-pool="$POOL" \
     --location=global --project "$PROJECT" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
    --workload-identity-pool="$POOL" --location=global --project "$PROJECT" \
    --display-name="GitHub Actions" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository == '${REPO}' && assertion.ref == 'refs/heads/${BRANCH}'"
else
  echo "  provider already exists"
fi

echo "Letting GitHub ($REPO, branch $BRANCH) act as the deployer..."
gcloud iam service-accounts add-iam-policy-binding "$SA" --project "$PROJECT" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}" \
  --quiet >/dev/null

echo "Expiry for rate-limit counters..."
gcloud firestore fields ttls update expires_at --collection-group=rate_limits --enable-ttl --project "$PROJECT" --quiet >/dev/null 2>&1 \
  || echo "  could not set yet; re-run this script in a few minutes"

echo
echo "Done. Add these as GitHub repository VARIABLES (Settings > Secrets and variables > Actions > Variables):"
echo "  GCP_PROD_WIF_PROVIDER = projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVIDER}"
echo "  GCP_PROD_DEPLOY_SA    = ${SA}"
echo
echo "Then share the two PRODUCTION sheets with ${SA} as Viewer."
