#!/usr/bin/env bash
set -euo pipefail

# Always run from the folder containing this script
cd "$(dirname "$0")"

# Include common local Node.js install locations
export PATH="$HOME/.local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:/usr/local/bin:$PATH"

PORT="${PORT:-8765}"

echo "========================================"
echo "  Skyward Ace — Launcher"
echo "========================================"

if command -v node >/dev/null 2>&1; then
  NODE_VER="$(node -v)"
  echo "Node.js found: $NODE_VER"
  echo "Starting HTTP + WebSocket multiplayer server on port $PORT..."
  echo "(Press Ctrl+C to stop)"
  echo ""
  PORT="$PORT" exec node server.js
else
  echo "ERROR: Node.js is not installed or not in PATH."
  echo ""
  echo "Install Node.js:"
  echo "  Ubuntu/Debian: sudo apt update && sudo apt install -y nodejs"
  echo "  macOS (brew):  brew install node"
  echo "  Official site: https://nodejs.org/"
  echo ""
  if command -v python3 >/dev/null 2>&1; then
    echo "Fallback: starting single-player Python server (no multiplayer)..."
    echo "  Local: http://127.0.0.1:$PORT/"
    echo "(Press Ctrl+C to stop)"
    exec python3 -m http.server "$PORT" --bind 0.0.0.0
  fi
  exit 1
fi
