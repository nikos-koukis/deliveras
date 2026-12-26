import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from './constants.js';
import type { Order } from './order-rules.js';

/** Scooter paint jobs a rider can choose from: id → hex colour. */
export const SCOOTER_COLORS = {
  red: '#d8352a',
  blue: '#1f5fbf',
  green: '#2f8f5b',
  yellow: '#f2b51d',
  white: '#f1efe8',
  black: '#2b2d33',
} as const;
export type ScooterColor = keyof typeof SCOOTER_COLORS;
export const DEFAULT_SCOOTER_COLOR: ScooterColor = 'red';

export const DEFAULT_NICKNAME = 'Ντελιβεράς';

/** What every client knows about every rider in the room. */
export interface PlayerState {
  x: number;
  z: number;
  /** Heading in radians; 0 faces the sea (-z), positive turns left. */
  rotY: number;
  /** Signed speed in metres per second. */
  speed: number;
  nickname: string;
  color: ScooterColor;
  /** On for exactly one update per honk. */
  isHonking: boolean;
  /** Earnings in euro cents, integers only. */
  walletCents: number;
  deliveries: number;
  order: Order;
}

export interface JoinOptions {
  nickname: string;
  color: ScooterColor;
}

export function isScooterColor(value: unknown): value is ScooterColor {
  return typeof value === 'string' && Object.hasOwn(SCOOTER_COLORS, value);
}

/**
 * Cleans a nickname typed by a user. Returns `null` when nothing usable is left,
 * so the client can show an error and the server can fall back to a default.
 *
 * @example
 * sanitizeNickname('  Μήτσος   ο  γρήγορος ') // 'Μήτσος ο γρήγορο'
 */
export function sanitizeNickname(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = Array.from(collapseWhitespace(value)).slice(0, NICKNAME_MAX_LENGTH).join('').trim();
  return clean.length >= NICKNAME_MIN_LENGTH ? clean : null;
}

/** Strips control/invisible characters and squeezes whitespace runs to one space. */
export function collapseWhitespace(value: string): string {
  return value
    .replace(/\s+/gu, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim();
}
