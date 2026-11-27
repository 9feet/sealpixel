#!/usr/bin/env bash
# Builds the Rust kernel to WebAssembly and places it next to the plugin source.
set -euo pipefail
cd "$(dirname "$0")/kernel"
cargo build --release --target wasm32-unknown-unknown
cp "target/wasm32-unknown-unknown/release/__PLUGIN_ID_SNAKE___kernel.wasm" ../src/kernel.wasm
echo "kernel.wasm updated"
