// Renders apps/docs/plugins/operations.md from the plugins' zod schemas.
// Idempotent: the file is rewritten only when its content changes.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allPlugins } from '@sealpixel/plugins';
import { z } from 'zod';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const out = join(root, 'apps', 'docs', 'plugins', 'operations.md');

let md = `# Operations reference

Generated from the zod schemas of the first-party plugins. Every op carries \`type\`, \`id\` and an optional \`at\`; unknown fields are rejected.

`;
for (const plugin of [...allPlugins].sort((a, b) => a.stage.order - b.stage.order)) {
  md += `## ${plugin.id} (stage \`${plugin.stage.name}\`, order ${plugin.stage.order}, v${plugin.version})\n\n`;
  if (plugin.operations.length === 0) {
    md +=
      'No operations. Suggestions live outside the log; accepting one dispatches `redact.add`.\n\n';
  }
  for (const def of plugin.operations) {
    const schema = z.toJSONSchema(def.schema, { io: 'input', unrepresentable: 'any' });
    delete schema.$schema;
    md += `### \`${def.type}\`\n\n\`\`\`json\n${JSON.stringify(schema, null, 2)}\n\`\`\`\n\n`;
  }
}
const current = existsSync(out) ? readFileSync(out, 'utf8') : '';
if (current !== md) {
  writeFileSync(out, md);
  console.log('operations reference: updated');
} else console.log('operations reference: up to date');
