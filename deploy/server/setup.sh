#!/usr/bin/env bash
# One-time setup: writes deploy/server/.env with your domain and new secrets.
#
#   ./setup.sh gracelinktravel.com                     this server handles HTTPS (ports 80 and 443)
#   ./setup.sh gracelinktravel.com --behind-proxy 8080 a reverse proxy already on the server
#                                                      (like labayak's Caddy) forwards to 127.0.0.1:8080
#   add --test to keep the site out of search engines (a test server)
set -euo pipefail
cd "$(dirname "$0")"

DOMAIN="${1:-}"
if [[ -z "$DOMAIN" || "$DOMAIN" == -* ]]; then
  echo "Usage: ./setup.sh <domain> [--behind-proxy [port]] [--test]"; exit 1
fi
shift
MODE=standalone; PORT=8080; TEST=
while [[ $# -gt 0 ]]; do
  case "$1" in
    --behind-proxy) MODE=proxy; if [[ "${2:-}" =~ ^[0-9]+$ ]]; then PORT="$2"; shift; fi ;;
    --test) TEST=1 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
  shift
done

if [[ -f .env ]]; then
  echo ".env already exists. It holds the encryption key for every partner key saved in the admin,"
  echo "so it is never overwritten. Edit it by hand, or move it away first if you really mean to start over."
  exit 1
fi

rand() { openssl rand -base64 "$1" 2>/dev/null || head -c "$1" /dev/urandom | base64; }
hex() { openssl rand -hex "$1" 2>/dev/null || head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }

if [[ "$MODE" == standalone ]]; then
  COMPOSE="compose.yml:compose.standalone.yml"; ADDRESS="$DOMAIN"; EXTRA=""
else
  COMPOSE="compose.yml:compose.behind-proxy.yml"; ADDRESS=":80"
  EXTRA=$'WEB_PORT='"$PORT"$'\nTRUSTED_PROXIES=private_ranges'
fi
SETUP_TOKEN="$(hex 24)"

umask 077
cat > .env <<ENV
# Written by setup.sh on $(date -u +%Y-%m-%d). Holds secrets: keep it on this server only.
# Back it up somewhere safe: without ENCRYPTION_KEY, partner keys saved in the admin can't be read.
COMPOSE_FILE=$COMPOSE
SITE_ADDRESS=$ADDRESS
$EXTRA
PUBLIC_SITE_URL=https://$DOMAIN
ENVIRONMENT=production
ALLOWED_ORIGINS=
SITE_REBUILD_HOURS=24
SITE_NOINDEX=$TEST
ENCRYPTION_KEY=$(rand 32)
SETUP_TOKEN=$SETUP_TOKEN
IP_HASH_SALT=$(rand 24)
ENV
chmod 600 .env

echo "Wrote $(pwd)/.env ($MODE)."
echo
echo "First-run setup token (also in .env as SETUP_TOKEN): $SETUP_TOKEN"
echo "Use it once at https://$DOMAIN/admin/ to create the super admin."
echo
if [[ "$MODE" == standalone ]]; then
  echo "Next: point DNS for $DOMAIN (A record) at this server, then run ./deploy.sh"
else
  echo "Next: run ./deploy.sh, then add this to the Caddyfile of the proxy already on the server and reload it:"
  echo
  echo "  $DOMAIN {"
  echo "      reverse_proxy 127.0.0.1:$PORT"
  echo "  }"
fi
