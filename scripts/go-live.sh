#!/usr/bin/env bash
# SeeWhy LIVE — guided go-live for the VPS.
#
# Run it ON THE SERVER, as the user that runs pm2:
#     cd /opt/seewhy && git fetch origin main && git reset --hard origin/main
#     bash scripts/go-live.sh
#
# What it does, asking before each change:
#   1. backs up server/.env
#   2. makes a new DEPLOY_TOKEN and shows it once, on your screen only, to
#      paste into GitHub (Settings → Secrets → Actions → DEPLOY_TOKEN)
#   3. connects the database: asks for the Supabase connection string,
#      tests it, saves it only if it works
#   4. checks Supabase keys, Stripe keys (warns on a live key), the public IP
#      for video, and Node 22
#   5. lists optional features that are still off (TURN, email, AI, …)
#   6. pulls main, builds, reloads the server, and checks /api/health
#
# Nothing you type is echoed or printed back, apart from the new deploy token.
# Safe to run again: existing working values are kept unless you choose to
# replace them.

set -u
DIR="${SEEWHY_DIR:-/opt/seewhy}"
ENV_FILE="$DIR/server/.env"
HEALTH_URL="${HEALTH_URL:-https://api.seewhylive.online/api/health}"

bold() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
bad()  { printf '  \033[31m✘\033[0m %s\n' "$*"; }
ask()  { local a; read -r -p "  $1 [y/N] " a; [[ "$a" =~ ^[Yy] ]]; }
secret_in() { local v; read -r -s -p "  $1: " v; echo >&2; printf '%s' "$v"; }

[ -f "$ENV_FILE" ] || { bad "Can't find $ENV_FILE. Set SEEWHY_DIR=/path/to/repo and run again."; exit 1; }

# Read one value from .env without printing it.
get_env() {
  awk -v k="$1" 'BEGIN{FS="="} $0 !~ /^[[:space:]]*#/ && $1==k { sub(/^[^=]*=/, ""); v=$0 } END{ print v }' "$ENV_FILE" \
    | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}
# Set one value in .env (replace the line, or add it). The value travels in
# the environment, never on a command line.
set_env() {
  local val="$2"
  case "$val" in
    *\'*) val="\"$val\"";;                       # has ' → double quotes
    *[[:space:]#\"]*) val="'$val'";;               # spaces, # or " → single quotes (literal)
  esac
  K="$1" V="$val" awk 'BEGIN{done=0} $0 ~ "^"ENVIRON["K"]"=" { if (!done) print ENVIRON["K"]"="ENVIRON["V"]; done=1; next } { print } END{ if (!done) print ENVIRON["K"]"="ENVIRON["V"] }' "$ENV_FILE" > "$ENV_FILE.tmp" \
    && cat "$ENV_FILE.tmp" > "$ENV_FILE" && rm -f "$ENV_FILE.tmp"
}
has_env() { [ -n "$(get_env "$1")" ]; }

bold "SeeWhy LIVE go-live — $ENV_FILE"
BACKUP="$ENV_FILE.backup-$(date +%Y%m%d-%H%M%S)"
cp -p "$ENV_FILE" "$BACKUP" && chmod 600 "$BACKUP" && ok "Backup saved: $BACKUP"
chmod 600 "$ENV_FILE" 2>/dev/null

# ── 1. Deploy token ──────────────────────────────────────────────────────────
bold "1/6  Deploy password (lets GitHub update this server)"
echo "  Every deploy so far was refused because GitHub's DEPLOY_TOKEN doesn't match this server's."
if ask "Make a new one now?"; then
  TOKEN="$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  set_env DEPLOY_TOKEN "$TOKEN"
  ok "Saved to .env"
  echo
  echo "  Copy this value (shown once, only here):"
  echo
  printf '      %s\n' "$TOKEN"
  echo
  echo "  Then on GitHub: repo → Settings → Secrets and variables → Actions →"
  echo "  DEPLOY_TOKEN → Update → paste → Update secret."
  read -r -p "  Press Enter when that's done… " _
  clear 2>/dev/null || true
  unset TOKEN
else
  has_env DEPLOY_TOKEN && ok "Keeping the current DEPLOY_TOKEN" || warn "No DEPLOY_TOKEN set: GitHub can't deploy"
fi

# ── 2. Database ──────────────────────────────────────────────────────────────
bold "2/6  Database connection"
test_db() {
  DBURL="$1" NODE_PATH="$DIR/server/node_modules" node -e '
    const { Client } = require("pg");
    const c = new Client({ connectionString: process.env.DBURL, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000 });
    c.connect().then(() => c.query("select count(*) from users")).then(r => { console.log("users:" + r.rows[0].count); return c.end(); })
      .catch(e => { console.log("ERR " + (e.code || "") + " " + String(e.message).replace(/postgres(ql)?:\/\/\S+/g, "<url>")); process.exit(1); });' 2>/dev/null
}
CUR_DB="$(get_env SUPABASE_DB_URL)"
DB_OK=0
if [ -n "$CUR_DB" ]; then
  if R="$(test_db "$CUR_DB")"; then ok "The current SUPABASE_DB_URL works ($R)"; DB_OK=1
  else warn "The current SUPABASE_DB_URL doesn't connect: $R"; fi
else
  warn "SUPABASE_DB_URL is not set — sign-in, accounts and the new features need it"
fi
unset CUR_DB
if [ "$DB_OK" = 0 ]; then
  echo "  In Supabase: project → Connect → Session pooler → copy the string."
  echo "  Put your database password where it says [YOUR-PASSWORD]."
  echo "  (Forgot it? Project Settings → Database → Reset database password."
  echo "   Choose letters and numbers only: symbols like @ # / ? break the string.)"
  for try in 1 2 3; do
    NEW_DB="$(secret_in "Paste the full connection string (hidden; Enter to skip)")"
    [ -z "$NEW_DB" ] && { warn "Skipped"; break; }
    case "$NEW_DB" in *YOUR-PASSWORD*) bad "It still says [YOUR-PASSWORD] — put the real password in."; continue;; esac
    if R="$(test_db "$NEW_DB")"; then set_env SUPABASE_DB_URL "$NEW_DB"; ok "Connected ($R) and saved"; DB_OK=1; break
    else bad "That didn't connect: $R"; fi
  done
  unset NEW_DB
