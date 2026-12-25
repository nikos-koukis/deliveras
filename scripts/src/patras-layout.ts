import { StreetSurface } from '@deliveras/shared';

/**
 * Simplified central Patras. Order and spacing follow the real street grid (measured on
 * OpenStreetMap along Maizonos and Gerokostopoulou), straightened to right angles.
 *
 * Origin: Plateia Georgiou. North (-z) is the sea, south (+z) the castle.
 * Side effect of turning the grid towards the sea: "north" here is really north-west.
 */
export interface StreetLine {
  label: string;
  /** x for streets that climb from the sea, z for streets parallel to it. */
  position: number;
  width: number;
  surface: StreetSurface;
}

const { Asphalt, Pedestrian } = StreetSurface;

/** Sea → castle streets, west to east. */
export const CROSS_STREETS: readonly StreetLine[] = [
  { label: 'Τριών Ναυάρχων', position: -585, width: 12, surface: Pedestrian },
  { label: 'Σαχτούρη', position: -508, width: 8, surface: Asphalt },
  { label: 'Τσαμαδού', position: -454, width: 8, surface: Asphalt },
  { label: 'Μιαούλη', position: -399, width: 8, surface: Asphalt },
  { label: 'Κανάρη', position: -349, width: 8, surface: Asphalt },
  { label: 'Γούναρη', position: -304, width: 11, surface: Asphalt },
  { label: 'Φιλοποίμενος', position: -240, width: 8, surface: Asphalt },
  { label: 'Βότση', position: -191, width: 8, surface: Asphalt },
  { label: 'Παντανάσσης', position: -146, width: 8, surface: Asphalt },
  { label: 'Πατρέως', position: -100, width: 8, surface: Asphalt },
  { label: 'Γεροκωστοπούλου', position: 0, width: 9, surface: Asphalt },
  { label: 'Ερμού', position: 90, width: 8, surface: Asphalt },
  { label: 'Αγίου Νικολάου', position: 190, width: 10, surface: Pedestrian },
  { label: 'Κολοκοτρώνη', position: 316, width: 8, surface: Asphalt },
  { label: 'Αράτου', position: 425, width: 9, surface: Asphalt },
];

/** Streets parallel to the waterfront, sea to castle. */
export const PARALLEL_STREETS: readonly StreetLine[] = [
  { label: 'Όθωνος Αμαλίας', position: -262, width: 13, surface: Asphalt },
  { label: 'Αγίου Ανδρέου', position: -207, width: 9, surface: Asphalt },
  { label: 'Ρήγα Φεραίου', position: -122, width: 9, surface: Pedestrian },
  { label: 'Μαιζώνος', position: -38, width: 9, surface: Asphalt },
  { label: 'Κορίνθου', position: 38, width: 9, surface: Asphalt },
  { label: 'Κανακάρη', position: 114, width: 9, surface: Asphalt },
  { label: 'Καραϊσκάκη', position: 188, width: 8, surface: Asphalt },
  { label: 'Υψηλάντου', position: 234, width: 8, surface: Asphalt },
];

/** Plateia Georgiou interrupts Gerokostopoulou between Maizonos and Korinthou. */
export const GEORGIOU_SQUARE = {
  label: 'Πλατεία Γεωργίου',
  street: 'Γεροκωστοπούλου',
  from: 'Μαιζώνος',
  to: 'Κορίνθου',
  halfWidth: 36,
} as const;

/** Psila Alonia sits above the grid, between Trion Navarchon and Miaouli. */
export const PSILA_ALONIA = {
  label: 'Ψηλά Αλώνια',
  west: 'Τριών Ναυάρχων',
  east: 'Μιαούλη',
  southStreet: { label: 'Υψηλών Αλωνίων', position: 380, width: 8, surface: Asphalt },
} as const;

/** Hill south-east of the grid; its silhouette is the riders' "south" landmark. */
export const CASTLE_POSITION = [225, 520] as const;

/** Rows of buildings are at most this deep. */
export const LOT_DEPTH = 13;
export const LOT_FRONTAGE = 12;
