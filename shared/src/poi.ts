import type { Point } from './geometry.js';

export const PoiKind = { Shop: 'shop', House: 'house' } as const;
export type PoiKind = (typeof PoiKind)[keyof typeof PoiKind];

export const ShopType = {
  Souvlaki: 'souvlaki',
  Coffee: 'coffee',
  Pizza: 'pizza',
  Crepe: 'crepe',
} as const;
export type ShopType = (typeof ShopType)[keyof typeof ShopType];

/** A neighbouring storefront the clue mentions. It is drawn in the world, so the clue is true. */
export interface PoiCue {
  /** Text on the storefront sign, e.g. `ΦΑΡΜΑΚΕΙΟ`. */
  sign: string;
  /** Sign background colour. */
  color: string;
}

interface PoiBase {
  id: string;
  /** Street key, matching `Street.key` in the generated world, e.g. `maizonos`. */
  street: string;
  number: number;
  /** Free-text hint in Greek that follows the address, e.g. `δίπλα στο φαρμακείο`. */
  hint: string;
  cue?: PoiCue;
}

export interface ShopPoi extends PoiBase {
  kind: typeof PoiKind.Shop;
  type: ShopType;
  name: string;
}

export interface HousePoi extends PoiBase {
  kind: typeof PoiKind.House;
  /** Surname on the doorbell. */
  bell: string;
  /** Floor as Greek text, e.g. `3ος όροφος`. */
  floor: string;
}

export type POI = ShopPoi | HousePoi;

export interface PoiFile {
  shops: ShopPoi[];
  houses: HousePoi[];
}

/** Where a POI ended up in the generated world. */
export interface PoiAnchor {
  /** Middle of the doorway, on the building line. */
  door: Point;
  /** Centre of the pickup / drop-off zone, at the kerb. */
  zone: Point;
  /** Rotation that makes a +z-facing sign look away from the building. */
  rotY: number;
  /** Street label of the POI, e.g. `Μαιζώνος`. */
  streetLabel: string;
  /** Label of the nearest crossing street, e.g. `Γούναρη`. */
  crossStreetLabel: string;
}

/**
 * The address line a rider sees: no coordinates, only words.
 *
 * @example
 * formatClue(house, anchor)
 * // 'Μαιζώνος 115, δίπλα στο φαρμακείο. Κουδούνι: Παπαδόπουλος, 3ος όροφος.'
 */
export function formatClue(poi: POI, anchor: PoiAnchor): string {
  const address = `${anchor.streetLabel} ${poi.number}, ${poi.hint}.`;
  return poi.kind === PoiKind.House ? `${address} Κουδούνι: ${poi.bell}, ${poi.floor}.` : address;
}
