#!/usr/bin/env bash
# One-time setup of the simulation Live Activity's clean-up wake-ups: `bash scripts/setup-live-activity-wake.sh`.
# Safe to run again: it creates only what is missing and changes nothing on the Cloud Run service.
#
# What it makes (all free tier: Cloud Tasks' first million operations a month cost nothing; no Scheduler job, no
# always-on CPU, no minimum instances):
#   - the Cloud Tasks API enabled in the project
#   - the service account `wijaha-live-trigger` with NO roles: it is only the identity Cloud Tasks signs its call with
#     (the service already accepts public requests, and the server accepts this one account's token on one route)
#   - the queue `wijaha-live-wake` (one dispatch at a time, 3 tries, 60s to 300s backoff; an existing queue is updated to match)
#   - the service's runtime account may add tasks to that queue only (roles/cloudtasks.enqueuer on the queue) and may
#     sign them as the trigger account (roles/iam.serviceAccountUser on that account only)
#
# What it does NOT do: change the Cloud Run service. WIJAHA is deployed only through `cloudbuild.yaml`, whose first
# step freezes the serving revision so no write is lost between revisions; a plain `gcloud run services update` skips
# that and can lose writes. Environment changes therefore travel with the next deploy. This script only checks the
# service read-only and prints the exact deploy command.
#
# `--check` (also `--print-only`): only describes resources (read-only gcloud calls) and prints the deploy command; it
# creates, updates and binds nothing. Without it the script behaves as before.
#
# Written for the bash 3.2 that ships with macOS: no ${var^^}, no associative arrays, no heredoc inside <( ) or $( ).
#
# Always the owner's account on every call (never `gcloud config set account`).
set -euo pipefail
CHECK=0
case "${1:-}" in
  "") ;;
  --check|--print-only) CHECK=1 ;;
  *) echo "usage: bash scripts/setup-live-activity-wake.sh [--check]" >&2; exit 2 ;;
esac
ACCOUNT="${GCLOUD_ACCOUNT:-volcanokw@gmail.com}"
PROJECT="${PROJECT:-wijaha}"
REGION="${REGION:-europe-west1}"
SERVICE="${SERVICE:-wijaha}"
QUEUE="${QUEUE:-wijaha-live-wake}"
SA_NAME="wijaha-live-trigger"
SA="$SA_NAME@$PROJECT.iam.gserviceaccount.com"
G=(gcloud --account="$ACCOUNT" --project="$PROJECT")

# --- Read-only: the service as it is, and the container that really serves it -----------------------------------------
# Names can mislead (this service's one container has no name, another could be called "app"), so the serving container is
# the one that declares the port; it must be exactly one.
CURRENT="$("${G[@]}" run services describe "$SERVICE" --region="$REGION" --format=json)"
# (The parser lives in a temp file: bash 3.2 cannot parse a heredoc inside <( ) and fails with "bad substitution".)
PARSER="$(mktemp "${TMPDIR:-/tmp}/wijaha-live-wake.XXXXXX")"
trap 'rm -f "$PARSER"' EXIT
cat > "$PARSER" <<'PY'
import json, sys
from urllib.parse import urlparse
d = json.load(sys.stdin)
spec = d["spec"]["template"]["spec"]
serving = [c for c in spec["containers"] if c.get("ports")]
if len(serving) != 1:
    sys.exit("expected exactly one container with a port, found %d" % len(serving))
host = urlparse(d["status"]["url"]).netloc
if not host.endswith(".run.app"):
    sys.exit("the service URL is not a direct *.run.app address: " + d["status"]["url"])
env = {e["name"]: e.get("value") for e in serving[0].get("env", [])}
print(spec.get("serviceAccountName") or "-", host, env.get("LIVE_WAKE_HOSTS") or "-")
PY
PARSED="$(printf '%s' "$CURRENT" | python3 "$PARSER")"
read -r RUNTIME_SA WAKE_HOST HOST_ENV <<EOF_PARSED
$PARSED
EOF_PARSED
[ "$RUNTIME_SA" != "-" ] || { echo "The service has no runtime service account set; stopping." >&2; exit 1; }
WAKE_URL="https://$WAKE_HOST/internal/live-wake"
# Not secrets: the key's id and the team id (give them as environment variables to fill them into the command below).
APNS_KEY_ID="${APNS_KEY_ID:-KEY_ID}"
APNS_TEAM_ID="${APNS_TEAM_ID:-TEAM_ID}"
QUEUE_PATH="projects/$PROJECT/locations/$REGION/queues/$QUEUE"

# The env list below is joined with "#" (gcloud's ^#^ list separator), and the substitutions with ";". An "@" cannot be
# the separator: the trigger account's email contains one. Stop if any value could collide with a separator or break the
# single-quoted command.
for V in "$QUEUE_PATH" "$WAKE_URL" "$SA" "$WAKE_HOST" "$APNS_KEY_ID" "$APNS_TEAM_ID"; do
  case "$V" in
    *"#"*|*";"*|*"'"*|*" "*) echo "A value contains '#', ';', a quote or a space, which the deploy command cannot carry: $V" >&2; exit 1 ;;
  esac
