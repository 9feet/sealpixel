// Renders apps/docs/plugins/options-reference.md from the plugins' option
// schemas, defaults and descriptions. Idempotent: rewritten only on change.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allPlugins } from '@sealpixel/plugins';
import { z } from 'zod';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const out = join(root, 'apps', 'docs', 'plugins', 'options-reference.md');

function typeOf(prop) {
  if (!prop) return 'unknown';
  if (prop.enum) return prop.enum.map((v) => `\`${JSON.stringify(v)}\``).join(' \\| ');
  if (prop.anyOf) return prop.anyOf.map(typeOf).join(' \\| ');
  if (prop.type === 'array') return `array of ${typeOf(prop.items)}`;
  if (prop.type === 'object') {
    const keys = Object.keys(prop.properties ?? {});
    return keys.length ? `object { ${keys.join(', ')} }` : 'object';
  }
  if (Array.isArray(prop.type)) return prop.type.join(' \\| ');
  return prop.type ?? 'unknown';
}

let md = `# Options reference

Generated from the option schemas of the first-party plugins. Every plugin exposes \`plugin.configure(partial)\`; the same keys work in the \`pluginOptions\` map of the element, the wrappers and \`createRenderer\` of \`@sealpixel/render\`. Options tune behaviour and constrain edits; they never carry pixel data, so a render never depends on them. Constraints are enforced on the client and the server (\`OPTION_VIOLATION\`).

`;
for (const plugin of [...allPlugins].sort((a, b) => a.stage.order - b.stage.order)) {
  if (!plugin.optionsSchema) continue;
  const schema = z.toJSONSchema(plugin.optionsSchema, { io: 'input', unrepresentable: 'any' });
  const props = schema.properties ?? {};
  const defaults = plugin.optionsDefaults ?? plugin.options ?? {};
  const describe = plugin.optionsDescribe ?? {};
  md += `## ${plugin.id}\n\n| Option | Type | Default | Description |\n|---|---|---|---|\n`;
  for (const key of Object.keys(props)) {
    const def = JSON.stringify(defaults[key]);
    const short = def.length > 60 ? `${def.slice(0, 57)}…` : def;
    md += `| \`${key}\` | ${typeOf(props[key])} | \`${short}\` | ${describe[key] ?? ''} |\n`;
  }
  md += `\n<details><summary>Full JSON Schema</summary>\n\n\`\`\`json\n${JSON.stringify({ ...schema, $schema: undefined }, null, 2)}\n\`\`\`\n\n</details>\n\n`;
}
const current = existsSync(out) ? readFileSync(out, 'utf8') : '';
if (current !== md) {
  writeFileSync(out, md);
  console.log('options reference: updated');
} else console.log('options reference: up to date');
