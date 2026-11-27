use crate::error::{Error, Result};

/// Working image format of the core: 8-bit sRGB RGBA with straight (not
/// premultiplied) alpha, row-major, no padding.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RgbaImage {
    width: u32,
    height: u32,
    data: Vec<u8>,
}

impl RgbaImage {
    /// Maximum side length accepted by the core. 2^16 keeps every intermediate
    /// index inside `usize` on wasm32 and matches the 4 GB address space.
    pub const MAX_SIDE: u32 = 65_535;

    /// Maximum pixel count accepted by the core: 2^28, which is 1 GiB as RGBA.
    /// `MAX_SIDE` does not bound the area on its own — 65535 x 65535 is under
    /// it and would be 17 GiB — so a side check alone still lets a header ask
    /// for an allocation that kills the process. This is a denial-of-service
    /// brake, not the product's policy: a host limits far earlier through
    /// `limits.maxClientMegapixels` in the browser and `limits.maxMegapixels`
    /// on the server (A9). It is also exactly the largest JPEG zune-jpeg
    /// accepts, 16384 x 16384.
    pub const MAX_PIXELS: u64 = 1 << 28;

    /// Creates a transparent black image.
    pub fn new(width: u32, height: u32) -> Result<Self> {
        Self::check_dims(width, height)?;
        let len = (width as usize) * (height as usize) * 4;
        Ok(Self {
            width,
            height,
            data: vec![0; len],
        })
    }

    /// Wraps an existing RGBA buffer. The buffer length must equal `w * h * 4`.
    pub fn from_vec(width: u32, height: u32, data: Vec<u8>) -> Result<Self> {
        Self::check_dims(width, height)?;
        let expected = (width as usize) * (height as usize) * 4;
        if data.len() != expected {
            return Err(Error::BufferMismatch {
                width,
                height,
                expected,
                actual: data.len(),
            });
        }
        Ok(Self {
            width,
            height,
            data,
        })
    }

    /// Validates dimensions **before** anything is sized from them.
    ///
    /// Decoders must call this on the header values. A buffer allocated from
    /// unchecked header numbers aborts the whole process instead of returning
    /// an error, which is how an 815-byte PNG declaring 65280 x 4294956032
    /// could kill a browser tab's WASM instance or a rendering Lambda.
    pub fn check_dims(width: u32, height: u32) -> Result<()> {
        if width == 0 || height == 0 || width > Self::MAX_SIDE || height > Self::MAX_SIDE {
            return Err(Error::TooLarge { width, height });
        }
        if u64::from(width) * u64::from(height) > Self::MAX_PIXELS {
            return Err(Error::TooLarge { width, height });
        }
        Ok(())
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn data(&self) -> &[u8] {
        &self.data
    }

    pub fn data_mut(&mut self) -> &mut [u8] {
        &mut self.data
    }

    pub fn into_vec(self) -> Vec<u8> {
        self.data
    }
}

/// EXIF orientation values 1..=8 as defined in the TIFF/EXIF specification.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Orientation {
    Normal = 1,
    FlipH = 2,
    Rotate180 = 3,
    FlipV = 4,
    Transpose = 5,
    Rotate90 = 6,
    Transverse = 7,
    Rotate270 = 8,
}

impl Orientation {
    pub fn from_exif(value: u32) -> Option<Self> {
        Some(match value {
            1 => Self::Normal,
            2 => Self::FlipH,
            3 => Self::Rotate180,
            4 => Self::FlipV,
            5 => Self::Transpose,
            6 => Self::Rotate90,
            7 => Self::Transverse,
            8 => Self::Rotate270,
            _ => return None,
        })
    }
}

impl RgbaImage {
    #[inline]
    fn px(&self, x: u32, y: u32) -> [u8; 4] {
        let i = ((y as usize) * (self.width as usize) + (x as usize)) * 4;
        [
            self.data[i],
            self.data[i + 1],
            self.data[i + 2],
            self.data[i + 3],
        ]
    }

