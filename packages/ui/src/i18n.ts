export type Dictionary = Record<string, string>;

export interface I18n {
  locale: string;
  t: (key: string, params?: Record<string, string | number>) => string;
}

import en from './locales/en.js';

/**
 * Flat dictionary with `{placeholder}` interpolation. Missing keys fall back
 * to English and warn once in development.
 */
export function createI18n(locale: string, dictionary: Dictionary = en): I18n {
  const warned = new Set<string>();
  return {
    locale,
    t: (key, params) => {
      let text = dictionary[key] ?? en[key];
      if (text === undefined) {
        if (!warned.has(key)) {
          warned.add(key);
          console.warn(`[sealpixel] missing translation "${key}"`);
        }
        text = key;
      }
      if (params) {
        for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, String(v));
      }
      return text;
    },
  };
}
