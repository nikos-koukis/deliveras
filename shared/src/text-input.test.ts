import { describe, expect, it } from 'vitest';
import { sanitizeChatText, SHOUTOUTS, shoutoutText } from './chat.js';
import { CHAT_MAX_LENGTH, NICKNAME_MAX_LENGTH } from './constants.js';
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

describe('sanitizeChatText', () => {
  it('keeps emoji whole when cutting long text', () => {
    const cut = sanitizeChatText('🛵'.repeat(CHAT_MAX_LENGTH + 10));
    expect(Array.from(cut ?? '')).toHaveLength(CHAT_MAX_LENGTH);
  });

  it.each([undefined, 5, '', '   \n '])('has nothing to send for %j', (value) => {
    expect(sanitizeChatText(value)).toBeNull();
  });
});

describe('shoutoutText', () => {
  it('only accepts an index into the list', () => {
    expect(shoutoutText(0)).toBe(SHOUTOUTS[0]);
    for (const index of [-1, SHOUTOUTS.length, 0.5, '0', 'length', undefined]) expect(shoutoutText(index)).toBeNull();
  });
});

describe('isScooterColor', () => {
  it('does not accept inherited object keys', () => {
    expect(isScooterColor('red')).toBe(true);
    expect(isScooterColor('toString')).toBe(false);
    expect(isScooterColor('#ff0000')).toBe(false);
  });
});
