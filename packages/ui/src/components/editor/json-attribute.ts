/** `plugin-options='{"filter":{...}}'` attribute ↔ property. */
export function jsonAttribute<T extends object>(name: string) {
  return {
    fromAttribute: (value: string | null) => {
      if (value === null || value.trim() === '') return null;
      try {
        return JSON.parse(value) as T;
      } catch {
        console.warn(`[sealpixel] ${name} is not valid JSON`);
        return null;
      }
    },
    toAttribute: (value: T | null) => (value ? JSON.stringify(value) : null),
  };
}
