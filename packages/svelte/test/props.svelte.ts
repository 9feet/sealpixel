/** Reactive props for `mount`: runes work only in `.svelte` and `.svelte.ts` files. */
export function reactiveProps<T extends Record<string, unknown>>(initial: T): T {
  const props = $state(initial);
  return props;
}
