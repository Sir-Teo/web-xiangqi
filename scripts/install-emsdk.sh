#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EMSDK_DIR="${EMSDK_DIR:-$ROOT/.deps/emsdk}"
# Pinned so a cached core and a fresh build agree. Since 6.0.2 the default
# INCOMING_MODULE_JS_API leaves out `mainScriptUrlOrBlob` and `wasmBinary`, which
# templates/pikafish.js passes (pthread workers find the core by the first; the second
# hands over the fetched wasm); templates/emscripten/wasm-makefile.mk lists them again, and
# scripts/test-engine-contract.cjs fails a core that ignores them. Raise the pin with
# `npm run verify` and the engine browser suites.
EMSDK_VERSION="${EMSDK_VERSION:-7.0.5}"

mkdir -p "$ROOT/.deps"

if [ ! -d "$EMSDK_DIR/.git" ]; then
  git clone https://github.com/emscripten-core/emsdk.git "$EMSDK_DIR"
fi

cd "$EMSDK_DIR"
./emsdk install "$EMSDK_VERSION"
./emsdk activate "$EMSDK_VERSION"

echo "Installed emsdk at $EMSDK_DIR"
echo "Use: source \"$EMSDK_DIR/emsdk_env.sh\""

