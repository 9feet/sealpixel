# Decode crash reproducers

Inputs that made a decoder abort or panic. Each one is a regression test in the
codec it broke, so they stay in the tree rather than only in a fuzzer's corpus,
which is per-run and expires with the CI artifact.

| File | Found | Broke |
|---|---|---|
| `png-huge-ihdr.bin` | nightly cargo-fuzz, 2026-09-16 | `codec::png::decode` sized its output buffer from an IHDR declaring 65280 x 4294956032 pixels and asked the allocator for about 280 TB. Fixed by checking the header dimensions before allocating |

They double as fuzzer seeds:

    cargo +nightly fuzz run decode fixtures/decode-crashes
