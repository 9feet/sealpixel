// Values that a documentation code block may use without a declaration.
// Each one stands for something the reader supplies: their file, their
// storage, their key. scripts/check-code-blocks.mjs compiles every block with
// this file. Add a name here only for such a value, never for a Sealpixel
// export. A block imports every Sealpixel name it uses.

/** The `<sealpixel-editor>` element on the page. */
declare const editor: import('@sealpixel/element').SealpixelEditor;
/** The image the user picked. */
declare const file: File;
/** The original image, byte for byte. */
declare const original: Uint8Array;
/** A renderer from `createRenderer()`. */
declare const renderer: import('@sealpixel/render').Renderer;
/** What `editor.getEditLog()` returned and the host stored. */
declare const saved: { log: import('@sealpixel/core').EditLog; index: number };
declare const editLog: import('@sealpixel/core').EditLog;
declare const log: import('@sealpixel/core').EditLog;
/** A render manifest the host stored beside a rendered image. */
declare const manifest: import('@sealpixel/core').RenderManifest;
/** Rendered image bytes the host stored. */
declare const output: Uint8Array;
/** The signer's certificate chain, PEM. */
declare const chainPem: string;
/** The host's key service. */
declare const kms: { sign(data: Uint8Array): Promise<Uint8Array> };
/** The host's storage. */
declare function save(name: string, data: Uint8Array | string): Promise<void>;
declare function upload(blob: Blob, hash: string): void;
/** Low-level input of the WebAssembly core: image bytes and a render plan as JSON. */
declare const pngBytes: Uint8Array;
declare const planJson: string;

// Third-party modules that an example imports but this repository does not
// install. They type loosely, so only the Sealpixel calls are checked.
declare module '@aws-sdk/client-s3';
declare module 'aws-lambda' {
  export interface SQSEvent {
    Records: { body: string }[];
  }
}
