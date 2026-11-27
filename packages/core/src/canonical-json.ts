/**
 * Deterministic JSON serialisation: object keys sorted, no whitespace,
 * `undefined` properties dropped. Used for hashes and server job keys so the
 * same logical value always yields the same string on every runtime.
 *
 * Throws on values JSON cannot represent (functions, symbols, bigint, cycles)
 * and on non-finite numbers, which `JSON.stringify` would silently turn into
 * `null`.
 */
export function canonicalJson(value: unknown): string {
  return serialize(value, new Set());
}

function serialize(value: unknown, seen: Set<object>): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError(`canonicalJson: non-finite number ${value}`);
      return Object.is(value, -0) ? '0' : JSON.stringify(value);
    case 'object':
      break;
    default:
      throw new TypeError(`canonicalJson: cannot serialise ${typeof value}`);
  }
  const obj = value as object;
  if (seen.has(obj)) throw new TypeError('canonicalJson: circular structure');
  seen.add(obj);
  try {
    if (Array.isArray(obj)) {
      return `[${obj.map((item) => (item === undefined ? 'null' : serialize(item, seen))).join(',')}]`;
    }
    const keys = Object.keys(obj)
      .filter((key) => (obj as Record<string, unknown>)[key] !== undefined)
      .sort();
    const parts = keys.map(
      (key) => `${JSON.stringify(key)}:${serialize((obj as Record<string, unknown>)[key], seen)}`,
    );
    return `{${parts.join(',')}}`;
  } finally {
    seen.delete(obj);
  }
}
