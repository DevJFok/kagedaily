#!/usr/bin/env bash
# Deploy Gen2 Cloud Functions one-at-a-time (or small batches) so Cloud Run revision
# health checks stay under the project's regional CPU quota.
# Staging often fails with "Quota exceeded for total allowable CPU per project per region"
# when several revisions roll at once (old+new held during health checks).
# Firebase recommends groups of 10 or fewer:
# https://firebase.google.com/docs/functions/manage-functions#deploy_functions
set -euo pipefail

PROJECT="${1:?Firebase project id required}"
shift || true

# Defaults tuned for staging's tight us-central1 Cloud Run CPU quota.
# Override via env when needed (e.g. BATCH_SIZE=2 on a cooler project).
BATCH_SIZE="${BATCH_SIZE:-1}"
BATCH_PAUSE_SECS="${BATCH_PAUSE_SECS:-45}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-5}"
RETRY_WAIT_SECS="${RETRY_WAIT_SECS:-180}"
# Wait before the first batch so a prior Deploy staging (or concurrent revision
# cleanup) can release reserved CPU.
STARTUP_SETTLE_SECS="${STARTUP_SETTLE_SECS:-60}"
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
echo "(pause ${BATCH_PAUSE_SECS}s between batches; retry wait ${RETRY_WAIT_SECS}s; startup settle ${STARTUP_SETTLE_SECS}s)"

only_list() {
  local only="" name
  for name in "$@"; do
    if [ -n "${only}" ]; then
      only+=",functions:${name}"
    else
      only="functions:${name}"
    fi
  done
  printf '%s' "${only}"
}

# Pull failed export names from firebase-tools output so retries skip successes
# (re-deploying a just-updated function burns more dual-revision CPU).
failed_from_output() {
  local out="$1"
  printf '%s\n' "${out}" | sed -n 's/.*Failed to update function \([A-Za-z0-9_]*\) in region.*/\1/p'
  printf '%s\n' "${out}" | sed -n 's/^[[:space:]]*\([A-Za-z0-9_]*\)(us-central1)[[:space:]]*$/\1/p'
}

deploy_batch() {
  local -a pending=("$@")
  local attempt=1
  local out rc
  local -a failed=()
  local name seen

  while [ "${#pending[@]}" -gt 0 ]; do
    echo "→ firebase deploy --only $(only_list "${pending[@]}")"
    set +e
    out="$(npx --yes firebase-tools@latest deploy --only "$(only_list "${pending[@]}")" --project "${PROJECT}" --non-interactive --force "${EXTRA_ARGS[@]}" 2>&1)"
    rc=$?
    set -e
    printf '%s\n' "${out}"
    if [ "${rc}" -eq 0 ]; then
      return 0
    fi
    if [ "${attempt}" -ge "${MAX_ATTEMPTS}" ]; then
      echo "Batch failed after ${MAX_ATTEMPTS} attempts: $(only_list "${pending[@]}")" >&2
      return 1
    fi

    failed=()
    seen=""
    while IFS= read -r name; do
      [ -z "${name}" ] && continue
      case " ${pending[*]} " in
        *" ${name} "*) ;;
        *) continue ;;
      esac
      case " ${seen} " in
        *" ${name} "*) continue ;;
      esac
      failed+=("${name}")
      seen="${seen} ${name}"
    done < <(failed_from_output "${out}")

    if [ "${#failed[@]}" -eq 0 ]; then
      # Could not parse which ones failed — retry the whole pending set.
      failed=("${pending[@]}")
    fi

    echo "Batch failed (attempt ${attempt}/${MAX_ATTEMPTS}); will retry only: ${failed[*]}"
    echo "Waiting ${RETRY_WAIT_SECS}s for Cloud Run CPU quota to settle..."
    attempt=$((attempt + 1))
    pending=("${failed[@]}")
    sleep "${RETRY_WAIT_SECS}"
  done
  return 0
}

if [ "${STARTUP_SETTLE_SECS}" -gt 0 ]; then
  echo "Startup settle: waiting ${STARTUP_SETTLE_SECS}s before first batch..."
  sleep "${STARTUP_SETTLE_SECS}"
fi

i=0
batch_num=0
while [ "${i}" -lt "${#FUNCS[@]}" ]; do
  batch_num=$((batch_num + 1))
  chunk=("${FUNCS[@]:i:BATCH_SIZE}")
  echo ""
  echo "=== Function batch ${batch_num}: ${chunk[*]} ==="
  deploy_batch "${chunk[@]}"
  i=$((i + BATCH_SIZE))
  if [ "${i}" -lt "${#FUNCS[@]}" ]; then
    echo "Waiting ${BATCH_PAUSE_SECS}s before next batch..."
    sleep "${BATCH_PAUSE_SECS}"
  fi
done

echo "All function batches deployed."
