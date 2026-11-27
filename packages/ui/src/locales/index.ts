import type { Dictionary } from '../i18n.js';
import de from './de.js';
import en from './en.js';
import es from './es.js';
import fr from './fr.js';
import ja from './ja.js';
import pt from './pt.js';

/** Dictionaries shipped with the editor, keyed by BCP 47 primary language. */
export const builtinLocales: Readonly<Record<string, Dictionary>> = { en, de, es, fr, ja, pt };

/** The shipped dictionary for `locale` (`de-AT` resolves to `de`), else undefined. */
export function resolveLocale(locale: string): Dictionary | undefined {
  return builtinLocales[locale] ?? builtinLocales[locale.split('-')[0] ?? ''];
}