    /// Builds a new image by sampling `self` at `(sx, sy) = map(x, y)`.
    fn remap(&self, width: u32, height: u32, map: impl Fn(u32, u32) -> (u32, u32)) -> RgbaImage {
        let mut data = Vec::with_capacity((width as usize) * (height as usize) * 4);
        for y in 0..height {
            for x in 0..width {
                let (sx, sy) = map(x, y);
                data.extend_from_slice(&self.px(sx, sy));
            }
        }
        RgbaImage {
            width,
            height,
            data,
        }
    }

    pub fn flip_horizontal(&self) -> RgbaImage {
        let w = self.width;
        self.remap(self.width, self.height, |x, y| (w - 1 - x, y))
    }

    pub fn flip_vertical(&self) -> RgbaImage {
        let h = self.height;
        self.remap(self.width, self.height, |x, y| (x, h - 1 - y))
    }

    /// Rotates 90 degrees clockwise.
    pub fn rotate90(&self) -> RgbaImage {
        let h = self.height;
        self.remap(self.height, self.width, |x, y| (y, h - 1 - x))
    }

    pub fn rotate180(&self) -> RgbaImage {
        let (w, h) = (self.width, self.height);
        self.remap(self.width, self.height, |x, y| (w - 1 - x, h - 1 - y))
    }

    /// Rotates 270 degrees clockwise (90 counter-clockwise).
    pub fn rotate270(&self) -> RgbaImage {
        let w = self.width;
        self.remap(self.height, self.width, |x, y| (w - 1 - y, x))
    }

    /// Returns the image as it should be displayed given its EXIF orientation.
    pub fn apply_orientation(self, orientation: Orientation) -> RgbaImage {
        match orientation {
            Orientation::Normal => self,
            Orientation::FlipH => self.flip_horizontal(),
            Orientation::Rotate180 => self.rotate180(),
            Orientation::FlipV => self.flip_vertical(),
            Orientation::Transpose => self.rotate90().flip_horizontal(),
            Orientation::Rotate90 => self.rotate90(),
            Orientation::Transverse => self.rotate270().flip_horizontal(),
            Orientation::Rotate270 => self.rotate270(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn img2x1() -> RgbaImage {
        // Left pixel A, right pixel B.
        RgbaImage::from_vec(2, 1, vec![1, 1, 1, 1, 2, 2, 2, 2]).unwrap()
    }

    #[test]
    fn rejects_an_area_over_the_pixel_limit() {
        // Both sides legal, the area not: 65535 x 65535 would be 17 GiB. The
        // side check alone used to let this through.
        assert!(RgbaImage::check_dims(RgbaImage::MAX_SIDE, RgbaImage::MAX_SIDE).is_err());
        // The ceiling itself is allowed, and is the largest JPEG zune accepts.
        assert!(RgbaImage::check_dims(16_384, 16_384).is_ok());
        assert!(RgbaImage::check_dims(16_384, 16_385).is_err());
        // Degenerate dimensions stay rejected.
        assert!(RgbaImage::check_dims(0, 10).is_err());
        assert!(RgbaImage::check_dims(10, 0).is_err());
    }

    #[test]
    fn rotations_compose() {
        let img = img2x1();
        assert_eq!(img.rotate90().rotate90(), img.rotate180());
        assert_eq!(img.rotate90().rotate270(), img);
        assert_eq!(img.rotate180().rotate180(), img);
        assert_eq!(img.flip_horizontal().flip_horizontal(), img);
    }

    #[test]
    fn rotate90_moves_left_pixel_to_top() {
        let r = img2x1().rotate90();
        assert_eq!((r.width(), r.height()), (1, 2));
        assert_eq!(r.px(0, 0), [1, 1, 1, 1]);
        assert_eq!(r.px(0, 1), [2, 2, 2, 2]);
    }

    #[test]
    fn rejects_zero_and_oversized_dimensions() {
        assert!(RgbaImage::new(0, 1).is_err());
        assert!(RgbaImage::new(1, RgbaImage::MAX_SIDE + 1).is_err());
        assert!(RgbaImage::from_vec(1, 1, vec![0; 3]).is_err());
    }
}
