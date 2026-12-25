/** English headings and labels: every word starts with a capital, small joining words stay small inside a longer label ("Targets and Performance", "Merchants Worked On"). */
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'per', 'than', 'the', 'to', 'via', 'with', 'vs']);
/** Times keep their usual small letters: "12:00 am", "3 h 20 m", "5 min ago". */
const UNITS = new Set(['am', 'pm', 'h', 'm', 'd', 'min', 'ago']);

export function titleCase(text: string) {
  return text.split(' ').map((word, i, all) => {
    if (i && i < all.length - 1 && SMALL.has(word)) return word;
    // Only plain lowercase words: names, addresses, "iPhone" and values like {{name}} stay as written.
    return /^[(“"]?[a-z][a-z'’-]*(?:\/[a-z]+)?[)”",:…]*$/.test(word) && !UNITS.has(word) ? word.replace(/[a-z]/, (ch) => ch.toUpperCase()) : word;
  }).join(' ');
}

const VERB = /\b(is|are|was|were|be|been|has|have|will|cannot|can|could|must|did|does|do|needs?|not)\b/i;
/**
 * Labels, buttons, headings and short notes get capitals (owner, 2026-12-25: the second word too, also after a number).
 * Whole sentences stay sentences.
 */
export function isLabel(text: string) {
  const words = text.split(' ').length;
  if (words > 8 || /[.?!;](?:\s|$)|\n/.test(text)) return false;
  if (words > 3 && /^(You|We|I|Please|They|There)\b/.test(text)) return false;
  if (words > 3 && VERB.test(text) && /^(Your|It|This|Nothing|Could|Cannot)\b/.test(text)) return false;
  return !(words > 5 && VERB.test(text));
}
