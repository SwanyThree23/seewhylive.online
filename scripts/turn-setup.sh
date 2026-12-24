#!/usr/bin/env bash
# Set up the TURN relay (coturn) on this server and point the app at it.
# Safe to run on every deploy: once TURN_URL is in server/.env it does nothing.
#
#   bash scripts/turn-setup.sh            # run by scripts/deploy-release.sh
#
# What it does, only as far as it can:
#   1. TURN_SECRET: kept if server/.env has one; else coturn's own secret;
#      else a new random one. Written to server/.env (mode 600). Never printed.
#   2. coturn: installed if missing (needs root + apt), configured with that
#      secret (shared-secret mode, the app's lib/turnCreds.js) and started.
#      Relays on UDP 50000-59999 (the media server uses 40000-49999) and
#      refuses to relay to private or loopback addresses.
#   3. Firewall (ufw, if active): opens 3478 tcp/udp and 50000-59999/udp.
#   4. TURN_URL: added only once coturn is listening on 3478.
#
# Settings: SEEWHY_DIR (/opt/seewhy), TURN_PUBLIC_IP (this server's public
# IPv4; default: the address of the default route), TURN_REALM (seewhylive.online).
# Tests: TURN_DRY_RUN=1 skips apt, systemctl and ufw.

main() {
  set -u
  local DIR="${SEEWHY_DIR:-/opt/seewhy}"
  local ENV="$DIR/server/.env"
  local CONF="${TURN_CONF:-/etc/turnserver.conf}"
  local DRY="${TURN_DRY_RUN:-0}"
  local MARK="# managed by seewhy scripts/turn-setup.sh"
  log() { echo "[turn-setup] $*"; }
  # One short result word for /api/health (never a value): logs/turn-setup.status
  local STATUS_FILE="$DIR/logs/turn-setup.status"
  done_with() { mkdir -p "$DIR/logs" 2>/dev/null; echo "$1" > "$STATUS_FILE" 2>/dev/null; return 0; }
  # Root, or passwordless sudo, for apt/systemctl/ufw and /etc.
  local SUDO=""
  if [ "$(id -u)" != 0 ] && [ "$DRY" != 1 ]; then  # a dry run never escalates
    if command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then SUDO="sudo -n"; fi
  fi
  envget() { [ -f "$ENV" ] && grep -E "^$1=" "$ENV" | tail -1 | cut -d= -f2- | tr -d '\r' || true; }
  envset() {
    touch "$ENV" && chmod 600 "$ENV"
    if grep -qE "^$1=" "$ENV"; then return 0; fi
    printf '\n%s=%s\n' "$1" "$2" >> "$ENV"
  }

  if [ ! -f "$ENV" ]; then log "no $ENV; skipping"; done_with no-env; return 0; fi
  if [ -n "$(envget TURN_URL)" ]; then log "TURN_URL already set; nothing to do"; done_with ok; return 0; fi

  # This server's public IPv4: the media server's own setting first.
  local IP="${TURN_PUBLIC_IP:-$(envget MEDIASOUP_ANNOUNCED_IP)}"
  if [ -z "$IP" ]; then IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<NF;i++) if($i=="src"){print $(i+1); exit}}')"; fi
  if [ -z "$IP" ]; then IP="$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | head -1)"; fi
  case "$IP" in
    ""|10.*|127.*|192.168.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*|100.6[4-9].*|100.[7-9][0-9].*|100.1[01][0-9].*|100.12[0-7].*)
      log "no public IPv4 found (got '${IP:-none}'); set TURN_PUBLIC_IP and run again"; done_with no-public-ip; return 0;;
  esac

  # 1. The secret
  local SECRET; SECRET="$(envget TURN_SECRET)"
  local CONF_SECRET=""
  if [ -f "$CONF" ]; then CONF_SECRET="$( (cat "$CONF" 2>/dev/null || $SUDO cat "$CONF" 2>/dev/null) | grep -E '^static-auth-secret=' | tail -1 | cut -d= -f2- | tr -d '\r')"; fi
  if [ -z "$SECRET" ] && [ -n "$CONF_SECRET" ]; then SECRET="$CONF_SECRET"; fi
  if [ -z "$SECRET" ]; then SECRET="$(openssl rand -hex 32 2>/dev/null || node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")"; fi
  if [ -z "$SECRET" ]; then log "could not make a secret; skipping"; done_with no-secret; return 0; fi
  envset TURN_SECRET "$SECRET"

  if [ "$DRY" != 1 ] && [ "$(id -u)" != 0 ] && [ -z "$SUDO" ]; then
    log "not root and no passwordless sudo: can't install or configure coturn. TURN_SECRET is in server/.env; run 'sudo bash scripts/turn-setup.sh' once to finish"
    done_with not-root; return 0
  fi

  # 2. coturn
  if [ "$DRY" != 1 ] && ! command -v turnserver >/dev/null 2>&1; then
    log "installing coturn"
    $SUDO env DEBIAN_FRONTEND=noninteractive timeout 300 apt-get install -y -q coturn >/dev/null 2>&1 \
      || { $SUDO timeout 120 apt-get update -q >/dev/null 2>&1 && $SUDO env DEBIAN_FRONTEND=noninteractive timeout 300 apt-get install -y -q coturn >/dev/null 2>&1; } \
      || { log "could not install coturn"; done_with install-failed; return 0; }
  fi
  # Someone else's coturn config with a different secret: leave it alone.
  if [ -f "$CONF" ] && ! grep -qF "$MARK" "$CONF" && [ -n "$CONF_SECRET" ] && [ "$CONF_SECRET" != "$SECRET" ]; then
    log "$CONF has a different static-auth-secret than server/.env; not changing either. Make them match, then run again"; done_with secret-mismatch; return 0
  fi
  if [ -f "$CONF" ] && ! $SUDO grep -qF "$MARK" "$CONF" 2>/dev/null; then $SUDO cp -p "$CONF" "$CONF.before-seewhy" 2>/dev/null || true; fi
  local REALM="${TURN_REALM:-seewhylive.online}"
  umask 077
  $SUDO tee "$CONF" >/dev/null <<EOF
