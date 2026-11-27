use sha2::{Digest, Sha256};

use crate::RgbaImage;

/// SHA-256 of `bytes` as lowercase hex. Used for source verification, render
/// result hashes and server job keys. Computed in the core so every runtime
/// produces the same string.
pub fn sha256_hex(bytes: &[u8]) -> String {
    hex(Sha256::digest(bytes))
}

/// SHA-256 over an RGBA8 image: the width and the height as big-endian u32,
/// then the pixel bytes, row by row. This is the pixel hash of a render
/// manifest. It names the pixels a render produced before any encoder saw
/// them, so a change of container, metadata written after the render or a
/// signature added to the file leave it unchanged.
pub fn pixel_hash_hex(img: &RgbaImage) -> String {
    let mut hasher = Sha256::new();
    hasher.update(img.width().to_be_bytes());
    hasher.update(img.height().to_be_bytes());
    hasher.update(img.data());
    hex(hasher.finalize())
}

fn hex(digest: impl AsRef<[u8]>) -> String {
    let mut out = String::with_capacity(64);
    for &b in digest.as_ref() {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

const HEX: &[u8; 16] = b"0123456789abcdef";

#[cfg(test)]
mod tests {
    use super::{pixel_hash_hex, sha256_hex};
    use crate::RgbaImage;

    #[test]
    fn pixel_hash_covers_the_size_and_the_pixels() {
        let a = RgbaImage::from_vec(2, 1, vec![1, 2, 3, 4, 5, 6, 7, 8]).unwrap();
        let b = RgbaImage::from_vec(1, 2, vec![1, 2, 3, 4, 5, 6, 7, 8]).unwrap();
        let c = RgbaImage::from_vec(2, 1, vec![1, 2, 3, 4, 5, 6, 7, 9]).unwrap();
        assert_eq!(pixel_hash_hex(&a), pixel_hash_hex(&a));
        assert_ne!(
            pixel_hash_hex(&a),
            pixel_hash_hex(&b),
            "same bytes, other shape"
        );
        assert_ne!(pixel_hash_hex(&a), pixel_hash_hex(&c));
        assert_eq!(pixel_hash_hex(&a).len(), 64);
        // The same digest as hashing the frame by hand.
        let mut frame = vec![0, 0, 0, 2, 0, 0, 0, 1];
        frame.extend_from_slice(a.data());
        assert_eq!(pixel_hash_hex(&a), sha256_hex(&frame));
    }

    #[test]
    fn empty_input_matches_known_digest() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }

    #[test]
    fn abc_matches_known_digest() {
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
