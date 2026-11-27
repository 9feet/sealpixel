//! Embedding a text payload (the edit log) in the exported container without
//! touching pixels, and reading it back with a header scan (no decode).
//!
//! - PNG: `iTXt` chunk, keyword `sealpixel:editlog`, UTF-8.
//! - JPEG: APP1 XMP packet with a `sealpixel:editLog` attribute.
//! - WebP: `XMP ` chunk in the RIFF container.

use crate::{Error, Result};

pub const PNG_KEYWORD: &str = "sealpixel:editlog";
/// Keyword written by releases before the rename (Pincel). Read, never written.
pub const PNG_KEYWORD_LEGACY: &str = "pincel:editlog";
const XMP_ATTR: &str = "sealpixel:editLog=\"";
/// Attribute written by releases before the rename (Pincel). Read, never written.
const XMP_ATTR_LEGACY: &str = "pincel:editLog=\"";
pub const XMP_HEADER: &[u8] = b"http://ns.adobe.com/xap/1.0/\0";
pub const XMP_NS: &str = "https://sealpixel.dev/ns/1.0/";
/// APP1 payload limit: 65535 minus the 2 length bytes.
pub const JPEG_APP1_MAX: usize = 65_533;

/// Minimal XMP packet carrying the payload as an attribute.
pub fn xmp_packet(payload: &str) -> String {
    format!(
        concat!(
            "<?xpacket begin=\"\u{FEFF}\" id=\"W5M0MpCehiHzreSzNTczkc9d\"?>",
            "<x:xmpmeta xmlns:x=\"adobe:ns:meta/\">",
            "<rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">",
            "<rdf:Description rdf:about=\"\" xmlns:sealpixel=\"{ns}\" sealpixel:editLog=\"{value}\"/>",
            "</rdf:RDF></x:xmpmeta><?xpacket end=\"w\"?>"
        ),
        ns = XMP_NS,
        value = xml_escape(payload)
    )
}

pub fn xml_escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(c),
        }
    }
    out
}

pub fn xml_unescape(text: &str) -> String {
    text.replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
}

/// Extracts the `sealpixel:editLog` attribute value from an XMP packet. Files
/// written before the rename carry `pincel:editLog` and still read back.
pub fn payload_from_xmp(xmp: &str) -> Option<String> {
    let (start, attr) = match xmp.find(XMP_ATTR) {
        Some(i) => (i, XMP_ATTR),
        None => (xmp.find(XMP_ATTR_LEGACY)?, XMP_ATTR_LEGACY),
    };
    let start = start + attr.len();
    let end = xmp[start..].find('"')? + start;
    Some(xml_unescape(&xmp[start..end]))
}

/// Reads the embedded payload from PNG, JPEG or WebP bytes without decoding pixels.
pub fn read(bytes: &[u8]) -> Result<Option<String>> {
    match super::Format::sniff(bytes) {
        Some(super::Format::Png) => Ok(read_png(bytes)),
        Some(super::Format::Jpeg) => Ok(read_jpeg(bytes)),
        Some(super::Format::Webp) => Ok(read_webp(bytes)),
        None => Err(Error::UnsupportedFormat("unknown container".into())),
    }
}

fn read_png(bytes: &[u8]) -> Option<String> {
    let mut pos: usize = 8;
    while let Some(header) = bytes.get(pos..pos.checked_add(8)?) {
        let len = u32::from_be_bytes(header[..4].try_into().ok()?) as usize;
        let kind = &header[4..];
        let data_start = pos + 8;
        let data_end = data_start.checked_add(len)?;
        let data = bytes.get(data_start..data_end)?;
        if kind == b"iTXt" {
            let nul = data.iter().position(|&b| b == 0)?;
            let keyword = &data[..nul];
            if keyword == PNG_KEYWORD.as_bytes() || keyword == PNG_KEYWORD_LEGACY.as_bytes() {
                // keyword \0 compression_flag compression_method language \0 translated \0 text
                let mut i = nul + 1;
                let compressed = data.get(i)? != &0;
                i = i.checked_add(2)?;
                let lang_end = i + data.get(i..)?.iter().position(|&b| b == 0)?;
                i = lang_end + 1;
                let trans_end = i + data.get(i..)?.iter().position(|&b| b == 0)?;
                i = trans_end + 1;
                if compressed {
                    return None;
                }
                return String::from_utf8(data.get(i..)?.to_vec()).ok();
            }
        }
        if kind == b"IEND" {
            return None;
        }
        pos = data_end.checked_add(4)?; // skip CRC
    }
    None
}

