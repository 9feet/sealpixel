//! JPEG: decode with `zune-jpeg`, encode with `jpeg-encoder`. Both pure Rust.

use std::io::Cursor;

use zune_jpeg::zune_core::colorspace::ColorSpace;
use zune_jpeg::zune_core::options::DecoderOptions;
use zune_jpeg::JpegDecoder;

use super::{ChromaSubsampling, OutputOptions, RawDecode};
use crate::{Error, Result, RgbaImage};

/// Decodes the frame and reads the ICC profile from the APP2 segments.
pub fn decode(bytes: &[u8]) -> Result<RawDecode> {
    let options = DecoderOptions::default()
        .jpeg_set_out_colorspace(ColorSpace::RGBA)
        .set_strict_mode(false);
    // zune-jpeg 0.5 reads through `Read + Seek`, and a slice only reads.
    let mut decoder = JpegDecoder::new_with_options(Cursor::new(bytes), options);
    // Headers first, so the frame is never decoded for dimensions the core
    // rejects anyway. zune-jpeg already refuses sides above 2^14 by default,
    // which is why the fuzzer only ever reached this through PNG, but the
    // check belongs here too rather than resting on another crate's default.
    decoder
        .decode_headers()
        .map_err(|e| Error::Decode(e.to_string()))?;
    let (width, height) = decoder
        .dimensions()
        .ok_or_else(|| Error::Decode("missing dimensions".into()))?;
    RgbaImage::check_dims(width as u32, height as u32)?;
    let pixels = decoder.decode().map_err(|e| Error::Decode(e.to_string()))?;
    // zune-jpeg joins the `ICC_PROFILE` APP2 segments in sequence order and
    // returns the bare profile. Empty means the file declared none.
    let icc = decoder.icc_profile().filter(|p| !p.is_empty());
    Ok(RawDecode {
        image: RgbaImage::from_vec(width as u32, height as u32, pixels)?,
        icc,
    })
}

/// Encodes as baseline or progressive JPEG. Alpha is flattened onto
/// `options.background` because JPEG has no alpha channel. `icc` is split
/// into `ICC_PROFILE` APP2 segments as the ICC specification describes.
pub fn encode(img: &RgbaImage, options: &OutputOptions, icc: Option<&[u8]>) -> Result<Vec<u8>> {
    let rgb = flatten(img, options.background);
    let quality = quality_percent(options.quality);
    let mut out = Vec::new();
    let mut encoder = jpeg_encoder::Encoder::new(&mut out, quality);
    encoder.set_progressive(options.progressive);
    encoder.set_sampling_factor(match options.chroma_subsampling {
        ChromaSubsampling::C420 => jpeg_encoder::SamplingFactor::F_2_2,
        ChromaSubsampling::C444 => jpeg_encoder::SamplingFactor::F_1_1,
    });
    if let Some(icc) = icc {
        encoder
            .add_icc_profile(icc)
            .map_err(|e| Error::Encode(e.to_string()))?;
    }
    if let Some(text) = options.embed.as_deref() {
        let mut segment = super::embedded::XMP_HEADER.to_vec();
        segment.extend_from_slice(super::embedded::xmp_packet(text).as_bytes());
        if segment.len() > super::embedded::JPEG_APP1_MAX {
            return Err(Error::Encode(format!(
                "embedded payload of {} bytes exceeds the JPEG APP1 limit of {}",
                segment.len(),
                super::embedded::JPEG_APP1_MAX
            )));
        }
        encoder
            .add_app_segment(1, segment)
            .map_err(|e| Error::Encode(e.to_string()))?;
    }
    encoder
        .encode(
            &rgb,
            img.width() as u16,
            img.height() as u16,
            jpeg_encoder::ColorType::Rgb,
        )
        .map_err(|e| Error::Encode(e.to_string()))?;
    Ok(out)
}

/// Maps 0.0..=1.0 to 1..=100 with round-half-up in integer arithmetic.
pub(crate) fn quality_percent(quality: f32) -> u8 {
    let clamped = if quality.is_nan() {
        0.9
    } else {
        quality.clamp(0.0, 1.0)
    };
    let scaled = (clamped * 1000.0) as u32; // 0..=1000, exact for our inputs
    ((scaled + 5) / 10).clamp(1, 100) as u8
}

/// Composites straight-alpha RGBA onto an opaque background, integer math only.
pub(crate) fn flatten(img: &RgbaImage, background: [u8; 3]) -> Vec<u8> {
    let mut rgb = Vec::with_capacity((img.width() as usize) * (img.height() as usize) * 3);
    for px in img.data().as_chunks::<4>().0 {
        let a = px[3] as u32;
        if a == 255 {
            rgb.extend_from_slice(&px[..3]);
            continue;
        }
        for c in 0..3 {
            let fg = px[c] as u32;
            let bg = background[c] as u32;
            // (fg*a + bg*(255-a)) / 255 with rounding.
            let v = (fg * a + bg * (255 - a) + 127) / 255;
            rgb.push(v as u8);
        }
    }
    rgb
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::codec::Format;

    #[test]
    fn quality_mapping_is_stable() {
        assert_eq!(quality_percent(0.0), 1);
        assert_eq!(quality_percent(0.9), 90);
        assert_eq!(quality_percent(0.855), 86);
        assert_eq!(quality_percent(1.0), 100);
        assert_eq!(quality_percent(f32::NAN), 90);
    }

    #[test]
    fn flatten_blends_onto_background() {
        let img = RgbaImage::from_vec(1, 1, vec![255, 0, 0, 128]).unwrap();
        assert_eq!(flatten(&img, [255, 255, 255]), vec![255, 127, 127]);
        assert_eq!(flatten(&img, [0, 0, 0]), vec![128, 0, 0]);
    }

    #[test]
    fn round_trip_is_close_and_byte_stable() {
        let mut data = Vec::new();
        for y in 0..16u32 {
            for x in 0..16u32 {
                data.extend_from_slice(&[(x * 16) as u8, (y * 16) as u8, 100, 255]);
            }
        }
        let img = RgbaImage::from_vec(16, 16, data).unwrap();
        let opts = OutputOptions {
            format: Format::Jpeg,
            quality: 0.95,
            ..OutputOptions::png()
        };
        let a = encode(&img, &opts, None).unwrap();
        let b = encode(&img, &opts, None).unwrap();
        assert_eq!(a, b);
        assert_eq!(Format::sniff(&a), Some(Format::Jpeg));
        let back = decode(&a).unwrap().image;
        assert_eq!((back.width(), back.height()), (16, 16));
        let max_diff = back
            .data()
            .as_chunks::<4>()
            .0
            .iter()
            .zip(img.data().as_chunks::<4>().0)
            .flat_map(|(p, q)| (0..3).map(move |c| (p[c] as i32 - q[c] as i32).abs()))
            .max()
            .unwrap();
        assert!(max_diff <= 24, "max channel diff {max_diff}");
    }
}
