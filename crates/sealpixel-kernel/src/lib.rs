//! Sealpixel kernel ABI for third-party WebAssembly kernels.
//!
//! A kernel module exports:
//!
//! - `sealpixel_alloc(len: u32) -> u32` and `sealpixel_free(ptr: u32, len: u32)`
//! - `sealpixel_run(img_ptr, width, height, params_ptr, params_len) -> i32`
//!   which transforms the RGBA8 buffer **in place** and returns 0 on success
//!   or a positive error code.
//! - `sealpixel_kernel_abi() -> u32`, the ABI version (1).
//!
//! Kernels never change dimensions in ABI v1. Deterministic behaviour is the
//! author's responsibility: no randomness, no time, integer math or `libm`.
//!
//! ```ignore
//! use sealpixel_kernel::{sealpixel_kernel, Image};
//!
//! fn invert(img: &mut Image<'_>, _params: &str) -> Result<(), u32> {
//!     for px in img.pixels_mut() { px[0] = 255 - px[0]; px[1] = 255 - px[1]; px[2] = 255 - px[2]; }
//!     Ok(())
//! }
//! sealpixel_kernel!(invert);
//! ```

#![no_std]
extern crate alloc;

use alloc::vec::Vec;

pub const ABI_VERSION: u32 = 1;

/// Mutable view over an RGBA8 buffer.
pub struct Image<'a> {
    pub width: u32,
    pub height: u32,
    pub data: &'a mut [u8],
}

impl Image<'_> {
    pub fn pixels_mut(&mut self) -> impl Iterator<Item = &mut [u8; 4]> {
        self.data.as_chunks_mut::<4>().0.iter_mut()
    }

    pub fn pixel_mut(&mut self, x: u32, y: u32) -> &mut [u8] {
        let i = ((y * self.width + x) * 4) as usize;
        &mut self.data[i..i + 4]
    }
}

/// Parses JSON parameters with serde.
#[cfg(feature = "json")]
pub fn params<'a, T: serde::Deserialize<'a>>(json: &'a str) -> Result<T, u32> {
    serde_json::from_str(json).map_err(|_| ERR_PARAMS)
}

/// Error codes returned by `sealpixel_run`.
pub const ERR_PARAMS: u32 = 1;
pub const ERR_KERNEL: u32 = 2;

#[doc(hidden)]
pub fn __alloc(len: u32) -> u32 {
    let mut v: Vec<u8> = Vec::with_capacity(len as usize);
    let ptr = v.as_mut_ptr();
    core::mem::forget(v);
    ptr as u32
}

#[doc(hidden)]
pub unsafe fn __free(ptr: u32, len: u32) {
    if ptr != 0 && len != 0 {
        drop(Vec::from_raw_parts(ptr as *mut u8, 0, len as usize));
    }
}

/// Exports the ABI for `$run: fn(&mut Image<'_>, &str) -> Result<(), u32>`.
#[macro_export]
macro_rules! sealpixel_kernel {
    ($run:path) => {
        #[no_mangle]
        pub extern "C" fn sealpixel_kernel_abi() -> u32 {
            $crate::ABI_VERSION
        }

        #[no_mangle]
        pub extern "C" fn sealpixel_alloc(len: u32) -> u32 {
            $crate::__alloc(len)
        }

        #[no_mangle]
        pub unsafe extern "C" fn sealpixel_free(ptr: u32, len: u32) {
            $crate::__free(ptr, len)
        }

        #[no_mangle]
        pub unsafe extern "C" fn sealpixel_run(
            img_ptr: u32,
            width: u32,
            height: u32,
            params_ptr: u32,
            params_len: u32,
        ) -> i32 {
            let len = (width as usize) * (height as usize) * 4;
            let data = core::slice::from_raw_parts_mut(img_ptr as *mut u8, len);
            let params_bytes =
                core::slice::from_raw_parts(params_ptr as *const u8, params_len as usize);
            let Ok(params) = core::str::from_utf8(params_bytes) else {
                return $crate::ERR_PARAMS as i32;
            };
            let mut img = $crate::Image {
                width,
                height,
                data,
            };
            match $run(&mut img, params) {
                Ok(()) => 0,
                Err(code) => code as i32,
            }
        }
    };
}
