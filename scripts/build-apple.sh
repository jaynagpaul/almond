#!/usr/bin/env bash
# Builds the Rust core for Apple platforms and packages it for Swift:
#   apple/AlmondKit/AlmondFFI.xcframework           static library + C headers
#   apple/AlmondKit/Sources/AlmondKit/Generated/    UniFFI Swift bindings
# Runs on macOS with Xcode. Override the slices with ALMOND_APPLE_TARGETS;
# aarch64-apple-darwin is always built because the bindings are read from it.
set -euo pipefail
cd "$(dirname "$0")/.."

targets=${ALMOND_APPLE_TARGETS:-aarch64-apple-ios aarch64-apple-ios-sim aarch64-apple-darwin}
case " $targets " in
  *" aarch64-apple-darwin "*) ;;
  *) targets="$targets aarch64-apple-darwin" ;;
esac

# Match the app's deployment targets so the bundled SQLite links cleanly.
export IPHONEOS_DEPLOYMENT_TARGET=17.0
export MACOSX_DEPLOYMENT_TARGET=14.0

# shellcheck disable=SC2086
rustup target add $targets
build_args=()
for t in $targets; do build_args+=(--target "$t"); done
cargo build --release -p almond-ffi --lib "${build_args[@]}"

kit=apple/AlmondKit
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT

cargo run -q --release --target aarch64-apple-darwin -p almond-ffi --bin uniffi-bindgen -- \
  generate --library target/aarch64-apple-darwin/release/libalmond_ffi.dylib \
  --language swift --out-dir "$out"

# One header directory holds both crates' C modules.
mkdir -p "$out/include"
mv "$out"/*.h "$out/include/"
for m in "$out"/*.modulemap; do cat "$m"; echo; done > "$out/include/module.modulemap"

rm -rf "$kit/Sources/AlmondKit/Generated" "$kit/AlmondFFI.xcframework"
mkdir -p "$kit/Sources/AlmondKit/Generated"
mv "$out"/*.swift "$kit/Sources/AlmondKit/Generated/"

xcf_args=()
for t in $targets; do
  xcf_args+=(-library "target/$t/release/libalmond_ffi.a" -headers "$out/include")
done
xcodebuild -create-xcframework "${xcf_args[@]}" -output "$kit/AlmondFFI.xcframework"
