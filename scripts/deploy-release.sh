#!/usr/bin/env bash
# Deploy one version of main to this server, and roll back by itself if the
# new version doesn't come up healthy.
#
#   bash scripts/deploy-release.sh            # the latest main
#   bash scripts/deploy-release.sh <commit>   # an earlier commit of main (rollback)
#
# Run by the deploy webhook (detached, so it survives the server restart),
# or by hand on the server. Only commits that are on origin/main can be
# deployed. One deploy at a time (flock). Output: logs/deploy.log.
#
# Settings (environment): SEEWHY_DIR (/opt/seewhy), PM2_APP (seewhy-server),
# HEALTH_URL (http://127.0.0.1:$PORT/api/health), WAIT_SECS (120).
# Tests also set SKIP_INSTALL=1.

# Everything lives in main(): bash parses the whole function before running
# it, so "git reset" rewriting this file mid-run can't change what runs.
main() {
  set -u
  local DIR="${SEEWHY_DIR:-/opt/seewhy}"
  local APP="${PM2_APP:-seewhy-server}"
  local HEALTH="${HEALTH_URL:-http://127.0.0.1:${PORT:-3001}/api/health}"
  local WAIT="${WAIT_SECS:-120}"
  local WANT="${1:-}"
  local STATE="$DIR/.deploy-last-good"

  log() { echo "[deploy $(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"; }

  cd "$DIR" || { log "no $DIR"; return 2; }
  mkdir -p "$DIR/logs"
  exec 9>"$DIR/logs/.deploy.lock"
  if ! flock -w 600 9; then log "another deploy is still running; giving up"; return 3; fi

  git fetch -q origin main || { log "git fetch failed"; return 4; }
  local PREV; PREV="$(git rev-parse HEAD)"
  local TARGET
  if [ -z "$WANT" ]; then
    TARGET="$(git rev-parse origin/main)"
  else
    case "$WANT" in *[!0-9a-fA-F]*|"") log "not a commit id: $WANT"; return 5;; esac
    TARGET="$(git rev-parse --verify -q "$WANT^{commit}")" || { log "unknown commit $WANT"; return 5; }
    git merge-base --is-ancestor "$TARGET" origin/main || { log "refused: ${TARGET:0:8} is not on main"; return 5; }
  fi

  install_and_reload() {
    git reset -q --hard "$1" || return 1
    if [ "${SKIP_INSTALL:-0}" != 1 ]; then
      (cd server && npm install --omit=dev --silent) || return 1
      (cd frontend && npm install --silent && npm run build) || return 1
      # TURN relay: set up once, then a no-op (never fails the deploy).
      bash scripts/turn-setup.sh || true
      # OBS/RTMP ingest: give MediaMTX the callback secret (never fails the deploy).
      bash scripts/ingest-setup.sh || true
      # Swap, log rotation and a journal cap, so running out of memory or disk can't freeze the server.
      bash scripts/host-guard.sh || true
    fi
    pm2 reload "$APP" --update-env >/dev/null && pm2 save --force >/dev/null
  }

  healthy_on() {
    local want="$1" i body
    for ((i = 0; i < WAIT; i += 3)); do
      body="$(curl -fsS --max-time 5 "$HEALTH" 2>/dev/null || true)"
      case "$body" in *"\"commit\":\"$want"*) return 0;; esac
      sleep 3
    done
    return 1
  }

  log "deploying ${TARGET:0:8} (running ${PREV:0:8})"
  if install_and_reload "$TARGET" && healthy_on "$TARGET"; then
    echo "$TARGET" > "$STATE"
    log "ok: ${TARGET:0:8} is live"
    return 0
  fi

  # The new version failed to build, start or answer: go back.
  local BACK="$PREV"
  if [ "$BACK" = "$TARGET" ] && [ -s "$STATE" ]; then BACK="$(cat "$STATE")"; fi
  if [ "$BACK" = "$TARGET" ]; then log "FAILED: ${TARGET:0:8} is not healthy and there is no earlier version to go back to"; return 1; fi
  log "FAILED: ${TARGET:0:8} did not come up healthy; rolling back to ${BACK:0:8}"
  if install_and_reload "$BACK" && healthy_on "$BACK"; then
    echo "$BACK" > "$STATE"
    log "rolled back: ${BACK:0:8} is live again"
  else
    log "ROLLBACK FAILED: check 'pm2 logs $APP --lines 80'"
  fi
  return 1
}

main "$@"
