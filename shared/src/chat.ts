import { CHAT_MAX_LENGTH } from './constants.js';
import { collapseWhitespace } from './riders.js';

/** Quick shoutouts on keys 1-3. The server only accepts an index into this list. */
export const SHOUTOUTS = ['Έλα μωρή αρρώστια!', 'Πρόσεχε το μονόδρομο!', 'Καλή βάρδια!'] as const;

export const ChatKind = { Text: 'text', Shoutout: 'shoutout' } as const;
export type ChatKind = (typeof ChatKind)[keyof typeof ChatKind];

export interface ChatEntry {
  senderId: string;
  nickname: string;
  text: string;
  kind: ChatKind;
}

/** Cleans a chat line; `null` means there is nothing to send. */
export function sanitizeChatText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = Array.from(collapseWhitespace(value)).slice(0, CHAT_MAX_LENGTH).join('');
  return clean.length > 0 ? clean : null;
}

export function shoutoutText(index: unknown): string | null {
  return typeof index === 'number' ? (SHOUTOUTS[index] ?? null) : null;
}
