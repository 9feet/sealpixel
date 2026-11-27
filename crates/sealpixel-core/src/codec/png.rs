//! PNG via the pure-Rust `png` crate (flate through `miniz_oxide`).
//! Encoder parameters are fixed so output bytes are stable across runtimes.

use std::borrow::Cow;
use std::io::Cursor;

use super::RawDecode;
use crate::{Error, Result, RgbaImage};

/// Decodes the frame and reads the `iCCP` profile, inflated.
pub fn decode(bytes: &[u8]) -> Result<RawDecode> {
    let mut decoder = png::Decoder::new(Cursor::new(bytes));
    // Expand palettes and low bit depths, strip 16-bit down to 8, always RGBA.
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder
        .read_info()
        .map_err(|e| Error::Decode(e.to_string()))?;
    // The IHDR is attacker-controlled and `output_buffer_size()` is computed
    // straight from it, so the dimensions are checked before a single byte is
    // allocated from them.
    let (header_width, header_height) = {
        let info = reader.info();
        (info.width, info.height)
    };
    RgbaImage::check_dims(header_width, header_height)?;
    // `None` means the frame does not fit the address space. The dimension
    // check above rules that out, so this is belt and braces.
    let size = reader.output_buffer_size().ok_or(Error::TooLarge {
        width: header_width,
        height: header_height,
    })?;
    let mut buf = super::alloc_zeroed(size)?;
    let icc = reader
        .info()
        .icc_profile
        .as_ref()
        .filter(|p| !p.is_empty())
        .map(|p| p.to_vec());
    let info = reader
        .next_frame(&mut buf)
        .map_err(|e| Error::Decode(e.to_string()))?;
    buf.truncate(info.buffer_size());
    let (width, height) = (info.width, info.height);
    let rgba = match info.color_type {
        png::ColorType::Rgba => buf,
        png::ColorType::Rgb => expand(&buf, 3, |px, out| {
            out.extend_from_slice(px);
            out.push(255);
        }),
        png::ColorType::Grayscale => expand(&buf, 1, |px, out| {
            out.extend_from_slice(&[px[0], px[0], px[0], 255]);
        }),
        png::ColorType::GrayscaleAlpha => expand(&buf, 2, |px, out| {
            out.extend_from_slice(&[px[0], px[0], px[0], px[1]]);
        }),
        png::ColorType::Indexed => {
            return Err(Error::Decode("indexed PNG was not expanded".into()))
        }
    };
    Ok(RawDecode {
        image: RgbaImage::from_vec(width, height, rgba)?,
        icc,
    })
}

fn expand(buf: &[u8], stride: usize, f: impl Fn(&[u8], &mut Vec<u8>)) -> Vec<u8> {
    let mut out = Vec::with_capacity(buf.len() / stride * 4);
    for px in buf.chunks_exact(stride) {
        f(px, &mut out);
    }
    out
}

