# @sealpixel/c2pa-sign

Signs a C2PA manifest into a rendered file with a key you hold. The definition comes from `@sealpixel/c2pa`, the original is the parent, your signer function returns the signature, out comes the signed file. c2pa-rs as a WebAssembly module for Node, Deno, Bun and AWS Lambda; the key never enters it.

```ts
import { manifestDefinition } from '@sealpixel/c2pa';
import { loadC2paSign } from '@sealpixel/c2pa-sign';
import { defaultPlugins } from '@sealpixel/plugins';

const rendered = await renderer.render({ original, editLog, output: { format: 'image/jpeg' } });
const { definition } = await manifestDefinition({ log: editLog, plugins: defaultPlugins });

const c2pa = await loadC2paSign();
const { bytes } = await c2pa.sign({
  image: rendered.bytes,
  format: 'image/jpeg',
  definition,
  parent: { bytes: original, format: 'image/jpeg' },
  signer: { alg: 'es256', certificates: chainPem, sign: (data) => kms.sign(data) },
});
```

Licensed under the Business Source License 1.1 with an Additional Use Grant of "None": every production use needs the Sealpixel Provenance License (`LICENSE-PROVENANCE.md` in the repository). The definition in `@sealpixel/c2pa` stays free.

The binary contains third-party Rust crates. `THIRD_PARTY_LICENSES.txt` in this package lists them with their licences.

Docs: https://docs.sealpixel.dev/render/c2pa-sign
