//! Embedding must round-trip in every container and never change pixels.

use sealpixel_core::codec::{self, embedded, Format, OutputOptions};
use sealpixel_core::hash::sha256_hex;
use sealpixel_core::RgbaImage;

fn img() -> RgbaImage {
    let mut data = Vec::new();
    for i in 0..(12 * 9) as u32 {
        data.extend_from_slice(&[
            (i * 5) as u8,
            (i * 9) as u8,
            40,
            if i % 4 == 0 { 128 } else { 255 },
        ]);
    }
    RgbaImage::from_vec(12, 9, data).unwrap()
}

const PAYLOAD: &str = r#"{"index":3,"log":{"ops":[{"id":"a","text":"<ü> & \"q\""}],"version":1}}"#;

#[test]
fn round_trips_in_png_jpeg_and_webp_without_touching_pixels() {
    for format in [Format::Png, Format::Jpeg, Format::Webp] {
        let plain = OutputOptions {
            format,
            ..OutputOptions::png()
        };
        let with = OutputOptions {
            embed: Some(PAYLOAD.to_string()),
            ..plain.clone()
        };
        let a = codec::encode(&img(), &plain).unwrap();
        let b = codec::encode(&img(), &with).unwrap();
        assert_ne!(a, b, "{format:?}: bytes must differ");
        assert_eq!(
            embedded::read(&a).unwrap(),
            None,
            "{format:?}: plain has no payload"
        );
        assert_eq!(
            embedded::read(&b).unwrap().as_deref(),
            Some(PAYLOAD),
            "{format:?}"
        );
        let pa = codec::decode(&a).unwrap().image;
        let pb = codec::decode(&b).unwrap().image;
        assert_eq!(
            sha256_hex(pa.data()),
            sha256_hex(pb.data()),
            "{format:?}: pixels unchanged"
        );
        // Byte stable with embedding too.
        assert_eq!(codec::encode(&img(), &with).unwrap(), b);
    }
}

#[test]
fn oversized_jpeg_payload_is_rejected() {
    let opts = OutputOptions {
        format: Format::Jpeg,
        embed: Some("x".repeat(70_000)),
        ..OutputOptions::png()
    };
    assert_eq!(
        codec::encode(&img(), &opts).unwrap_err().code(),
        "ENCODE_FAILED"
    );
}
