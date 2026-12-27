#!/usr/bin/env bash
# After a deploy: warn (never fail) when the server's nginx settings are
# behind the repo. The deploy does not install nginx/nginx.conf, so a change
# to it needs a manual step on the server (see docs/NGINX.md).
#   SITE  the main site (default https://seewhylive.online)
#   CHANGED_NGINX=1 when this push changed nginx/*.conf
set -u
SITE="${SITE:-https://seewhylive.online}"
warn() { echo "::warning title=nginx::$1"; [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "- ⚠ $1" >> "$GITHUB_STEP_SUMMARY"; }
problems=0

if [ "${CHANGED_NGINX:-0}" = 1 ]; then
  warn "This change edits nginx/*.conf. The deploy does not install it: run the steps in docs/NGINX.md on the server."
  problems=1
fi

headers="$(curl -sI -m 15 "$SITE/" 2>/dev/null | tr -d '\r' | tr 'A-Z' 'a-z')"
if [ -z "$headers" ]; then
  warn "Could not reach $SITE to check its headers."
  exit 0
fi
for h in strict-transport-security x-frame-options x-content-type-options referrer-policy content-security-policy; do
  if ! printf '%s\n' "$headers" | grep -q "^$h:"; then
    warn "$SITE/ is sent without $h: the server's nginx.conf is behind the repo (docs/NGINX.md)."
    problems=1
  fi
done
[ "$problems" = 0 ] && echo "✓ $SITE sends its security headers"
exit 0
