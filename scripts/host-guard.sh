#!/usr/bin/env bash
# Keep the server from freezing when memory or disk runs out.
# Safe to run on every deploy: each step changes something only when needed.
#
#   bash scripts/host-guard.sh            # run by scripts/deploy-release.sh
#
#   1. Swap: with no swap at all, a 2 GB /swapfile (only if the disk keeps
#      at least 4 GB free afterwards), on at boot (/etc/fstab), swappiness 10.
#      Running out of memory then slows the server down instead of hanging it.
#   2. Log rotation (/etc/logrotate.d/seewhy): the app's logs daily, kept 7
#      days, each capped at 100 MB.
#   3. System journal capped at 500 MB (journald drop-in; restarted only when
#      the drop-in changes).
#   4. Disk: "low-disk" when under 10% is free.
# One result word for /api/health in logs/host-guard.status:
#   ok | low-disk | not-root | swap-failed | dry-run
#
# Settings: SEEWHY_DIR (/opt/seewhy), HOST_GUARD_SWAP_MB (2048).
# Tests: HOST_GUARD_DRY_RUN=1 writes the config files under HOST_GUARD_ROOT
# (a scratch directory) and skips swapon, sysctl and systemctl.

main() {
  set -u
  local DIR="${SEEWHY_DIR:-/opt/seewhy}"
  local DRY="${HOST_GUARD_DRY_RUN:-0}"
  local ROOT="${HOST_GUARD_ROOT:-}"
  # A dry run never touches the real /etc.
  if [ "$DRY" = 1 ] && [ -z "$ROOT" ]; then ROOT="$DIR/.host-guard-dry"; fi
  local SWAP_MB="${HOST_GUARD_SWAP_MB:-2048}"
  local MARK="# managed by seewhy scripts/host-guard.sh"
  log() { echo "[host-guard] $*"; }
  local STATUS_FILE="$DIR/logs/host-guard.status"
  done_with() { mkdir -p "$DIR/logs" 2>/dev/null; echo "$1" > "$STATUS_FILE" 2>/dev/null; return 0; }

  local SUDO=""
  if [ "$DRY" != 1 ] && [ "$(id -u)" != 0 ]; then
    if command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then SUDO="sudo -n"
    else log "needs root or passwordless sudo; run once: sudo bash scripts/host-guard.sh"; done_with not-root; return 0; fi
  fi
  # Write a file only when its content differs. Returns 0 when it changed.
  put() {
    local path="$ROOT$1" body="$2"
    if [ -f "$path" ] && [ "$(cat "$path" 2>/dev/null)" = "$body" ]; then return 1; fi
    $SUDO mkdir -p "$(dirname "$path")" && printf '%s\n' "$body" | $SUDO tee "$path" >/dev/null && $SUDO chmod 644 "$path"
    return 0
  }
  local result=ok
  local DFDIR="/"; [ "$DRY" = 1 ] && DFDIR="$DIR"   # the disk to measure

  # 1. Swap
  local have_swap=""
  if [ "$DRY" = 1 ]; then have_swap="${HOST_GUARD_FAKE_SWAP:-}"; else have_swap="$(swapon --noheadings 2>/dev/null | head -1)"; fi
  if [ -n "$have_swap" ]; then
    log "swap already on"
  else
    local free_mb; free_mb="$(df -Pm "$DFDIR" | awk 'NR==2{print $4}')"
    if [ "${free_mb:-0}" -lt $((SWAP_MB + 4096)) ]; then
      log "no swap, but only ${free_mb:-?} MB free on disk; not adding one"; result=swap-failed
    elif [ "$DRY" = 1 ]; then
      log "dry run: would add a ${SWAP_MB} MB /swapfile"
    else
      if [ ! -f /swapfile ]; then
        $SUDO fallocate -l "${SWAP_MB}M" /swapfile 2>/dev/null || $SUDO dd if=/dev/zero of=/swapfile bs=1M count="$SWAP_MB" status=none
      fi
      if $SUDO chmod 600 /swapfile && $SUDO mkswap /swapfile >/dev/null && $SUDO swapon /swapfile; then
        grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab >/dev/null
        log "added a ${SWAP_MB} MB swapfile"
      else
        log "could not turn on /swapfile"; result=swap-failed
      fi
    fi
  fi
  if put /etc/sysctl.d/90-seewhy.conf "$MARK
vm.swappiness=10"; then
    [ "$DRY" = 1 ] || $SUDO sysctl -q -w vm.swappiness=10 >/dev/null 2>&1 || true
  fi

  # 2. Log rotation
  put /etc/logrotate.d/seewhy "$MARK
/var/log/seewhy/*.log $DIR/logs/*.log {
  daily
  rotate 7
  maxsize 100M
  compress
  delaycompress
  missingok
  notifempty
  copytruncate
}" || true

  # 3. Journal cap
  if put /etc/systemd/journald.conf.d/seewhy.conf "$MARK
[Journal]
SystemMaxUse=500M"; then
    [ "$DRY" = 1 ] || $SUDO systemctl restart systemd-journald >/dev/null 2>&1 || true
    log "system journal capped at 500 MB"
  fi

  # 4. Disk
  local used; used="$(df -P "$DFDIR" | awk 'NR==2{gsub("%","",$5); print $5}')"
  if [ "${used:-0}" -gt 90 ]; then log "disk is ${used}% full"; [ "$result" = ok ] && result=low-disk; fi

  [ "$DRY" = 1 ] && [ "$result" = ok ] && result=dry-run
  log "done: $result"
  done_with "$result"
}
main "$@"
exit 0
