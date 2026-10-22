#!/usr/bin/env bash
# Jalankan web "جامع السنة النبوية" (butuh Node.js 22+ / node:sqlite).
set -e
cd "$(dirname "$0")"
PORT="${PORT:-8080}"
echo "Membuka http://127.0.0.1:${PORT}"
exec node server.js
