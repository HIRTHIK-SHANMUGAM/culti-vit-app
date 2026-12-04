#!/usr/bin/env bash
# One-step launcher: installs dependencies if needed, starts FibreFlow and prints the link.
set -e
cd "$(dirname "$0")"
if [ ! -d node_modules ]; then echo "Installing dependencies (first run only)…"; npm install; fi
PORT="${PORT:-3000}"
echo
echo "FibreFlow will be available at:  http://localhost:${PORT}"
echo "Sign in:  admin@fibreflow.demo  /  fibreflow-demo"
echo
(sleep 6; (command -v xdg-open >/dev/null && xdg-open "http://localhost:${PORT}") || (command -v open >/dev/null && open "http://localhost:${PORT}") || true) &
npm run dev -- -p "${PORT}"