fi

# ── 3. Required keys ─────────────────────────────────────────────────────────
bold "3/6  Required keys"
need_key() { # name, where to find it
  if has_env "$1"; then ok "$1 is set"; return; fi
  warn "$1 is missing — $2"
  local v; v="$(secret_in "Paste $1 (hidden; Enter to skip)")"
  if [ -n "$v" ]; then set_env "$1" "$v"; ok "$1 saved"; fi
}
need_key SUPABASE_URL "Supabase → Project Settings → API → Project URL"
has_env SUPABASE_ANON_KEY || has_env SUPABASE_KEY || need_key SUPABASE_ANON_KEY "Supabase → Project Settings → API → anon public key"
has_env SUPABASE_ANON_KEY && ok "SUPABASE_ANON_KEY is set"
need_key SUPABASE_SERVICE_ROLE_KEY "Supabase → Project Settings → API → service_role key"
for k in JWT_SECRET VAULT_SECRET ENCRYPTION_KEY RTMP_CALLBACK_SECRET; do
  if has_env "$k"; then ok "$k is set"
  elif ask "$k is missing. Generate a random one?"; then set_env "$k" "$(openssl rand -hex 32)"; ok "$k generated"
  fi
done

SK="$(get_env STRIPE_SECRET_KEY)"
case "$SK" in
  sk_live_*|rk_live_*) bad "STRIPE_SECRET_KEY is a LIVE key. Your live key was exposed earlier: roll it in Stripe, and use a test key (sk_test_…) until then."
     if ask "Replace it with a test key now?"; then v="$(secret_in "Paste the sk_test_ key (hidden)")"; [ -n "$v" ] && set_env STRIPE_SECRET_KEY "$v" && ok "Saved"; fi;;
  sk_test_*|rk_test_*) ok "STRIPE_SECRET_KEY is a test key";;
  "") need_key STRIPE_SECRET_KEY "Stripe (Test mode) → Developers → API keys → Secret key";;
  *) warn "STRIPE_SECRET_KEY doesn't look like a Stripe key";;
esac
unset SK
if has_env STRIPE_WEBHOOK_SECRET; then ok "STRIPE_WEBHOOK_SECRET is set"
else
  warn "STRIPE_WEBHOOK_SECRET is missing. In Stripe → Developers → Webhooks → Add endpoint:"
  echo "      URL:    https://api.seewhylive.online/api/stripe/webhook"
  echo "      Events: checkout.session.completed (+ payment_intent.succeeded, customer.subscription.*)"
  need_key STRIPE_WEBHOOK_SECRET "the endpoint's Signing secret (whsec_…)"
