/** Digraphs first: they must win over their single letters. */
const LATIN: ReadonlyArray<readonly [string, string]> = [
  ['ου', 'ou'],
  ['αι', 'ai'],
  ['ει', 'ei'],
  ['οι', 'oi'],
  ['αυ', 'av'],
  ['ευ', 'ev'],
  ['γγ', 'ng'],
  ['γχ', 'nch'],
  ['μπ', 'mp'],
  ['ντ', 'nt'],
  ['α', 'a'],
  ['β', 'v'],
  ['γ', 'g'],
  ['δ', 'd'],
  ['ε', 'e'],
  ['ζ', 'z'],
  ['η', 'i'],
  ['θ', 'th'],
  ['ι', 'i'],
  ['κ', 'k'],
  ['λ', 'l'],
  ['μ', 'm'],
  ['ν', 'n'],
  ['ξ', 'x'],
  ['ο', 'o'],
  ['π', 'p'],
  ['ρ', 'r'],
  ['σ', 's'],
  ['ς', 's'],
  ['τ', 't'],
  ['υ', 'y'],
  ['φ', 'f'],
  ['χ', 'ch'],
  ['ψ', 'ps'],
  ['ω', 'o'],
];

export function stripAccents(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .normalize('NFC');
}

/**
 * The way a street name is painted on a sign.
 *
 * @example
 * toSignText('Ρήγα Φεραίου') // 'ΡΗΓΑ ΦΕΡΑΙΟΥ'
 */
export function toSignText(label: string): string {
  return stripAccents(label).toLocaleUpperCase('el');
}

/**
 * ELOT-743-style transliteration, good enough for street signs.
 *
 * @example
 * toLatin('Γούναρη') // 'Gounari'
 */
export function toLatin(label: string): string {
  const source = stripAccents(label).toLocaleLowerCase('el');
  let result = '';
  let index = 0;
  while (index < source.length) {
    const match = LATIN.find(([greek]) => source.startsWith(greek, index));
    result += match ? match[1] : source[index];
    index += match ? match[0].length : 1;
  }
  return result.replace(/(^|[\s.-])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());
}

/** ASCII key for a street, e.g. `Αγίου Ανδρέου` → `agiou-andreou`. */
export function toStreetKey(label: string): string {
  return toLatin(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
