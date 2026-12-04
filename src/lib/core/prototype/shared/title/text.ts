import { isJSONContent, RichText } from '#lib/fields/rich-text/json.js';

/**
 * A title field's value as text: a string as it is, rich text as its words, a date as its day.
 * Anything else, or nothing, gives an empty string.
 *
 * ```ts
 * titleText('About')                            // 'About'
 * titleText({ type: 'doc', content: [...] })    // 'Rethink it'
 * titleText(new Date('2026-11-03T12:00:00Z'))   // '2026-11-03'
 * titleText(null)                               // ''
 * ```
 */
export const titleText = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (isJSONContent(value)) return RichText.toText(value);
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  return '';
};
