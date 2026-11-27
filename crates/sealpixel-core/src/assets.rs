//! Binary assets (fonts, stickers, watermark images) addressed by id. The
//! TypeScript side verifies hashes before handing bytes over; the core only
//! stores and serves them.

use std::collections::BTreeMap;

use crate::{Error, Result};

#[derive(Debug, Default, Clone)]
pub struct AssetTable {
    entries: BTreeMap<String, Vec<u8>>,
}

impl AssetTable {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn put(&mut self, id: impl Into<String>, bytes: Vec<u8>) {
        self.entries.insert(id.into(), bytes);
    }

    pub fn get(&self, id: &str) -> Result<&[u8]> {
        self.entries
            .get(id)
            .map(Vec::as_slice)
            .ok_or_else(|| Error::MissingAsset(id.to_string()))
    }

    pub fn contains(&self, id: &str) -> bool {
        self.entries.contains_key(id)
    }

    pub fn clear(&mut self) {
        self.entries.clear();
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}
