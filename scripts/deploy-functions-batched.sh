#!/usr/bin/env bash
# Deploy Gen2 Cloud Functions in small sequential batches so Cloud Run revision
# health checks stay under the project's regional CPU quota.
# Firebase recommends groups of 10 or fewer:
# https://firebase.google.com/docs/functions/manage-functions#deploy_functions
set -euo pipefail

PROJECT="${1:?Firebase project id required}"
shift || true

BATCH_SIZE="${BATCH_SIZE:-3}"
BATCH_PAUSE_SECS="${BATCH_PAUSE_SECS:-30}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-4}"
RETRY_WAIT_SECS="${RETRY_WAIT_SECS:-120}"
FUNCTIONS_DIR="${FUNCTIONS_DIR:-backend/functions}"

EXTRA_ARGS=("$@")

mapfile -t FUNCS < <(
  node -e '
    const fs = require("fs");
    const src = fs.readFileSync(process.env.FUNCTIONS_INDEX || "backend/functions/index.js", "utf8");
    const names = new Set();
    for (const m of src.matchAll(/exports\.([A-Za-z0-9_]+)\s*=/g)) names.add(m[1]);
    if (!names.size) {
      console.error("No exports.* found in functions index");
      process.exit(1);
    }
    console.log([...names].sort().join("\n"));
  '
)

if [ "${#FUNCS[@]}" -eq 0 ]; then
  echo "No Cloud Functions found to deploy" >&2
  exit 1
fi

echo "Deploying ${#FUNCS[@]} functions to ${PROJECT} in batches of ${BATCH_SIZE}"

deploy_batch() {
  local only="$1"
  local attempt=1
  while true; do
    echo "→ firebase deploy --only ${only}"
    if npx --yes firebase-tools@latest deploy --only "${only}" --project "${PROJECT}" --non-interactive --force "${EXTRA_ARGS[@]}"; then
      return 0
    fi
    if [ "${attempt}" -ge "${MAX_ATTEMPTS}" ]; then
      echo "Batch failed after ${MAX_ATTEMPTS} attempts: ${only}" >&2
      return 1
    fi
    echo "Batch failed (attempt ${attempt}/${MAX_ATTEMPTS}); waiting ${RETRY_WAIT_SECS}s for Cloud Run CPU quota to settle..."
    attempt=$((attempt + 1))
    sleep "${RETRY_WAIT_SECS}"
  done
}

i=0
batch_num=0
while [ "${i}" -lt "${#FUNCS[@]}" ]; do
  batch_num=$((batch_num + 1))
  chunk=("${FUNCS[@]:i:BATCH_SIZE}")
  only=""
  for name in "${chunk[@]}"; do
    if [ -n "${only}" ]; then
      only+=",functions:${name}"
    else
      only="functions:${name}"
    fi
  done
  echo ""
  echo "=== Function batch ${batch_num}: ${chunk[*]} ==="
  deploy_batch "${only}"
  i=$((i + BATCH_SIZE))
  if [ "${i}" -lt "${#FUNCS[@]}" ]; then
    echo "Waiting ${BATCH_PAUSE_SECS}s before next batch..."
    sleep "${BATCH_PAUSE_SECS}"
  fi
done

echo "All function batches deployed."
