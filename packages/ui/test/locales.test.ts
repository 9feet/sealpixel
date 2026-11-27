import { describe, expect, it } from 'vitest';
import de from '../src/locales/de.js';
import en from '../src/locales/en.js';
import es from '../src/locales/es.js';
import fr from '../src/locales/fr.js';
import ja from '../src/locales/ja.js';
import pt from '../src/locales/pt.js';

describe('locales', () => {
  it('every locale has exactly the English keys and keeps placeholders', () => {
    const keys = Object.keys(en).sort();
    for (const [name, dict] of Object.entries({ de, fr, es, pt, ja })) {
      expect(Object.keys(dict).sort(), name).toEqual(keys);
      for (const key of keys) {
        const placeholders = (en[key]?.match(/\{[a-z]+\}/g) ?? []).sort();
        expect((dict[key]?.match(/\{[a-z]+\}/g) ?? []).sort(), `${name}:${key}`).toEqual(
          placeholders,
        );
        expect(dict[key]?.length ?? 0, `${name}:${key}`).toBeGreaterThan(0);
      }
    }
  });
});
