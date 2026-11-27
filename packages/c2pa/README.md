# @sealpixel/c2pa

The C2PA manifest definition of a Sealpixel render: the edit log's actions in the vocabulary of the C2PA 2.2 specification, with the redacted regions in percent of the output, as JSON that `c2patool --manifest` and the c2pa-rs `Builder` sign with the host's key.

Sealpixel does not sign and holds no key. The host's product is the claim generator.

```ts
import { writeFile } from 'node:fs/promises';
import { manifestDefinition } from '@sealpixel/c2pa';
import { defaultPlugins } from '@sealpixel/plugins';

const { json } = await manifestDefinition({ log, plugins: defaultPlugins, title: 'result.jpg' });
await writeFile('render.c2pa.json', json);
// c2patool result.jpg --manifest render.c2pa.json -p original.jpg --output signed.jpg
```

Docs: https://docs.sealpixel.dev/render/c2pa