fn read_jpeg(bytes: &[u8]) -> Option<String> {
    let mut pos: usize = 2;
    while let Some(&[ff, marker, len_hi, len_lo]) = bytes.get(pos..pos.checked_add(4)?) {
        if ff != 0xff {
            return None;
        }
        if marker == 0xda || marker == 0xd9 {
            return None; // start of scan / end of image: no more headers
        }
        // The length field counts its own 2 bytes, so a value below 2 is malformed.
        let len = (u16::from_be_bytes([len_hi, len_lo]) as usize).checked_sub(2)?;
        let seg_start = pos + 4;
        let seg_end = seg_start.checked_add(len)?;
        let segment = bytes.get(seg_start..seg_end)?;
        if marker == 0xe1 {
            if let Some(xmp) = segment.strip_prefix(XMP_HEADER) {
                let xmp = core::str::from_utf8(xmp).ok()?;
                if let Some(p) = payload_from_xmp(xmp) {
                    return Some(p);
                }
            }
        }
        pos = seg_end;
    }
    None
}

fn read_webp(bytes: &[u8]) -> Option<String> {
    let mut pos: usize = 12;
    while let Some(header) = bytes.get(pos..pos.checked_add(8)?) {
        let kind = &header[..4];
        let len = u32::from_le_bytes(header[4..].try_into().ok()?) as usize;
        let start = pos + 8;
        let end = start.checked_add(len)?;
        let data = bytes.get(start..end)?;
        if kind == b"XMP " {
            let xmp = core::str::from_utf8(data).ok()?;
            return payload_from_xmp(xmp);
        }
        pos = end.checked_add(len & 1)?; // chunks are padded to even sizes
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn xmp_round_trips_special_characters() {
        let payload = r#"{"a":"<b> & \"c\" 'd'","ü":1}"#;
        let xmp = xmp_packet(payload);
        assert_eq!(payload_from_xmp(&xmp).unwrap(), payload);
    }
}

#[cfg(test)]
mod legacy_tests {
    use super::*;

    fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut out = (data.len() as u32).to_be_bytes().to_vec();
        out.extend_from_slice(kind);
        out.extend_from_slice(data);
        out.extend_from_slice(&[0, 0, 0, 0]); // CRC is not checked by the header scan
        out
    }

    fn png_with_itxt(keyword: &str, text: &str) -> Vec<u8> {
        let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
        bytes.extend(chunk(b"IHDR", &[0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]));
        let mut itxt = keyword.as_bytes().to_vec();
        itxt.extend_from_slice(&[0, 0, 0, 0, 0]); // nul, uncompressed, method, empty lang, empty translation
        itxt.extend_from_slice(text.as_bytes());
        bytes.extend(chunk(b"iTXt", &itxt));
        bytes.extend(chunk(b"IEND", &[]));
        bytes
    }

    #[test]
    fn png_reads_the_legacy_keyword() {
        let bytes = png_with_itxt(PNG_KEYWORD_LEGACY, "{\"log\":1}");
        assert_eq!(read(&bytes).unwrap().as_deref(), Some("{\"log\":1}"));
    }

    #[test]
    fn png_reads_the_current_keyword() {
        let bytes = png_with_itxt(PNG_KEYWORD, "{\"log\":2}");
        assert_eq!(read(&bytes).unwrap().as_deref(), Some("{\"log\":2}"));
    }

    #[test]
    fn xmp_reads_the_legacy_attribute() {
        let legacy = xmp_packet("{\"a\":\"b\"}")
            .replace("xmlns:sealpixel", "xmlns:pincel")
            .replace("sealpixel:editLog", "pincel:editLog");
        assert_eq!(payload_from_xmp(&legacy).as_deref(), Some("{\"a\":\"b\"}"));
    }

    #[test]
    fn writer_emits_only_the_current_attribute() {
        assert!(!xmp_packet("x").contains("pincel"));
    }
}

