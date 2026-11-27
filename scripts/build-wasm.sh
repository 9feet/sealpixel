#!/usr/bin/env bash
# Builds a wasm-bindgen crate into a package's src/generated with wasm-pack and
# wasm-opt, with fixed flags so every binary of this repository is built the
# same way. By default the core: crates/sealpixel-wasm into packages/wasm.
# Idempotent: skips the build when the inputs hash matches .build-hash.
# Usage: scripts/build-wasm.sh [--dev] [--force] [--crate <dir>] [--package <dir>] [--name <out-name>]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.cargo/bin:$PATH"
CRATE="crates/sealpixel-wasm"
PACKAGE="packages/wasm"
NAME="sealpixel_core"
PROFILE="release"
FORCE=0
needs_value() {
  if [ "$#" -lt 2 ]; then
    echo "$1 needs a value" >&2
    exit 2
  fi
}
while [ $# -gt 0 ]; do
  case "$1" in
    --dev) PROFILE="dev" ;;
    --force) FORCE=1 ;;
    --crate) needs_value "$@"; CRATE="$2"; shift ;;
    --package) needs_value "$@"; PACKAGE="$2"; shift ;;
    --name) needs_value "$@"; NAME="$2"; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done
# The core wasm crate wraps crates/sealpixel-core, so its sources are inputs too.
EXTRA_INPUTS=""
if [ "$CRATE" = "crates/sealpixel-wasm" ]; then
  EXTRA_INPUTS="$ROOT/crates/sealpixel-core"
fi
OUT="$ROOT/$PACKAGE/src/generated"
LABEL="$(basename "$PACKAGE")"

for tool in cargo wasm-pack wasm-opt; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "error: $tool is not installed. Run 'pnpm setup'." >&2
    exit 1
  fi
done

hash_inputs() {
  {
    echo "profile=$PROFILE"
    echo "wasm-opt=$(wasm-opt --version)"
    echo "rustc=$(rustc --version)"
    cat "$ROOT/Cargo.toml" "$ROOT/Cargo.lock" "$ROOT/rust-toolchain.toml" "$ROOT/.cargo/config.toml"
    # shellcheck disable=SC2086
    find "$ROOT/$CRATE" $EXTRA_INPUTS -type f \( -name '*.rs' -o -name 'Cargo.toml' \) -print0 \
      | sort -z | xargs -0 cat
  } | shasum -a 256 | cut -d' ' -f1
}

INPUT_HASH="$(hash_inputs)"
if [ "$FORCE" = 0 ] && [ -f "$OUT/.build-hash" ] && [ "$(cat "$OUT/.build-hash")" = "$INPUT_HASH" ] && [ -f "$OUT/${NAME}_bg.wasm" ]; then
  echo "$LABEL: up to date ($PROFILE, ${INPUT_HASH:0:12})"
  exit 0
fi

echo "$LABEL: building ($PROFILE)"
rm -rf "$OUT"
mkdir -p "$OUT"
(
  cd "$ROOT/$CRATE"
  wasm-pack build --target web --"$PROFILE" --out-dir "$OUT" --out-name "$NAME" --no-pack
)

if [ "$PROFILE" = "release" ]; then
  # Fixed optimisation flags. simd128 comes from .cargo/config.toml. Never add
  # relaxed-simd here: it is not bit-reproducible across engines.
  wasm-opt -O3 --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --strip-debug --strip-producers -o "$OUT/${NAME}_bg.wasm.opt" "$OUT/${NAME}_bg.wasm"
  mv "$OUT/${NAME}_bg.wasm.opt" "$OUT/${NAME}_bg.wasm"
fi

rm -f "$OUT/.gitignore" "$OUT/README.md" "$OUT/LICENSE.md"
echo "$INPUT_HASH" > "$OUT/.build-hash"
SIZE=$(wc -c < "$OUT/${NAME}_bg.wasm" | tr -d ' ')
BR=$(brotli -c -q 11 "$OUT/${NAME}_bg.wasm" 2>/dev/null | wc -c | tr -d ' ' || echo "n/a")
echo "$LABEL: built ${NAME}_bg.wasm ($SIZE bytes raw, $BR bytes brotli)"
