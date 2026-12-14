/**
 * Splits a title into the letter (or digit) that becomes its illuminated
 * initial and the rest, or null when it starts with something else, such as
 * a quotation mark, so there's no drop cap.
 */
export function splitInitial(text: string): { initial: string; rest: string } | null {
  const match = /^(\p{Lu}\p{M}*|\p{Ll}\p{M}*|\p{Lt}\p{M}*|\p{N})([\s\S]*)$/u.exec(text);
  return match ? { initial: match[1], rest: match[2] } : null;
}
