#![no_main]
//! Decoders must never panic on arbitrary bytes. Run nightly:
//! `cargo +nightly fuzz run decode -- -max_total_time=300`
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let _ = sealpixel_core::codec::decode(data);
});
