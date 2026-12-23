#!/usr/bin/env bash
# Rebuild the staging Hosting site and publish a fresh /api/words snapshot.
# Staging project only. Needs SEED_TOKEN (Google access token) and firebase-tools auth (ADC).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="${FIREBASE_PROJECT:-swift-implement-516522-s8}"
if [ "$PROJECT" != "swift-implement-516522-s8" ]; then
  echo "refusing to publish words snapshot for project $PROJECT" >&2
  exit 1
fi
if [ -z "${SEED_TOKEN:-}" ]; then
  echo "SEED_TOKEN is required" >&2
  exit 1
fi

cd "$ROOT"
node scripts/build-staging-site.js
(
  cd backend/functions
  node scripts/export-words-snapshot.js \
    --project "$PROJECT" \
    --out ../../staging-site/dict/words.json
)

if [ "${SKIP_HOSTING_DEPLOY:-}" = "1" ]; then
  echo "SKIP_HOSTING_DEPLOY=1: snapshot written, hosting not deployed"
  exit 0
fi

npx --yes firebase-tools@latest deploy --only hosting --project "$PROJECT" --non-interactive --force
