#!/usr/bin/env bash
# Give MediaMTX (OBS/RTMP ingest) the callback secret the server checks.
# Safe to run on every deploy: it changes nothing once both sides match, and
# it never fails the deploy.
#
#   bash scripts/ingest-setup.sh          # run by scripts/deploy-release.sh
#
# Why: /api/rtmp/authorize refuses every call without RTMP_CALLBACK_SECRET in
# production, and deploy/mediamtx.yml can't carry the secret (it is in git).
# MediaMTX reads it from its environment instead:
#   MTX_AUTHHTTPADDRESS=http://127.0.0.1:<PORT>/api/rtmp/authorize?secret=<secret>
#   RTMP_CALLBACK_SECRET=<secret>        (used by the runOnReady/NotReady hooks)
# Without both, every OBS publish is refused.
#
# What it does, only as far as it can:
#   1. RTMP_CALLBACK_SECRET: kept if server/.env has one, else a new random
#      one is written there (mode 600). Never printed.
#   2. Copies deploy/mediamtx.yml to $SEEWHY_DIR/mediamtx.yml.
#   3. MediaMTX run by systemd (unit "mediamtx"): writes a drop-in with the
#      two variables and restarts the unit, but only when the drop-in changed,
#      so a deploy doesn't cut live OBS streams. MediaMTX started any other
#      way is left alone (status "unmanaged"); it isn't installed here.
#
# Result word for /api/health: $SEEWHY_DIR/logs/ingest-setup.status
# Settings: SEEWHY_DIR (/opt/seewhy), MTX_UNIT (mediamtx), MTX_DROPIN_DIR.
# Tests: INGEST_DRY_RUN=1 writes the drop-in under MTX_DROPIN_DIR and skips
# systemctl.

