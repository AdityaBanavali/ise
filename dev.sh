#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="${1:-next}"

if [ "$MODE" = "legacy" ] || [ "$MODE" = "--legacy" ]; then
  if [ ! -d "$ROOT_DIR/backend/.venv" ]; then
    python3 -m venv "$ROOT_DIR/backend/.venv"
    "$ROOT_DIR/backend/.venv/bin/pip" install --upgrade pip
    "$ROOT_DIR/backend/.venv/bin/pip" install -r "$ROOT_DIR/backend/requirements.txt"
  fi

  if [ ! -d "$ROOT_DIR/frontend/node_modules" ]; then
    (cd "$ROOT_DIR/frontend" && npm install)
  fi

  cleanup() {
    trap - INT TERM EXIT
    kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
    wait "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
  }

  trap cleanup INT TERM EXIT

  (
    cd "$ROOT_DIR/backend"
    exec .venv/bin/uvicorn main:app --reload --host 0.0.0.0 --port 8000
  ) &
  BACKEND_PID=$!

  (
    cd "$ROOT_DIR/frontend"
    exec npm run dev -- --host 0.0.0.0
  ) &
  FRONTEND_PID=$!

  wait "$BACKEND_PID" "$FRONTEND_PID"
else
  if [ ! -d "$ROOT_DIR/node_modules" ]; then
    npm install
  fi

  PORT="${PORT:-3000}"
  exec npm run dev -- --hostname 0.0.0.0 --port "$PORT"
fi
