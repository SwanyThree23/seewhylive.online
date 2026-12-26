#!/usr/bin/env bash
# Used by .github/workflows/deploy.yml: ask the server to deploy WANT, then
# wait until /api/health reports it.
#   env: DEPLOY_TOKEN (from the GitHub secret; never printed), WANT (commit),
#        HEALTH_URL / HOOK_URL (optional overrides), POLLS (default 40),
#        POLL_S (default 15), HOOK_TRIES (default 4), HOOK_WAIT_S (default 20),
#        SILENT_POLLS (default 8): when neither the webhook nor health has
#        ever answered, give up after this many silent polls so the job ends
#        (exit 2) well inside its time limit and the retry job gets its turn.
# Exit: 0 = production is on WANT (or on a later main)
#       1 = the server refused the token, or answered but never came up on WANT
#       2 = this runner never got an answer from the server at all (network);
#           the workflow then tries again from a fresh runner.
set -u
HOOK_URL="${HOOK_URL:-https://api.seewhylive.online/api/webhooks/deploy}"
HEALTH_URL="${HEALTH_URL:-https://api.seewhylive.online/api/health}"
POLLS="${POLLS:-40}"; POLL_S="${POLL_S:-15}"
HOOK_TRIES="${HOOK_TRIES:-4}"; HOOK_WAIT_S="${HOOK_WAIT_S:-20}"
SILENT_POLLS="${SILENT_POLLS:-8}"
want="${WANT:?WANT (commit) is required}"
answered=0   # did the server answer anything (webhook or health)?
queued=0

trigger() {
  local i http
  for i in $(seq 1 "$HOOK_TRIES"); do
    http=$(curl -s -o /tmp/deploy_resp.txt -w "%{http_code}" -X POST "$HOOK_URL" \
      -H "Content-Type: application/json" -H "x-deploy-token: ${DEPLOY_TOKEN:-}" \
      --max-time 30 || true)
    echo "Webhook try $i: HTTP ${http:-none}"
    case "$http" in
      200) answered=1; queued=1; cat /tmp/deploy_resp.txt 2>/dev/null; echo; echo "✅ VPS deploy queued"; return 0 ;;
      401) answered=1
           echo "::error::Deploy refused (HTTP 401): the DEPLOY_TOKEN secret in GitHub does not match DEPLOY_TOKEN in the server's .env. Set the same value in both (then pm2 reload seewhy-server --update-env) and re-run this workflow."
           exit 1 ;;
      000|"") ;;
      *) answered=1 ;;
    esac
    [ "$i" -lt "$HOOK_TRIES" ] && sleep "$HOOK_WAIT_S"
  done
  echo "::warning::The deploy webhook did not queue a deploy (last HTTP ${http:-none}). Checking production anyway."
  return 1
}

trigger || true
resent=0
for i in $(seq 1 "$POLLS"); do
  body=$(curl -s --max-time 10 "$HEALTH_URL" || true)
  commit=$(printf '%s' "$body" | jq -r '.commit // empty' 2>/dev/null || true)
  status=$(printf '%s' "$body" | jq -r '.status // empty' 2>/dev/null || true)
  [ -n "$commit" ] && answered=1
  # A later merge may already have been deployed over this one.
  head=$(git ls-remote origin refs/heads/main 2>/dev/null | cut -f1 || true)
  if [ -n "$commit" ] && { [ "$commit" = "$want" ] || [ "$commit" = "$head" ]; }; then
    echo "✅ production is up on ${want:0:8} (status: $status)"
    pg=$(printf '%s' "$body" | jq -r 'if .db.postgres == false then "false" else "" end' 2>/dev/null || true)
    [ "$pg" = "false" ] && echo "::warning::Production is up but cannot reach Postgres (db.postgres=false). Check SUPABASE_DB_URL in the server's .env."
    exit 0
  fi
  # The server answers but no deploy was ever queued: ask once more.
  if [ "$queued" = 0 ] && [ "$resent" = 0 ] && [ -n "$commit" ]; then
    resent=1; echo "Production answers on ${commit:0:8} but no deploy was queued: sending the webhook again"
    trigger || true
  fi
  echo "waiting: production reports '${commit:-no answer}' (want ${want:0:8})"
  # Nothing has ever answered this runner: stop early and let the retry job run.
  if [ "$answered" = 0 ] && [ "$i" -ge "$SILENT_POLLS" ]; then break; fi
  sleep "$POLL_S"
done
if [ "$answered" = 0 ]; then
  echo "::warning::This runner never got an answer from the server (network). The workflow tries again from another runner."
  exit 2
fi
echo "::error::Production did not come up on ${want:0:8} in time. If the new version failed its health check, the server went back to the previous version by itself. Details on the server: tail -50 /opt/seewhy/logs/deploy.log"
exit 1