fi

# ── 4. Video and Node ────────────────────────────────────────────────────────
bold "4/6  Live video and Node"
IP="$(curl -fsS --max-time 6 https://api.ipify.org 2>/dev/null || true)"
CUR_IP="$(get_env MEDIASOUP_ANNOUNCED_IP)"
if [ -n "$CUR_IP" ]; then
  [ -n "$IP" ] && [ "$CUR_IP" != "$IP" ] && warn "MEDIASOUP_ANNOUNCED_IP is $CUR_IP but this server's public IP looks like $IP" || ok "MEDIASOUP_ANNOUNCED_IP is set ($CUR_IP)"
elif [ -n "$IP" ] && ask "MEDIASOUP_ANNOUNCED_IP is missing. Set it to $IP (this server's public IP)?"; then
  set_env MEDIASOUP_ANNOUNCED_IP "$IP"; ok "Saved"
else warn "MEDIASOUP_ANNOUNCED_IP is missing — viewers outside this server can't get video"; fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -ge 22 ]; then ok "Node $(node -v)"
else bad "Node $(node -v 2>/dev/null) — needs 22. Install: curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt-get install -y nodejs"; fi

# ── 5. Optional features ─────────────────────────────────────────────────────
bold "5/6  Optional features (each works once its keys are in .env)"
opt() { local name="$1"; shift; local miss=(); for k in "$@"; do has_env "$k" || miss+=("$k"); done
  if [ ${#miss[@]} = 0 ]; then ok "$name"; else warn "$name — off (add: ${miss[*]})"; fi; }
opt "TURN relay (guests on strict networks)" TURN_URL TURN_SECRET
opt "Email (alerts, receipts)" RESEND_API_KEY
if has_env OPENROUTER_API_KEY || has_env ANTHROPIC_API_KEY; then ok "AI assistant"; else warn "AI assistant — off (add: OPENROUTER_API_KEY or ANTHROPIC_API_KEY)"; fi
opt "Discord supporter roles" DISCORD_CLIENT_ID DISCORD_CLIENT_SECRET DISCORD_BOT_TOKEN
opt "Push notifications" VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_EMAIL
opt "OBS / RTMP public address" RTMP_PUBLIC_HOST
echo "  To add any of these later: nano $ENV_FILE, then: pm2 reload seewhy-server --update-env"

# ── 6. Update and restart ────────────────────────────────────────────────────
bold "6/6  Put the latest version live"
if [ "${SKIP_DEPLOY:-0}" = 1 ]; then warn "SKIP_DEPLOY=1 — not updating"; exit 0; fi
if ask "Pull the latest main, build, and restart now (about 2–4 minutes)?"; then
  ( set -e
    cd "$DIR" && git fetch origin main && git reset --hard origin/main
    cd "$DIR/server" && npm install --omit=dev --silent
    cd "$DIR/frontend" && npm install --silent && npm run build
    pm2 reload seewhy-server --update-env && pm2 save --force
  ) && ok "Updated and restarted" || { bad "The update stopped with an error (see above). Your .env backup: $BACKUP"; exit 1; }
  echo "  Waiting for the server…"; sleep 8
  H="$(curl -fsS --max-time 10 "$HEALTH_URL" 2>/dev/null || true)"
  if [ -z "$H" ]; then bad "No answer from $HEALTH_URL yet. Check: pm2 logs seewhy-server --lines 50"
  else
    C="$(printf '%s' "$H" | sed -n 's/.*"commit":"\([0-9a-f]\{7\}\).*/\1/p')"
    L="$(git -C "$DIR" rev-parse --short=7 HEAD)"
    [ "$C" = "$L" ] && ok "Running the latest version ($C)" || warn "Server reports $C, latest is $L"
    printf '%s' "$H" | grep -q '"postgres":true' && ok "Database connected" || bad "Database not connected — check step 2, then: pm2 logs seewhy-server --lines 50"
  fi
fi

bold "Done"
echo "  • Next pushes to main deploy by themselves if you updated DEPLOY_TOKEN in GitHub."
echo "  • Sign in as admin → Admin dashboard → Server setup checklist shows what's still off."
