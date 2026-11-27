//! EXIF orientation only. The orientation is applied to the pixels at decode
//! and no EXIF is written at encode. The ICC profile is handled per codec.

use std::io::Cursor;

use crate::image::Orientation;

/// Reads the EXIF orientation from a JPEG, PNG, WebP, TIFF or HEIF container.
/// Missing or malformed metadata yields `Orientation::Normal`; a bad tag is
/// never an error because the pixels are still usable.
pub fn read_orientation(bytes: &[u8]) -> Orientation {
    let mut cursor = Cursor::new(bytes);
    let Ok(exif) = exif::Reader::new().read_from_container(&mut cursor) else {
        return Orientation::Normal;
    };
    exif.get_field(exif::Tag::Orientation, exif::In::PRIMARY)
        .and_then(|field| field.value.get_uint(0))
        .and_then(Orientation::from_exif)
        .unwrap_or(Orientation::Normal)
}
