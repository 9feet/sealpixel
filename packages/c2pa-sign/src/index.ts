/**
 * Type entry point. Runtime entry points are `index.browser.ts` and
 * `index.node.ts`, selected through the `exports` conditions in package.json.
 */
export type * from './types.js';
export declare function loadC2paSign(
  options?: import('./types.js').LoadOptions,
): Promise<import('./types.js').C2paSign>;
export declare function pemToDer(pem: string): Uint8Array[];
