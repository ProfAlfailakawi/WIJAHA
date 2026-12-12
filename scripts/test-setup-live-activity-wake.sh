#!/bin/bash
# Self-check for scripts/setup-live-activity-wake.sh: `bash scripts/test-setup-live-activity-wake.sh`.
# Runs the script with --check against a fake `gcloud` (no network, no real gcloud), so it works on macOS bash 3.2.
# Verifies: the script runs, only read-only gcloud calls are made, and the printed _DEPLOY_FLAGS uses the ^#^ separator
# with the trigger account's email intact.
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d "${TMPDIR:-/tmp}/wijaha-wake-test.XXXXXX")"
trap 'rm -rf "$T"' EXIT
mkdir "$T/bin"
cat > "$T/bin/gcloud" <<'STUB'
#!/bin/bash
echo "$*" >> "$STUB_LOG"
case "$*" in
  *"run services describe"*)
    echo '{"spec":{"template":{"spec":{"serviceAccountName":"rt@proj.iam.gserviceaccount.com","containers":[{"ports":[{"containerPort":8080}],"env":[]}]}}},"status":{"url":"https://svc-abc-ew.a.run.app"}}' ;;
esac
exit 0
STUB
chmod +x "$T/bin/gcloud"
export STUB_LOG="$T/calls"
: > "$STUB_LOG"
OUT="$(PATH="$T/bin:$PATH" bash "$HERE/setup-live-activity-wake.sh" --check 2>/dev/null)"
fail() { echo "FAIL: $1" >&2; exit 1; }
if grep -E ' (create|update|enable|add-iam-policy-binding|delete) ' "$STUB_LOG" >/dev/null; then fail "a mutating gcloud call was made in --check"; fi
echo "$OUT" | grep -F '_DEPLOY_FLAGS=--update-env-vars=^#^LIVE_WAKE_QUEUE=' >/dev/null || fail "separator is not ^#^"
echo "$OUT" | grep -F '#LIVE_TRIGGER_SA=wijaha-live-trigger@' >/dev/null || fail "trigger account missing or split"
if echo "$OUT" | grep -F '^@^' >/dev/null; then fail "^@^ still printed"; fi
echo "ok"
