#!/usr/bin/env sh
# Builds almond-web to WebAssembly and its JavaScript bindings into web/src/wasm.
# Needs wasm-bindgen-cli at the version in Cargo.lock; wasm-opt is optional.
set -eu
cd "$(dirname "$0")/.."
cargo build -p almond-web --target wasm32-unknown-unknown --profile web
wasm-bindgen --target web --out-dir web/src/wasm \
  target/wasm32-unknown-unknown/web/almond_web.wasm
if command -v wasm-opt >/dev/null; then
  wasm-opt -Oz --enable-bulk-memory --enable-nontrapping-float-to-int \
    -o web/src/wasm/almond_web_bg.wasm web/src/wasm/almond_web_bg.wasm
fi
