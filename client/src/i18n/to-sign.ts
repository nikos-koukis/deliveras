/**
 * Greek capitals drop their accents: `Σουβλάκια` → `ΣΟΥΒΛΑΚΙΑ`.
 * The browser's own `toUpperCase()` keeps them unless told the text is Greek.
 */
export function toSign(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLocaleUpperCase('el');
}
