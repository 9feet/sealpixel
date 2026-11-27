import type { SealpixelError as CoreError, OptionsSchema } from '@sealpixel/core';

/**
 * Declares a plugin's options: a zod (or zod-like) schema for the *complete*
 * options object and the defaults it starts from. `configure(partial)` merges
 * shallowly over the current options and re-validates the result, so a host
 * can override one key without repeating the rest.
 */
export interface OptionsDef<Options> {
  schema: OptionsSchema<Options>;
  defaults: Options;
  /**
   * Human descriptions per top-level key, used by the docs generator next to
   * the schema-derived type and default.
   */
  describe?: Partial<Record<keyof Options & string, string>>;
}

/** Shallow merge with `undefined` entries in `partial` ignored. */
export function mergeOptions<Options extends object>(current: Options, partial: unknown): Options {
  if (partial === null || typeof partial !== 'object' || Array.isArray(partial)) {
    throw new TypeError('plugin options must be a plain object');
  }
  const out: Record<string, unknown> = { ...(current as Record<string, unknown>) };
  for (const [k, v] of Object.entries(partial as Record<string, unknown>)) {
    if (v !== undefined) out[k] = v;
  }
  return out as Options;
}

/** Turns a zod-style error into one readable line. */
export function describeIssues(error: unknown): string {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues: { path: PropertyKey[]; message: string }[] }).issues;
    return issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
  }
  return error instanceof Error ? error.message : String(error);
}

export type { CoreError };
