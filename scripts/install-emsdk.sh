#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EMSDK_DIR="${EMSDK_DIR:-$ROOT/.deps/emsdk}"
# Pinned: Emscripten 6.0.2 dropped `mainScriptUrlOrBlob` from INCOMING_MODULE_JS_API, which
# templates/pikafish.js needs so pthread workers can find the core from inside a worker
# (without it the threaded core never answers `readyok`). Raising the pin needs another way
# to pass the core URL (e.g. -sEXPORT_ES6) and a browser `readyok` check.
EMSDK_VERSION="${EMSDK_VERSION:-6.0.1}"

mkdir -p "$ROOT/.deps"

if [ ! -d "$EMSDK_DIR/.git" ]; then
  git clone https://github.com/emscripten-core/emsdk.git "$EMSDK_DIR"
fi

cd "$EMSDK_DIR"
./emsdk install "$EMSDK_VERSION"
./emsdk activate "$EMSDK_VERSION"

echo "Installed emsdk at $EMSDK_DIR"
echo "Use: source \"$EMSDK_DIR/emsdk_env.sh\""