$MARK
listening-port=3478
external-ip=$IP
realm=$REALM
server-name=$REALM
use-auth-secret
static-auth-secret=$SECRET
fingerprint
min-port=50000
max-port=59999
no-cli
no-multicast-peers
no-tlsv1
no-tlsv1_1
stale-nonce=600
total-quota=300
bps-capacity=0
log-file=/var/log/turnserver.log
simple-log
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.0.0.0-192.0.0.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=198.18.0.0-198.19.255.255
denied-peer-ip=224.0.0.0-255.255.255.255
denied-peer-ip=::1
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff
EOF
  # coturn reads its config as the turnserver user on some systems.
  if getent group turnserver >/dev/null 2>&1; then $SUDO chgrp turnserver "$CONF" 2>/dev/null && $SUDO chmod 640 "$CONF"; fi
  log "coturn configured (public IP $IP, relay ports 50000-59999)"
  [ "$DRY" = 1 ] && { log "dry run: stopping before systemctl/ufw"; done_with dry-run; return 0; }

  if [ -f /etc/default/coturn ]; then
    $SUDO sed -i 's/^#\?TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn
    $SUDO grep -q '^TURNSERVER_ENABLED=1' /etc/default/coturn || echo 'TURNSERVER_ENABLED=1' | $SUDO tee -a /etc/default/coturn >/dev/null
  fi
  $SUDO systemctl enable coturn >/dev/null 2>&1 || true
  $SUDO systemctl restart coturn >/dev/null 2>&1 || { log "coturn did not start: check 'journalctl -u coturn -n 50'"; done_with start-failed; return 0; }

  # 3. Firewall
  if command -v ufw >/dev/null 2>&1 && $SUDO ufw status 2>/dev/null | grep -q '^Status: active'; then
    $SUDO ufw allow 3478/tcp >/dev/null; $SUDO ufw allow 3478/udp >/dev/null; $SUDO ufw allow 50000:59999/udp >/dev/null
    log "firewall: opened 3478 tcp/udp and 50000-59999/udp"
  fi

  # 4. Point the app at it, once it's listening
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if { ss -lnu 2>/dev/null || netstat -lnu 2>/dev/null; } | grep -qE '[:.]3478\b' \
       || { ! command -v ss >/dev/null 2>&1 && ! command -v netstat >/dev/null 2>&1 && $SUDO systemctl is-active --quiet coturn; }; then
      envset TURN_URL "turn:$IP:3478"
      log "ok: TURN_URL set; the app picks it up on this reload"
      done_with ok; return 0
    fi
    sleep 1
  done
  log "coturn is not listening on 3478 yet; TURN_URL not set. Check 'journalctl -u coturn -n 50'"
  done_with not-listening
  return 0
}

main "$@"
