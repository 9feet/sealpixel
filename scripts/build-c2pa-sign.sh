#!/usr/bin/env bash
# Builds crates/sealpixel-c2pa-sign into packages/c2pa-sign/src/generated: the
# core's build script, pointed at the signing crate, so both binaries are
# built with the same flags.
# Usage: scripts/build-c2pa-sign.sh [--dev] [--force]
set -euo pipefail
exec "$(dirname "${BASH_SOURCE[0]}")/build-wasm.sh" --crate crates/sealpixel-c2pa-sign --package packages/c2pa-sign --name sealpixel_c2pa_sign "$@"