/// `icc` goes into an `iCCP` chunk. The `png` crate deflates it at flate2's
/// default level, not at the pinned image level, so the two move apart if the
/// pinned level ever changes; today both are 6. A byte-stability test on a
/// profiled PNG guards the output.
pub fn encode(img: &RgbaImage, embed: Option<&str>, icc: Option<&[u8]>) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    {
        let mut info = png::Info::with_size(img.width(), img.height());
        info.icc_profile = icc.map(Cow::Borrowed);
        let mut encoder =
            png::Encoder::with_info(&mut out, info).map_err(|e| Error::Encode(e.to_string()))?;
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        // Fixed parameters: never change without a plan version bump. Level 6
        // is flate2's default, which `png` 0.17 called `Compression::Default`;
        // it is pinned as a number because the crate says the meaning of its
        // named levels may move between releases. Paeth on every row.
        encoder.set_deflate_compression(png::DeflateCompression::Level(6));
        encoder.set_filter(png::Filter::Paeth);
        if let Some(text) = embed {
            encoder
                .add_itxt_chunk(super::embedded::PNG_KEYWORD.to_string(), text.to_string())
                .map_err(|e| Error::Encode(e.to_string()))?;
        }
        let mut writer = encoder
            .write_header()
            .map_err(|e| Error::Encode(e.to_string()))?;
        writer
            .write_image_data(img.data())
            .map_err(|e| Error::Encode(e.to_string()))?;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hash::sha256_hex;

    /// The 815-byte file the nightly fuzzer found. Its IHDR declares
    /// 65280 x 4294956032 pixels, and `output_buffer_size()` turned those into
    /// a request for 280 TB: the sanitizer reported 0xfeffd8280000, which is
    /// exactly width * height for a one-byte-per-pixel grayscale buffer.
    const FUZZER_FIND: &[u8] =
        include_bytes!("../../../../fixtures/decode-crashes/png-huge-ihdr.bin");

    /// CRC-32 as PNG specifies it, over the chunk type and its data.
    fn crc32(bytes: &[u8]) -> u32 {
        let mut crc = 0xffff_ffff_u32;
        for &b in bytes {
            crc ^= u32::from(b);
            for _ in 0..8 {
                crc = if crc & 1 != 0 {
                    (crc >> 1) ^ 0xedb8_8320
                } else {
                    crc >> 1
                };
            }
        }
        !crc
    }

    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut body = kind.to_vec();
        body.extend_from_slice(data);
        let mut out = (data.len() as u32).to_be_bytes().to_vec();
        out.extend_from_slice(&body);
        out.extend_from_slice(&crc32(&body).to_be_bytes());
        out
    }

    /// A well-formed PNG header declaring `width` x `height` and nothing else.
    /// Built rather than taken from the fuzzer's file because that one happens
    /// to carry a broken IHDR checksum, so the currently pinned `png` version
    /// rejects it before the allocation — which is luck, not protection, and
    /// would silently stop testing this if the crate's checksum handling moved.
    fn header(width: u32, height: u32) -> Vec<u8> {
        let mut ihdr = width.to_be_bytes().to_vec();
        ihdr.extend_from_slice(&height.to_be_bytes());
        ihdr.extend_from_slice(&[8, 0, 0, 0, 0]); // 8-bit grayscale, no interlace
        let mut out = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
        out.extend_from_slice(&chunk(b"IHDR", &ihdr));
        out.extend_from_slice(&chunk(b"IDAT", &[]));
        out
    }

    #[test]
    fn refuses_a_header_that_would_allocate_everything() {
        let err = decode(&header(65280, 4_294_956_032)).expect_err("must not decode");
        assert_eq!(err.code(), "TOO_LARGE", "unexpected error: {err}");
    }

    #[test]
    fn refuses_an_area_over_the_limit_with_legal_sides() {
        // 65535 x 65535 passes the side check and would still be 17 GiB.
        let err = decode(&header(65_535, 65_535)).expect_err("must not decode");
        assert_eq!(err.code(), "TOO_LARGE", "unexpected error: {err}");
    }

    #[test]
    fn the_fuzzer_find_is_rejected_without_aborting() {
        // Whatever the reason, it must come back as an error and not take the
        // process with it. This is the regression the nightly job was catching.
        assert!(decode(FUZZER_FIND).is_err());
    }

    fn gradient(w: u32, h: u32) -> RgbaImage {
        let mut data = Vec::with_capacity((w * h * 4) as usize);
        for y in 0..h {
            for x in 0..w {
                data.extend_from_slice(&[
                    (x * 255 / w.max(1)) as u8,
                    (y * 255 / h.max(1)) as u8,
                    128,
                    if (x + y) % 2 == 0 { 255 } else { 64 },
                ]);
            }
        }
        RgbaImage::from_vec(w, h, data).unwrap()
    }

    #[test]
    fn round_trip_is_lossless() {
        let img = gradient(17, 9);
        let bytes = encode(&img, None, None).unwrap();
        let back = decode(&bytes).unwrap();
        assert_eq!(back.image, img);
        assert_eq!(back.icc, None);
    }

    #[test]
    fn encoding_is_byte_stable() {
        let img = gradient(32, 32);
        let a = encode(&img, None, None).unwrap();
        let b = encode(&img, None, None).unwrap();
        assert_eq!(sha256_hex(&a), sha256_hex(&b));
    }
}
