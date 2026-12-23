/** English headings and labels: every word starts with a capital, small joining words stay small unless they end the label ("Targets and Performance", "Merchants Worked On"). */
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'per', 'the', 'to', 'with', 'vs']);

export function titleCase(text: string) {
  return text.split(' ').map((word, i, all) => {
    if (i && i < all.length - 1 && SMALL.has(word)) return word;
    // Only plain lowercase words: names, addresses, "iPhone" and "12:00 am" stay as written.
    return /^[(]?[a-z][a-z'’-]*[),:]?$/.test(word) && !(word === 'am' || word === 'pm') ? word.replace(/[a-z]/, (ch) => ch.toUpperCase()) : word;
  }).join(' ');
}

/** Short texts are labels, buttons and headings. Sentences, texts with values inside, and "just now" are left alone. */
export function isLabel(full: string) {
  // A number at the end does not make it a sentence: "Accept selected ({{count}})", "Merchants to review: {{count}}".
  const text = full.replace(/(?: |: ?)\(?\{\{count\}\}\)?$/, '');
  return /^[A-Z]/.test(text) && !/[.?!…;]|\{\{|\n/.test(text) && text.split(' ').length <= 5 && !/^(You|Your|Nothing|Could|Cannot|It|This|We|Please|At least)\b/.test(text);
}
