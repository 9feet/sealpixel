//! WebP via `image-webp`: lossy and lossless decode, lossless encode.
//! Lossy encoding needs libwebp and is tracked as risk R3.

use std::io::Cursor;

use super::RawDecode;
use crate::{Error, Result, RgbaImage};

/// Decodes the frame and reads the `ICCP` chunk of an extended-format file.
pub fn decode(bytes: &[u8]) -> Result<RawDecode> {
    let mut decoder = image_webp::WebPDecoder::new(Cursor::new(bytes))
        .map_err(|e| Error::Decode(e.to_string()))?;
    let (width, height) = decoder.dimensions();
    let icc = decoder
        .icc_profile()
        .map_err(|e| Error::Decode(e.to_string()))?
        .filter(|p| !p.is_empty());
    // Same reasoning as in the PNG decoder: these come from the file. The
    // check also keeps the multiplication below inside a 32-bit `usize`.
    RgbaImage::check_dims(width, height)?;
    let has_alpha = decoder.has_alpha();
    let channels = if has_alpha { 4 } else { 3 };
    let mut buf = super::alloc_zeroed((width as usize) * (height as usize) * channels)?;
    decoder
        .read_image(&mut buf)
        .map_err(|e| Error::Decode(e.to_string()))?;
    let rgba = if has_alpha {
        buf
    } else {
        let mut out = Vec::with_capacity(buf.len() / 3 * 4);
        for px in buf.as_chunks::<3>().0 {
            out.extend_from_slice(px);
            out.push(255);
        }
        out
    };
    Ok(RawDecode {
        image: RgbaImage::from_vec(width, height, rgba)?,
        icc,
    })
}

/// Lossless WebP. Quality is ignored. `icc` goes into an `ICCP` chunk, which
/// makes the file extended format (`VP8X`), as an XMP chunk does.
pub fn encode(img: &RgbaImage, embed: Option<&str>, icc: Option<&[u8]>) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    let mut encoder = image_webp::WebPEncoder::new(&mut out);
    if let Some(text) = embed {
        encoder.set_xmp_metadata(super::embedded::xmp_packet(text).into_bytes());
    }
    if let Some(icc) = icc {
        encoder.set_icc_profile(icc.to_vec());
    }
    encoder
        .encode(
            img.data(),
            img.width(),
            img.height(),
            image_webp::ColorType::Rgba8,
        )
        .map_err(|e| Error::Encode(e.to_string()))?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::codec::Format;

    #[test]
    fn lossless_round_trip() {
        let mut data = Vec::new();
        for i in 0..64u32 {
            data.extend_from_slice(&[
                (i * 4) as u8,
                255 - (i * 4) as u8,
                7,
                if i % 3 == 0 { 255 } else { 90 },
            ]);
        }
        let img = RgbaImage::from_vec(8, 8, data).unwrap();
        let bytes = encode(&img, None, None).unwrap();
        assert_eq!(Format::sniff(&bytes), Some(Format::Webp));
        assert_eq!(encode(&img, None, None).unwrap(), bytes);
        let back = decode(&bytes).unwrap();
        assert_eq!(back.image, img);
        assert_eq!(back.icc, None);
    }
}
