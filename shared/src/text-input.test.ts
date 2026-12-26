import { describe, expect, it } from 'vitest';
import { NICKNAME_MAX_LENGTH } from './constants.js';
import { isScooterColor, sanitizeNickname } from './riders.js';

describe('sanitizeNickname', () => {
  it('trims, squeezes spaces and limits the length', () => {
    expect(sanitizeNickname('  Μήτσος   ο Γρήγορος  ')).toBe('Μήτσος ο Γρήγορο');
    expect(sanitizeNickname('α'.repeat(99))).toHaveLength(NICKNAME_MAX_LENGTH);
  });

  it('removes control and invisible characters', () => {
    expect(sanitizeNickname('Μ\u200bή\u0007τσος\u202e')).toBe('Μήτσος');
  });

  it.each([undefined, null, 7, {}, '', ' ', 'α', '\u200b\u200b'])('rejects %j', (value) => {
    expect(sanitizeNickname(value)).toBeNull();
  });
});

describe('isScooterColor', () => {
  it('does not accept inherited object keys', () => {
    expect(isScooterColor('red')).toBe(true);
    expect(isScooterColor('toString')).toBe(false);
    expect(isScooterColor('#ff0000')).toBe(false);
  });
});
