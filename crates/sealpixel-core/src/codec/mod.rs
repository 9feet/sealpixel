//! Image codecs. Every codec is pure Rust with fixed parameters so that the
//! encoded bytes are identical on every runtime.
//!
//! What survives a render, per container: an RGB ICC profile is read at
//! decode and written back at encode, unchanged, because the pixels are never
//! colour managed and keep their meaning only with their profile. A Gray or
//! CMYK profile describes channels the decoder has already converted, so it
//! is dropped, as is a profile above [`MAX_ICC_BYTES`]. Everything else in
//! the source is dropped: EXIF (its orientation is applied to the pixels, so
//! the output is upright and carries no orientation tag), XMP, IPTC and any
//! C2PA manifest. A manifest signs the pixels it was made for and would be a
//! broken binding over rendered ones; the host's signer reads the original
//! itself if it wants to chain it. The encoder sees the rendered pixels and
//! the output options only, so nothing can leak through by accident.

use serde::{Deserialize, Serialize};

use crate::image::Orientation;
use crate::{Error, Result, RgbaImage};

pub mod embedded;
pub mod exif;
#[cfg(feature = "codec-jpeg")]
pub mod jpeg;
#[cfg(feature = "codec-png")]
pub mod png;
#[cfg(feature = "codec-webp")]
pub mod webp;

/// Allocates a zeroed pixel buffer without aborting when the allocation fails.
///
/// `vec![0u8; n]` aborts the process when the allocator says no, which on
/// wasm32 and its 32-bit address space is reachable well inside the dimensions
/// this crate accepts. Callers validate the header dimensions first with
/// [`RgbaImage::check_dims`]; this is the second line, for the case where the
/// dimensions are legal but the memory is not there.
pub(crate) fn alloc_zeroed(len: usize) -> Result<Vec<u8>> {
    let mut buf = Vec::new();
    buf.try_reserve_exact(len).map_err(|_| {
        Error::Decode(format!(
            "could not allocate {len} bytes for the pixel buffer"
        ))
    })?;
    buf.resize(len, 0);
    Ok(buf)
}

/// Output container format.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "output.ts"))]
#[serde(rename_all = "lowercase")]
pub enum Format {
    Png,
    Jpeg,
    Webp,
}

impl Format {
    pub fn mime_type(self) -> &'static str {
        match self {
            Format::Png => "image/png",
            Format::Jpeg => "image/jpeg",
            Format::Webp => "image/webp",
        }
    }

    pub fn extension(self) -> &'static str {
        match self {
            Format::Png => "png",
            Format::Jpeg => "jpg",
            Format::Webp => "webp",
        }
    }

    /// Detects the container from the first bytes.
    pub fn sniff(bytes: &[u8]) -> Option<Format> {
        if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]) {
            Some(Format::Png)
        } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
            Some(Format::Jpeg)
        } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
            Some(Format::Webp)
        } else {
            None
        }
    }
}

/// JPEG chroma subsampling.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "output.ts"))]
pub enum ChromaSubsampling {
    #[serde(rename = "4:2:0")]
    C420,
    #[serde(rename = "4:4:4")]
    C444,
}

/// Encoder parameters. Mirrors `RenderOptions.output` on the TypeScript side.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "output.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OutputOptions {
    pub format: Format,
    /// 0.0..=1.0, lossy formats only. Ignored by PNG and lossless WebP.
    #[serde(default = "OutputOptions::default_quality")]
    #[cfg_attr(feature = "ts", ts(as = "Option<f32>", optional))]
    pub quality: f32,
    /// JPEG only.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub progressive: bool,
    /// JPEG only.
    #[serde(default = "OutputOptions::default_subsampling")]
    #[cfg_attr(feature = "ts", ts(as = "Option<ChromaSubsampling>", optional))]
    pub chroma_subsampling: ChromaSubsampling,
    /// WebP only. V1 always encodes lossless; `false` is accepted and treated as lossless.
    #[serde(default = "OutputOptions::default_lossless")]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub lossless: bool,
    /// Opaque colour alpha is flattened onto for formats without alpha (JPEG).
    #[serde(default = "OutputOptions::default_background")]
    #[cfg_attr(feature = "ts", ts(as = "Option<[u8; 3]>", optional))]
    pub background: [u8; 3],
    /// UTF-8 text stored in the container's metadata (PNG iTXt, JPEG XMP,
    /// WebP XMP). Sealpixel stores the canonical edit log here. Pixels are unaffected.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub embed: Option<String>,
}