#[cfg(test)]
mod malformed_tests {
    use super::*;

    const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

    fn png_with_itxt_data(data: &[u8]) -> Vec<u8> {
        let mut bytes = PNG_SIGNATURE.to_vec();
        bytes.extend_from_slice(&(data.len() as u32).to_be_bytes());
        bytes.extend_from_slice(b"iTXt");
        bytes.extend_from_slice(data);
        bytes.extend_from_slice(&[0, 0, 0, 0]);
        bytes
    }

    fn jpeg_with_app1(len_field: u16, rest: &[u8]) -> Vec<u8> {
        let mut bytes = vec![0xff, 0xd8, 0xff, 0xe1];
        bytes.extend_from_slice(&len_field.to_be_bytes());
        bytes.extend_from_slice(rest);
        bytes
    }

    #[test]
    fn png_itxt_that_ends_after_the_compression_flag_has_no_payload() {
        let bytes = png_with_itxt_data(b"sealpixel:editlog\0\0");
        assert_eq!(read(&bytes).unwrap(), None);
    }

    #[test]
    fn png_itxt_that_ends_after_the_keyword_has_no_payload() {
        for data in [
            &b"sealpixel:editlog\0"[..],
            b"sealpixel:editlog\0\0\0",
            b"sealpixel:editlog\0\0\0\0",
        ] {
            assert_eq!(read(&png_with_itxt_data(data)).unwrap(), None);
        }
    }

    #[test]
    fn png_itxt_with_empty_fields_reads_an_empty_payload() {
        let bytes = png_with_itxt_data(b"sealpixel:editlog\0\0\0\0\0");
        assert_eq!(read(&bytes).unwrap().as_deref(), Some(""));
    }

    #[test]
    fn jpeg_segment_with_a_length_below_two_has_no_payload() {
        for len_field in [0, 1] {
            let bytes = jpeg_with_app1(len_field, &[0; 16]);
            assert_eq!(read(&bytes).unwrap(), None, "length field {len_field}");
        }
    }

    #[test]
    fn jpeg_that_ends_inside_a_marker_has_no_payload() {
        for bytes in [
            &[0xff, 0xd8, 0xff][..],
            &[0xff, 0xd8, 0xff, 0xe1],
            &[0xff, 0xd8, 0xff, 0xe1, 0x00],
        ] {
            assert_eq!(read(bytes).unwrap(), None);
        }
    }

    #[test]
    fn jpeg_segment_that_runs_past_the_end_has_no_payload() {
        let bytes = jpeg_with_app1(0xffff, XMP_HEADER);
        assert_eq!(read(&bytes).unwrap(), None);
    }

    #[test]
    fn jpeg_xmp_segment_reads_the_payload() {
        let mut segment = XMP_HEADER.to_vec();
        segment.extend_from_slice(xmp_packet("{\"log\":3}").as_bytes());
        let mut bytes = jpeg_with_app1((segment.len() + 2) as u16, &segment);
        bytes.extend_from_slice(&[0xff, 0xd9]);
        assert_eq!(read(&bytes).unwrap().as_deref(), Some("{\"log\":3}"));
    }

    #[test]
    fn webp_chunk_that_runs_past_the_end_has_no_payload() {
        let mut bytes = b"RIFF\0\0\0\0WEBPXMP ".to_vec();
        bytes.extend_from_slice(&u32::MAX.to_le_bytes());
        bytes.extend_from_slice(b"<x/>");
        assert_eq!(read(&bytes).unwrap(), None);
        assert_eq!(read(&bytes[..18]).unwrap(), None);
    }
}
