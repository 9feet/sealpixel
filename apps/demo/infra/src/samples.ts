/**
 * The images the demo endpoint renders: the sample original of the /server
 * page and the fixture of /parity, from `apps/demo/sample-images.json`.
 * A request names one by its id. The endpoint never takes image bytes.
 */
import manifest from '../../sample-images.json' with { type: 'json' };

export interface Sample {
  id: string;
  title: string;
  /** The file name in `public/samples/`, and beside the Lambda bundle in `samples/`. */
  file: string;
  width: number;
  height: number;
}

export const SAMPLES: ReadonlyMap<string, Sample> = new Map(
  [...manifest.images, ...manifest.fixtures].map((s) => [
    s.id,
    { id: s.id, title: s.title, file: s.file, width: s.width, height: s.height },
  ]),
);
