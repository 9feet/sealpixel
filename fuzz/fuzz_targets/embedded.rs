#![no_main]
//! The header scan for an embedded edit log must never panic on arbitrary bytes.
use libfuzzer_sys::fuzz_target;
use sealpixel_core::codec::embedded;

fuzz_target!(|data: &[u8]| {
    let _ = embedded::read(data);
});