impl OutputOptions {
    fn default_quality() -> f32 {
        0.9
    }
    fn default_subsampling() -> ChromaSubsampling {
        ChromaSubsampling::C420
    }
    fn default_lossless() -> bool {
        true
    }
    fn default_background() -> [u8; 3] {
        [255, 255, 255]
    }

    /// Options for `format` with the defaults that deserialising
    /// `{"format": ...}` applies, as every runtime does when the caller gives
    /// only a format.
    pub fn for_format(format: Format) -> Self {
        Self {
            format,
            quality: Self::default_quality(),
            progressive: false,
            chroma_subsampling: Self::default_subsampling(),
            lossless: Self::default_lossless(),
            background: Self::default_background(),
            embed: None,
        }
    }

    pub fn png() -> Self {
        Self {
            format: Format::Png,
            quality: 1.0,
            progressive: false,
            chroma_subsampling: ChromaSubsampling::C420,
            lossless: true,
            background: [255, 255, 255],
            embed: None,
        }
    }

    pub fn from_json(json: &str) -> Result<Self> {
        serde_json::from_str(json).map_err(|e| Error::Encode(e.to_string()))
    }
}

/// Largest ICC profile carried to the output. Display and working-space RGB
/// profiles are a few kilobytes, and the largest printer profiles stay under
/// this. The cap keeps a hostile `iCCP` or `ICCP` payload from travelling
/// through every copy on its way to the output, and stays well under the
/// JPEG encoder's own limit of 255 `APP2` segments.
pub const MAX_ICC_BYTES: usize = 4 * 1024 * 1024;

/// Whether `profile` describes RGB data and may follow the RGBA pixels the
/// core produces. Checked on the ICC header: at least 128 bytes, the `acsp`
/// signature, and `RGB ` as the data colour space. A Gray or CMYK profile
/// would make a PNG invalid and mislead a colour-managed viewer of a JPEG.
fn describes_rgb(profile: &[u8]) -> bool {
    profile.len() >= 128
        && profile.len() <= MAX_ICC_BYTES
        && &profile[36..40] == b"acsp"
        && &profile[16..20] == b"RGB "
}

/// Decoded image plus the container it came from.
#[derive(Debug)]
pub struct Decoded {
    pub image: RgbaImage,
    pub format: Format,
    /// Orientation that was read from EXIF and already applied to `image`.
    pub orientation: Orientation,
    /// RGB ICC profile embedded in the container, as stored. `encode_with`
    /// writes it into the output so the rendered pixels keep their colour
    /// meaning. `None` when the container has none, or one the core does not
    /// carry (see [`MAX_ICC_BYTES`]).
    pub icc: Option<Vec<u8>>,
}

/// Pixels and the ICC profile one container codec read.
#[derive(Debug)]
pub struct RawDecode {
    pub image: RgbaImage,
    pub icc: Option<Vec<u8>>,
}

/// Decodes any supported container into RGBA8 with EXIF orientation applied.
pub fn decode(bytes: &[u8]) -> Result<Decoded> {
    let format =
        Format::sniff(bytes).ok_or_else(|| Error::UnsupportedFormat("unknown container".into()))?;
    let raw = decode_raw(bytes, format)?;
    let orientation = exif::read_orientation(bytes);
    Ok(Decoded {
        image: raw.image.apply_orientation(orientation),
        format,
        orientation,
        icc: raw.icc.filter(|p| describes_rgb(p)),
    })
}

fn decode_raw(bytes: &[u8], format: Format) -> Result<RawDecode> {
    match format {
        #[cfg(feature = "codec-png")]
        Format::Png => png::decode(bytes),
        #[cfg(feature = "codec-jpeg")]
        Format::Jpeg => jpeg::decode(bytes),
        #[cfg(feature = "codec-webp")]
        Format::Webp => webp::decode(bytes),
        #[allow(unreachable_patterns)]
        other => Err(Error::UnsupportedFormat(format!(
            "{} decoding is not enabled in this build",
            other.mime_type()
        ))),
    }
}

