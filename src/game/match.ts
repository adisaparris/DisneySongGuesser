/**
 * Answer matching. Answers are compared as normalized strings (plus aliases),
 * never by song ID. Shared with scripts/ (run directly by Node), so imports in
 * this file must use explicit .ts extensions.
 */

/**
 * Normalizes a title for comparison: lowercase, accents stripped, "&" → "and",
 * apostrophes dropped ("Wan'na" → "wanna"), other punctuation → spaces, and a
 * leading "the" removed.
 */
export function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '');
}

/** True when a guess names the song: its title or one of its aliases, after normalizing. */
export function isCorrect(
  guess: string,
  answer: { title: string; aliases: readonly string[] },
): boolean {
  const g = normalize(guess);
  if (!g) return false;
  return [answer.title, ...answer.aliases].some((a) => normalize(a) === g);
}
