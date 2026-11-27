/**
 * Node/Deno/Bun helpers: locate the repo `fixtures/` directory and read
 * goldens and images from disk.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FixtureReader, GoldensFile } from './goldens.js';

export { testCertificateChain } from './certs.js';

/** Absolute path of `<repo>/fixtures`. */
export function fixturesDir(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'fixtures');
}

export function fileReader(dir = fixturesDir()): FixtureReader {
  return {
    readImage: async (name) => new Uint8Array(await readFile(join(dir, 'images', name))),
  };
}

export async function readGoldens(dir = fixturesDir()): Promise<GoldensFile> {
  return JSON.parse(await readFile(join(dir, 'goldens.json'), 'utf8')) as GoldensFile;
}

/** Writes `goldens.json` only when its content changed. Returns true if written. */
export async function writeGoldensIfChanged(
  goldens: GoldensFile,
  dir = fixturesDir(),
): Promise<boolean> {
  const path = join(dir, 'goldens.json');
  const next = `${JSON.stringify(goldens, null, 2)}\n`;
  const current = await readFile(path, 'utf8').catch(() => '');
  if (current === next) return false;
  await writeFile(path, next);
  return true;
}

import { type AssetDeclaration, type AssetResolver, staticAssetResolver } from '@sealpixel/core';
import { DEFAULT_FONT } from '@sealpixel/plugin-annotate';

/** Resolver over `fixtures/assets`, hashed with WebCrypto. */
export async function fileAssetResolver(dir = fixturesDir()): Promise<AssetResolver> {
  const font = new Uint8Array(await readFile(join(dir, 'assets', 'Roboto-Regular.ttf')));
  const checker = new Uint8Array(await readFile(join(dir, 'images', 'rgba-checker-32x32.png')));
  return staticAssetResolver([
    { declaration: DEFAULT_FONT, bytes: font },
    { declaration: CHECKER_STICKER, bytes: checker },
  ]);
}

/** The RGBA checker fixture, usable as a sticker or watermark asset in goldens. */
export const CHECKER_STICKER: AssetDeclaration = {
  id: 'sticker.checker',
  hash: 'd0d40a599602d58bd993c72baa6e843df236f76a96821688d4ae59ad50462a5d',
  url: 'rgba-checker-32x32.png',
};
