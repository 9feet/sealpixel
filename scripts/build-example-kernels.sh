#!/usr/bin/env bash
# Builds every example kernel crate to wasm32 and copies the module next to its
# plugin source. Idempotent: skips when the crate sources are unchanged.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.cargo/bin:$PATH"
for kernel in "$ROOT"/examples/plugins/*/kernel; do
  [ -d "$kernel" ] || continue
  plugin="$(dirname "$kernel")"
  name="$(grep -m1 '^name' "$kernel/Cargo.toml" | sed 's/.*"\(.*\)"/\1/')"
  out="$plugin/src/kernel.wasm"
  hash="$( (cat "$kernel/Cargo.toml"; find "$kernel/src" "$ROOT/crates/sealpixel-kernel" -name '*.rs' -print0 | sort -z | xargs -0 cat; rustc --version) | shasum -a 256 | cut -d' ' -f1)"
  if [ -f "$out" ] && [ -f "$out.hash" ] && [ "$(cat "$out.hash")" = "$hash" ]; then
    echo "$name: up to date"
    continue
  fi
  (cd "$ROOT" && cargo build -p "$name" --release --target wasm32-unknown-unknown --quiet)
  cp "$ROOT/target/wasm32-unknown-unknown/release/${name//-/_}.wasm" "$out"
  echo "$hash" > "$out.hash"
  echo "$name: built $(wc -c < "$out" | tr -d ' ') bytes"
done