done

# --- Make what is missing (skipped with --check) ----------------------------------------------------------------------
SECRETS_ARG=""
if [ "$CHECK" = 1 ]; then
  echo "--check: read-only. Nothing is created, updated or bound; only existing resources are described." >&2
  "${G[@]}" iam service-accounts describe "$SA" >/dev/null 2>&1 && echo "service account $SA: exists" >&2 || echo "service account $SA: missing (the real run creates it)" >&2
  "${G[@]}" tasks queues describe "$QUEUE" --location="$REGION" >/dev/null 2>&1 && echo "queue $QUEUE: exists" >&2 || echo "queue $QUEUE: missing (the real run creates it)" >&2
  if "${G[@]}" secrets describe wijaha-apns-key >/dev/null 2>&1; then
    SECRETS_ARG=" --update-secrets=APNS_KEY=wijaha-apns-key:latest"
    echo "secret wijaha-apns-key: exists" >&2
  fi
else
"${G[@]}" services enable cloudtasks.googleapis.com

"${G[@]}" iam service-accounts describe "$SA" >/dev/null 2>&1 || {
  "${G[@]}" iam service-accounts create "$SA_NAME" --display-name="WIJAHA Live Activity wake-ups"
  sleep 20 # a new account takes a moment to be known to IAM
}

# Create or update (idempotent). The backoff is in seconds on purpose: the default is milliseconds, so a deploy freeze
# (503) would burn all three tries in under a second and drop the wake with no fallback.
QUEUE_FLAGS=(--location="$REGION" --max-attempts=3 --min-backoff=60s --max-backoff=300s --max-concurrent-dispatches=1 --max-dispatches-per-second=1)
if "${G[@]}" tasks queues describe "$QUEUE" --location="$REGION" >/dev/null 2>&1; then
  "${G[@]}" tasks queues update "$QUEUE" "${QUEUE_FLAGS[@]}" >/dev/null
else
  "${G[@]}" tasks queues create "$QUEUE" "${QUEUE_FLAGS[@]}"
fi

# The server books tasks: it may add to this queue only, and sign them as the trigger account only.
"${G[@]}" tasks queues add-iam-policy-binding "$QUEUE" --location="$REGION" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/cloudtasks.enqueuer >/dev/null
"${G[@]}" iam service-accounts add-iam-policy-binding "$SA" \
  --member="serviceAccount:$RUNTIME_SA" --role=roles/iam.serviceAccountUser >/dev/null

# The APNs key is the team's .p8 (one key serves every app of the team). It is a secret: it goes into Secret Manager
# by the owner, never into git or a log. Only a read-only check and the access grant happen here.
if "${G[@]}" secrets describe wijaha-apns-key >/dev/null 2>&1; then
  "${G[@]}" secrets add-iam-policy-binding wijaha-apns-key \
    --member="serviceAccount:$RUNTIME_SA" --role=roles/secretmanager.secretAccessor >/dev/null
  SECRETS_ARG=" --update-secrets=APNS_KEY=wijaha-apns-key:latest"
fi
fi

# --- What to deploy with ----------------------------------------------------------------------------------------------
cat <<TXT

Done. Nothing on the Cloud Run service was changed.

Serving container: the one with a port (checked). Runtime account: $RUNTIME_SA
Wake URL (direct run.app address, also the token's audience): $WAKE_URL
Currently set on the service: LIVE_WAKE_HOSTS=$HOST_ENV

Deploy the merged code and these settings in one step, from a clean main (the freeze-and-deploy step of cloudbuild.yaml):

  gcloud builds submit --config cloudbuild.yaml --project $PROJECT --account $ACCOUNT \\
    --substitutions='^;^COMMIT_SHA='\$(git rev-parse HEAD)';_DEPLOY_FLAGS=--update-env-vars=^#^LIVE_WAKE_QUEUE=$QUEUE_PATH#LIVE_WAKE_URL=$WAKE_URL#LIVE_TRIGGER_SA=$SA#LIVE_WAKE_HOSTS=$WAKE_HOST#APNS_KEY_ID=$APNS_KEY_ID#APNS_TEAM_ID=$APNS_TEAM_ID#APNS_ENV=production$SECRETS_ARG'

TXT
if [ -z "$SECRETS_ARG" ]; then
  cat <<TXT
The APNs key is not in Secret Manager yet. The owner adds it once (the .p8 file's contents, from the Apple developer key
the other apps already use), then runs this script again so the runtime account can read it:

  gcloud secrets create wijaha-apns-key --data-file=<path to the .p8> --project $PROJECT --account $ACCOUNT

Until then the server stores no tokens and sends nothing; cards still end by themselves (stale after 30 minutes, gone
after 8 hours, and on the next launch of the app).
TXT
fi
echo "Undo: gcloud tasks queues delete $QUEUE --location=$REGION; gcloud iam service-accounts delete $SA; then deploy without the LIVE_* and APNS_* settings."
