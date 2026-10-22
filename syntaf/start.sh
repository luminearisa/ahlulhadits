#!/usr/bin/env bash
#
# Syntaf launcher — starts the Laravel API and the Vite/React frontend.
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
API="$ROOT/api"
APP="$ROOT/app"
API_PORT="${API_PORT:-8090}"
APP_PORT="${APP_PORT:-5173}"
HOST="${HOST:-0.0.0.0}"
CORPUS="${CORPUS_DB_PATH:-$ROOT/../web/data/islami.db}"

if [ ! -f "$CORPUS" ]; then
  echo "!! Corpus database not found: $CORPUS"
  echo "   Set CORPUS_DB_PATH to the decoded islami.db (see ../web/data/islami.db)."
  exit 1
fi

echo "==> Preparing API"
cd "$API"
if [ ! -f .env ]; then cp .env.example .env; fi
php artisan key:generate --ansi >/dev/null 2>&1 || true
if ! grep -q '^CORPUS_DB_PATH=' .env; then
  echo "CORPUS_DB_PATH=$CORPUS" >> .env
fi
php artisan config:clear >/dev/null 2>&1 || true
php artisan migrate --force

cleanup() { kill 0 2>/dev/null || true; }
trap cleanup EXIT INT TERM

echo "==> Starting Laravel API on http://$HOST:$API_PORT"
php artisan serve --host="$HOST" --port="$API_PORT" &

echo "==> Starting React app on http://$HOST:$APP_PORT"
cd "$APP"
SYNTAF_HOST="$HOST" SYNTAF_API="http://127.0.0.1:$API_PORT" npm run dev -- --host "$HOST" --port "$APP_PORT" &

# Prefer the first IPv4 address reported for the machine.
LAN_IP="$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^[0-9]+\.' | grep -vE '^127\.' | head -n1)"
cat <<EOF

  Syntaf is starting:
    API (local) : http://127.0.0.1:$API_PORT
    App (local) : http://127.0.0.1:$APP_PORT
${LAN_IP:+    App (LAN)   : http://$LAN_IP:$APP_PORT}

  Open the App URL in your browser (LAN URL from another device).
  Press Ctrl+C to stop.

EOF

wait