main() {
  set -u
  local DIR="${SEEWHY_DIR:-/opt/seewhy}"
  local REPO; REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  local ENV="$DIR/server/.env"
  local DRY="${INGEST_DRY_RUN:-0}"
  local UNIT="${MTX_UNIT:-mediamtx}"
  local DROPIN_DIR="${MTX_DROPIN_DIR:-/etc/systemd/system/$UNIT.service.d}"
  local DROPIN="$DROPIN_DIR/seewhy-ingest.conf"
  log() { echo "[ingest-setup] $*"; }
  local STATUS_FILE="$DIR/logs/ingest-setup.status"
  done_with() { mkdir -p "$DIR/logs" 2>/dev/null; echo "$1" > "$STATUS_FILE" 2>/dev/null; return 0; }
  local SUDO=""
  if [ "$(id -u)" != 0 ] && [ "$DRY" != 1 ]; then
    if command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then SUDO="sudo -n"; fi
  fi
  envget() { [ -f "$ENV" ] && grep -E "^$1=" "$ENV" | tail -1 | cut -d= -f2- | tr -d '\r' || true; }

  if [ ! -f "$ENV" ]; then log "no $ENV; skipping"; done_with no-env; return 0; fi

  # 1. The secret (hex only, so it is safe in a URL and a unit file)
  local SECRET; SECRET="$(envget RTMP_CALLBACK_SECRET)"
  if [ -z "$SECRET" ]; then
    SECRET="$(openssl rand -hex 24 2>/dev/null || node -e "process.stdout.write(require('crypto').randomBytes(24).toString('hex'))")"
    if [ -z "$SECRET" ]; then log "could not make a secret; skipping"; done_with no-secret; return 0; fi
    touch "$ENV" && chmod 600 "$ENV"
    printf '\nRTMP_CALLBACK_SECRET=%s\n' "$SECRET" >> "$ENV"
    log "RTMP_CALLBACK_SECRET added to server/.env"
  fi
  case "$SECRET" in *[!A-Za-z0-9._~-]*)
    log "RTMP_CALLBACK_SECRET has characters that need URL-encoding; use letters and digits (openssl rand -hex 24)"; done_with bad-secret; return 0;;
  esac
  local PORT; PORT="$(envget PORT)"; PORT="${PORT:-3001}"

  # 2. The config file
  if [ -f "$REPO/deploy/mediamtx.yml" ]; then
    mkdir -p "$DIR" 2>/dev/null && cp "$REPO/deploy/mediamtx.yml" "$DIR/mediamtx.yml" 2>/dev/null || log "could not copy deploy/mediamtx.yml to $DIR"
  fi

  # 3. MediaMTX's environment
  if [ "$DRY" != 1 ]; then
    if ! command -v systemctl >/dev/null 2>&1 || ! systemctl cat "$UNIT" >/dev/null 2>&1; then
      if pgrep -x mediamtx >/dev/null 2>&1; then
        log "MediaMTX is running but not as the systemd unit '$UNIT'; set MTX_AUTHHTTPADDRESS and RTMP_CALLBACK_SECRET in its environment yourself (see deploy/mediamtx.yml)"
        done_with unmanaged
      else
        log "no MediaMTX here (no '$UNIT' unit, no process); OBS/RTMP ingest is off"
        done_with not-installed
      fi
      return 0
    fi
    if [ "$(id -u)" != 0 ] && [ -z "$SUDO" ]; then
      log "not root and no passwordless sudo: can't write $DROPIN. Run 'sudo bash scripts/ingest-setup.sh' once"
      done_with not-root; return 0
    fi
  fi

  # 3b. The config the unit actually reads (ExecStart's .yml, e.g.
  # /etc/mediamtx/mediamtx.yml) must be ours. A different file there once
  # had settings this MediaMTX could not read: it crashed on every start.
  # Back up, replace, and put the old one back if MediaMTX won't start on it.
  local UNIT_CONF=""
  if [ "$DRY" != 1 ]; then
    UNIT_CONF="$(systemctl cat "$UNIT" 2>/dev/null | grep -E '^ExecStart=' | tail -1 | grep -oE '[^ ]+\.ya?ml' | head -1 || true)"
  else
    UNIT_CONF="${MTX_UNIT_CONF:-}"
  fi
  local CONF_CHANGED=0
  if [ -n "$UNIT_CONF" ] && [ -f "$REPO/deploy/mediamtx.yml" ] && ! cmp -s "$REPO/deploy/mediamtx.yml" "$UNIT_CONF" 2>/dev/null; then
    if [ -f "$UNIT_CONF" ]; then $SUDO cp -p "$UNIT_CONF" "$UNIT_CONF.bak" 2>/dev/null || true; fi
    $SUDO mkdir -p "$(dirname "$UNIT_CONF")" /var/log/seewhy 2>/dev/null || true
    if $SUDO cp "$REPO/deploy/mediamtx.yml" "$UNIT_CONF"; then log "updated $UNIT_CONF from deploy/mediamtx.yml (old one kept as .bak)"; CONF_CHANGED=1
    else log "could not write $UNIT_CONF"; fi
  fi
  restore_conf() {
    if [ "$CONF_CHANGED" = 1 ] && [ -f "$UNIT_CONF.bak" ]; then
      $SUDO cp -p "$UNIT_CONF.bak" "$UNIT_CONF" 2>/dev/null && log "MediaMTX would not start on the new config: put the old one back"
      $SUDO systemctl restart "$UNIT" >/dev/null 2>&1 || true
    fi
  }

  local WANT
  WANT="$(printf '# managed by seewhy scripts/ingest-setup.sh\n[Service]\nEnvironment="MTX_AUTHHTTPADDRESS=http://127.0.0.1:%s/api/rtmp/authorize?secret=%s"\nEnvironment="RTMP_CALLBACK_SECRET=%s"\n' "$PORT" "$SECRET" "$SECRET")"
  local HAVE=""
  if [ -f "$DROPIN" ]; then HAVE="$(cat "$DROPIN" 2>/dev/null || $SUDO cat "$DROPIN" 2>/dev/null || true)"; fi
  # Start at boot, and be running now. Without this a reboot left MediaMTX
  # off (OBS ingest down) while every later deploy still reported ok.
  ensure_running() {
    $SUDO systemctl enable "$UNIT" >/dev/null 2>&1 || log "could not enable $UNIT at boot"
    if $SUDO systemctl is-active --quiet "$UNIT"; then done_with ok; return 0; fi
    if $SUDO systemctl start "$UNIT" >/dev/null 2>&1 && $SUDO systemctl is-active --quiet "$UNIT"; then
      log "ok: $UNIT was stopped; started it"
      done_with ok
    else
      log "$UNIT is not running and would not start: check 'journalctl -u $UNIT -n 50'"
      done_with start-failed
    fi
    return 0
  }
  if [ "$HAVE" = "$WANT" ]; then
    log "MediaMTX already has the callback secret"
    if [ "$DRY" = 1 ]; then done_with ok; return 0; fi
    if [ "$CONF_CHANGED" = 1 ]; then
      $SUDO systemctl enable "$UNIT" >/dev/null 2>&1 || true
      if $SUDO systemctl restart "$UNIT" >/dev/null 2>&1 && sleep "${MTX_SETTLE_S:-3}" && $SUDO systemctl is-active --quiet "$UNIT"; then log "ok: $UNIT restarted on the new config"; done_with ok
      else restore_conf; done_with restart-failed; fi
      return 0
    fi
    ensure_running; return 0
  fi

  $SUDO mkdir -p "$DROPIN_DIR" || { log "could not create $DROPIN_DIR"; done_with write-failed; return 0; }
  ( umask 077; printf '%s\n' "$WANT" | $SUDO tee "$DROPIN" >/dev/null ) || { log "could not write $DROPIN"; done_with write-failed; return 0; }
  $SUDO chmod 600 "$DROPIN" 2>/dev/null || true
  log "wrote $DROPIN"
  [ "$DRY" = 1 ] && { log "dry run: not restarting $UNIT"; done_with dry-run; return 0; }

  $SUDO systemctl daemon-reload >/dev/null 2>&1 || true
  $SUDO systemctl enable "$UNIT" >/dev/null 2>&1 || log "could not enable $UNIT at boot"
  # A unit that crashes on start can look active for a moment: wait a little.
  if $SUDO systemctl restart "$UNIT" >/dev/null 2>&1 && sleep "${MTX_SETTLE_S:-3}" && $SUDO systemctl is-active --quiet "$UNIT"; then
    log "ok: $UNIT restarted with the callback secret"
    done_with ok
  else
    log "$UNIT did not restart: check 'journalctl -u $UNIT -n 50'"
    restore_conf
    done_with restart-failed
  fi
  return 0
}

main "$@"