/// Encodes RGBA8 into the requested container, with no ICC profile.
pub fn encode(img: &RgbaImage, options: &OutputOptions) -> Result<Vec<u8>> {
    encode_with(img, options, None)
}

/// Encodes RGBA8 into the requested container and embeds `icc`, normally the
/// profile `decode` read from the source, unchanged. A profile that does not
/// describe RGB data, or one above [`MAX_ICC_BYTES`], is dropped here as well,
/// whatever path it came in on, so no output ever carries one.
pub fn encode_with(
    img: &RgbaImage,
    options: &OutputOptions,
    icc: Option<&[u8]>,
) -> Result<Vec<u8>> {
    let icc = icc.filter(|p| describes_rgb(p));
    match options.format {
        #[cfg(feature = "codec-png")]
        Format::Png => png::encode(img, options.embed.as_deref(), icc),
        #[cfg(feature = "codec-jpeg")]
        Format::Jpeg => jpeg::encode(img, options, icc),
        #[cfg(feature = "codec-webp")]
        Format::Webp => webp::encode(img, options.embed.as_deref(), icc),
        #[allow(unreachable_patterns)]
        other => Err(Error::UnsupportedFormat(format!(
            "{} encoding is not enabled in this build",
            other.mime_type()
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn options_json_defaults() {
        let o = OutputOptions::from_json(r#"{"format":"jpeg"}"#).unwrap();
        assert_eq!(o.quality, 0.9);
        assert_eq!(o.chroma_subsampling, ChromaSubsampling::C420);
        assert_eq!(o.background, [255, 255, 255]);
        let o = OutputOptions::from_json(
            r#"{"format":"jpeg","quality":0.5,"progressive":true,"chromaSubsampling":"4:4:4","background":[0,0,0]}"#,
        )
        .unwrap();
        assert!(o.progressive);
        assert_eq!(o.chroma_subsampling, ChromaSubsampling::C444);
        assert!(OutputOptions::from_json(r#"{"format":"gif"}"#).is_err());
        assert!(OutputOptions::from_json(r#"{"format":"png","bogus":1}"#).is_err());
    }

    /// A profile with a valid ICC header for `space` and stand-in tag data.
    /// No codec validates more than the bytes; the core reads the header.
    fn profile(space: &[u8; 4], len: usize) -> Vec<u8> {
        let mut p = vec![0u8; 128];
        p[0..4].copy_from_slice(&(len as u32).to_be_bytes());
        p[16..20].copy_from_slice(space);
        p[36..40].copy_from_slice(b"acsp");
        p.resize(len, b'.');
        p
    }

    fn rgb_profile() -> Vec<u8> {
        profile(b"RGB ", 200)
    }

    fn gradient() -> RgbaImage {
        let mut data = Vec::new();
        for y in 0..12u32 {
            for x in 0..16u32 {
                data.extend_from_slice(&[(x * 16) as u8, (y * 20) as u8, 90, 255]);
            }
        }
        RgbaImage::from_vec(16, 12, data).unwrap()
    }

    /// Exact pixels for the lossless containers; JPEG only keeps the size.
    fn assert_pixels(actual: &RgbaImage, expected: &RgbaImage, format: Format, what: &str) {
        if format == Format::Jpeg {
            assert_eq!(
                (actual.width(), actual.height()),
                (expected.width(), expected.height()),
                "{what}"
            );
        } else {
            assert_eq!(actual, expected, "{what}");
        }
    }

    fn has_window(hay: &[u8], needle: &[u8]) -> bool {
        hay.windows(needle.len()).any(|w| w == needle)
    }

    #[test]
    fn the_icc_profile_survives_every_format_change() {
        let img = gradient();
        let icc = rgb_profile();
        for from in [Format::Png, Format::Jpeg, Format::Webp] {
            let source = encode_with(&img, &OutputOptions::for_format(from), Some(&icc)).unwrap();
            let decoded = decode(&source).unwrap();
            assert_eq!(decoded.icc.as_deref(), Some(&icc[..]), "{from:?} decode");
            for to in [Format::Png, Format::Jpeg, Format::Webp] {
                let options = OutputOptions::for_format(to);
                let out = encode_with(&decoded.image, &options, decoded.icc.as_deref()).unwrap();
                assert_eq!(
                    decode(&out).unwrap().icc.as_deref(),
                    Some(&icc[..]),
                    "{from:?} to {to:?}"
                );
                // The profile is carried as metadata, never as a text chunk or
                // mixed into the pixels, and the bytes are stable.
                assert_pixels(&decode(&out).unwrap().image, &decoded.image, to, "pixels");
                assert_eq!(
                    encode_with(&decoded.image, &options, decoded.icc.as_deref()).unwrap(),
                    out,
                    "{from:?} to {to:?}: byte stable"
                );
            }
        }
    }

    #[test]
    fn a_profile_that_does_not_describe_rgb_is_dropped() {
        let img = gradient();
        let mut oversized = profile(b"RGB ", MAX_ICC_BYTES + 1);
        oversized[0..4].copy_from_slice(&0u32.to_be_bytes());
        let cases: [(&str, Vec<u8>); 5] = [
            ("gray", profile(b"GRAY", 200)),
            ("cmyk", profile(b"CMYK", 200)),
            ("no signature", {
                let mut p = rgb_profile();
                p[36..40].copy_from_slice(b"xxxx");
                p
            }),
            ("too short", rgb_profile()[..100].to_vec()),
            ("over the cap", oversized),
        ];
        for (name, bad) in &cases {
            for format in [Format::Png, Format::Jpeg, Format::Webp] {
                let source =
                    encode_with(&img, &OutputOptions::for_format(format), Some(bad)).unwrap();
                let decoded = decode(&source).unwrap();
                assert_eq!(decoded.icc, None, "{name}: {format:?} drops it");
                assert_pixels(&decoded.image, &img, format, name);
            }
        }
        assert_eq!(
            decode(
                &encode_with(
                    &img,
                    &OutputOptions::png(),
                    Some(&profile(b"RGB ", MAX_ICC_BYTES))
                )
                .unwrap()
            )
            .unwrap()
            .icc
            .map(|p| p.len()),
            Some(MAX_ICC_BYTES),
            "the cap is inclusive"
        );
        // The encoder filters too: a profile that never went through decode.
        let out = encode_with(&img, &OutputOptions::png(), Some(&profile(b"GRAY", 200))).unwrap();
        assert!(!has_window(&out, b"iCCP"), "encode drops a gray profile");
    }

    #[test]
    fn a_source_without_a_profile_gives_an_output_without_one() {
        let img = gradient();
        for format in [Format::Png, Format::Jpeg, Format::Webp] {
            let bytes = encode(&img, &OutputOptions::for_format(format)).unwrap();
            assert_eq!(decode(&bytes).unwrap().icc, None, "{format:?}");
            assert!(!has_window(&bytes, b"ICC_PROFILE"));
            assert!(!has_window(&bytes, b"iCCP"));
            assert!(!has_window(&bytes, b"ICCP"));
        }
    }

    /// CRC-32 as PNG specifies it, over the chunk type and its data.
    fn png_crc32(bytes: &[u8]) -> u32 {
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

    /// Inserts a PNG chunk right after IHDR.
    fn png_with_chunk(png: &[u8], kind: &[u8; 4], payload: &[u8]) -> Vec<u8> {
        let ihdr_end = 8 + 4 + 4 + 13 + 4;
        let mut body = kind.to_vec();
        body.extend_from_slice(payload);
        let mut chunk = (payload.len() as u32).to_be_bytes().to_vec();
        chunk.extend_from_slice(&body);
        chunk.extend_from_slice(&png_crc32(&body).to_be_bytes());
        let mut out = png[..ihdr_end].to_vec();
        out.extend_from_slice(&chunk);
        out.extend_from_slice(&png[ihdr_end..]);
        out
    }

    /// Inserts a JPEG APPn segment right after SOI.
    fn jpeg_with_segment(jpeg: &[u8], marker: u8, payload: &[u8]) -> Vec<u8> {
        let mut out = jpeg[..2].to_vec();
        out.extend_from_slice(&[0xff, marker]);
        out.extend_from_slice(&((payload.len() + 2) as u16).to_be_bytes());
        out.extend_from_slice(payload);
        out.extend_from_slice(&jpeg[2..]);
        out
    }

    /// Inserts a RIFF chunk into an extended-format WebP, right after `VP8X`.
    fn webp_with_chunk(webp: &[u8], kind: &[u8; 4], payload: &[u8]) -> Vec<u8> {
        assert_eq!(&webp[12..16], b"VP8X", "needs an extended-format file");
        let vp8x_end = 12 + 8 + 10;
        let mut chunk = kind.to_vec();
        chunk.extend_from_slice(&(payload.len() as u32).to_le_bytes());
        chunk.extend_from_slice(payload);
        if payload.len() % 2 == 1 {
            chunk.push(0);
        }
        let mut out = webp[..vp8x_end].to_vec();
        out.extend_from_slice(&chunk);
        out.extend_from_slice(&webp[vp8x_end..]);
        let riff_size = (out.len() - 8) as u32;
        out[4..8].copy_from_slice(&riff_size.to_le_bytes());
        out
    }

    /// The containers of a C2PA manifest store: a `caBX` chunk in PNG, an
    /// APP11 segment with the JUMBF `JP` signature in JPEG, a `C2PA` chunk
    /// in an extended-format WebP.
    fn png_with_c2pa(png: &[u8], payload: &[u8]) -> Vec<u8> {
        png_with_chunk(png, b"caBX", payload)
    }

    fn jpeg_with_c2pa(jpeg: &[u8], payload: &[u8]) -> Vec<u8> {
        let mut segment = b"JP\x00\x00".to_vec();
        segment.extend_from_slice(payload);
        jpeg_with_segment(jpeg, 0xeb, &segment)
    }

    fn webp_with_c2pa(webp: &[u8], payload: &[u8]) -> Vec<u8> {
        webp_with_chunk(webp, b"C2PA", payload)
    }

    /// XMP, IPTC and the PNG colour chunks are dropped: a caption from the
    /// picture desk, an `sRGB` chunk and a `gAMA` chunk in the source are in
    /// none of the outputs. The host writes editorial metadata after the
    /// render.
    #[test]
    fn xmp_iptc_and_png_colour_chunks_are_dropped() {
        let img = gradient();
        let caption = b"dc:description>Picture desk caption 4711<";
        let mut xmp = b"http://ns.adobe.com/xap/1.0/\x00<x:xmpmeta><rdf:RDF>".to_vec();
        xmp.extend_from_slice(caption);
        xmp.extend_from_slice(b"</rdf:RDF></x:xmpmeta>");
        let mut iptc = b"Photoshop 3.0\x008BIM\x04\x04\x00\x00\x00\x00\x00\x20".to_vec();
        iptc.extend_from_slice(b"\x1c\x02\x78\x00\x1cIPTC caption field 4711.......");
        let jpeg = jpeg_with_segment(
            &jpeg_with_segment(
                &encode(&img, &OutputOptions::for_format(Format::Jpeg)).unwrap(),
                0xe1,
                &xmp,
            ),
            0xed,
            &iptc,
        );
        let mut itxt = b"XML:com.adobe.xmp\x00\x00\x00\x00\x00".to_vec();
        itxt.extend_from_slice(&xmp[29..]);
        let png = png_with_chunk(
            &png_with_chunk(
                &png_with_chunk(
                    &encode(&img, &OutputOptions::png()).unwrap(),
                    b"iTXt",
                    &itxt,
                ),
                b"sRGB",
                &[0],
            ),
            b"gAMA",
            &45455u32.to_be_bytes(),
        );
        let webp = webp_with_chunk(
            &encode_with(
                &img,
                &OutputOptions::for_format(Format::Webp),
                Some(&rgb_profile()),
            )
            .unwrap(),
            b"XMP ",
            &xmp[29..],
        );
        for (format, source) in [
            (Format::Png, png),
            (Format::Jpeg, jpeg),
            (Format::Webp, webp),
        ] {
            let name = format.extension();
            assert!(
                has_window(&source, caption),
                "{name}: the fixture carries the caption"
            );
            let decoded = decode(&source).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert_pixels(&decoded.image, &img, format, "decodes despite the metadata");
            for to in [Format::Png, Format::Jpeg, Format::Webp] {
                let out = encode_with(
                    &decoded.image,
                    &OutputOptions::for_format(to),
                    decoded.icc.as_deref(),
                )
                .unwrap();
                assert!(
                    !has_window(&out, caption),
                    "{name} to {to:?}: caption dropped"
                );
                assert!(
                    !has_window(&out, b"ns.adobe.com/xap"),
                    "{name} to {to:?}: no XMP"
                );
                assert!(!has_window(&out, b"8BIM"), "{name} to {to:?}: no IPTC");
                assert!(
                    !has_window(&out, b"sRGB"),
                    "{name} to {to:?}: no sRGB chunk"
                );
                assert!(
                    !has_window(&out, b"gAMA"),
                    "{name} to {to:?}: no gAMA chunk"
                );
            }
        }
    }

    #[test]
    fn an_incoming_c2pa_manifest_never_reaches_the_output() {
        let img = gradient();
        let payload = b"jumbc2pa manifest store, signed for other pixels";
        let png = png_with_c2pa(&encode(&img, &OutputOptions::png()).unwrap(), payload);
        let jpeg = jpeg_with_c2pa(
            &encode(&img, &OutputOptions::for_format(Format::Jpeg)).unwrap(),
            payload,
        );
        let webp = webp_with_c2pa(
            &encode_with(
                &img,
                &OutputOptions::for_format(Format::Webp),
                Some(&rgb_profile()),
            )
            .unwrap(),
            payload,
        );
        for (name, source) in [("png", png), ("jpeg", jpeg), ("webp", webp)] {
            assert!(
                has_window(&source, payload),
                "{name}: the fixture carries the manifest"
            );
            let decoded = decode(&source).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert_eq!(
                decoded.image.width(),
                16,
                "{name}: decodes despite the manifest"
            );
            for to in [Format::Png, Format::Jpeg, Format::Webp] {
                let out = encode_with(
                    &decoded.image,
                    &OutputOptions::for_format(to),
                    decoded.icc.as_deref(),
                )
                .unwrap();
                assert!(
                    !has_window(&out, payload),
                    "{name} to {to:?}: manifest removed"
                );
                assert!(!has_window(&out, b"caBX"), "{name} to {to:?}");
                assert!(!has_window(&out, b"C2PA"), "{name} to {to:?}");
                assert!(!has_window(&out, b"\xff\xebJP"), "{name} to {to:?}");
            }
        }
    }

    /// The fixture is 120 x 80 pixels stored with EXIF orientation 6, so a
    /// viewer shows it as 80 x 120.
    const ROTATED: &[u8] = include_bytes!("../../../../fixtures/images/landscape-120x80-exif6.jpg");

    #[test]
    fn the_output_is_upright_and_carries_no_exif() {
        let decoded = decode(ROTATED).unwrap();
        assert_eq!(decoded.orientation as u8, 6);
        assert_eq!((decoded.image.width(), decoded.image.height()), (80, 120));
        for to in [Format::Png, Format::Jpeg, Format::Webp] {
            let out = encode(&decoded.image, &OutputOptions::for_format(to)).unwrap();
            assert!(
                !has_window(&out, b"Exif\x00\x00"),
                "{to:?}: no EXIF segment"
            );
            assert!(!has_window(&out, b"eXIf"), "{to:?}: no EXIF chunk");
            assert!(!has_window(&out, b"EXIF"), "{to:?}: no EXIF chunk");
            let again = decode(&out).unwrap();
            assert_eq!(again.orientation, Orientation::Normal, "{to:?}");
            assert_eq!(
                (again.image.width(), again.image.height()),
                (80, 120),
                "{to:?}"
            );
        }
    }

    #[test]
    fn for_format_matches_the_json_defaults() {
        for (format, name) in [
            (Format::Png, "png"),
            (Format::Jpeg, "jpeg"),
            (Format::Webp, "webp"),
        ] {
            let json = format!(r#"{{"format":"{name}"}}"#);
            assert_eq!(
                OutputOptions::for_format(format),
                OutputOptions::from_json(&json).unwrap()
            );
        }
    }
}
