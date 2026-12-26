import type { Point, Rect } from './geometry.js';
import type { PoiAnchor } from './poi.js';

export const StreetSurface = { Asphalt: 'asphalt', Pedestrian: 'pedestrian' } as const;
export type StreetSurface = (typeof StreetSurface)[keyof typeof StreetSurface];

/** Paved strip between the kerb and the buildings, on both sides of every street. */
export const SIDEWALK_WIDTH = 2.2;

export interface Street {
  /** Stable ASCII key used by POIs, e.g. `maizonos`. */
  key: string;
  /** Capitals without accents, as painted on the signs: `ΜΑΙΖΩΝΟΣ`. */
  sign: string;
  /** Latin transliteration for the second line of the sign. */
  latin: string;
  /** Mixed-case label for clues: `Μαιζώνος`. */
  label: string;
  surface: StreetSurface;
  /** Kerb-to-kerb width in metres. */
  width: number;
  /** One or more polylines (a square can split a street in two). */
  paths: Point[][];
  /** Traffic only runs in the order of each path's points. */
  oneWay: boolean;
}

/** A road without a name. It is drawn like a street, but has no signs, addresses or traffic. */
export type Byway = Pick<Street, 'surface' | 'width' | 'paths'>;

/** What one side of a building looks onto. `Open` is a car park, a garden or an empty lot: windows, but no shops. */
export const Side = { Front: 'f', Back: 'b', Party: 'p', Open: 'o' } as const;

export interface Building {
  /** Counter-clockwise or clockwise ring, not closed. */
  footprint: Point[];
  height: number;
  /** Index into the client's facade palette. */
  tint: number;
  /** Index into the client's facade textures. */
  facade: number;
  /**
   * One `Side` letter per footprint edge: a street front, a courtyard back, or a blind party
   * wall that a neighbour covers. A string, because there are tens of thousands of edges.
   */
  sides: string;
}

/** Which of the two alternating greens at a junction. */
export type SignalGroup = 0 | 1;

/** A one-way line that traffic follows, from just after one junction to the stop line of the next. */
export interface Lane {
  points: Point[];
  /** Speed limit in metres per second. */
  limit: number;
  /** Lanes a car can turn into. Never empty, so traffic never runs out of road. */
  next: number[];
  /** How far drivers swing out into a lane of `next`, where the usual curve would take them through a wall. */
  swing?: Record<number, number>;
  /** Junction at the end of the lane. */
  junction: number;
  /** The lights that control the stop line, or null where cars just take turns. */
  signal: SignalGroup | null;
  /** Drivers have a STOP sign: they halt at the line and let the crossing street go first. */
  hasStop?: boolean;
}

/** A traffic light. `rotY` faces the drivers it is for. */
export interface TrafficSignal {
  at: Point;
  rotY: number;
  junction: number;
  group: SignalGroup;
}

export const RoadSign = {
  Stop: 'stop',
  NoEntry: 'no-entry',
  OneWay: 'one-way',
  NoLeftTurn: 'no-left-turn',
  NoRightTurn: 'no-right-turn',
  StraightOnly: 'straight-only',
  NoParking: 'no-parking',
  Pedestrians: 'pedestrians',
  CarPark: 'car-park',
} as const;
export type RoadSign = (typeof RoadSign)[keyof typeof RoadSign];

/** A pole with one or more traffic signs, from top to bottom. `rotY` faces the drivers they are for. */
export interface TrafficSign {
  at: Point;
  rotY: number;
  kinds: RoadSign[];
}

/** A street lamp. The arm reaches out along `rotY`, over the road. */
export interface StreetLamp {
  at: Point;
  rotY: number;
}

export interface IntersectionArm {
  /** Index into `WorldData.streets`. */
  street: number;
  /** Unit vector pointing away from the intersection along the street. */
  dir: Point;
}

export interface Intersection {
  at: Point;
  arms: IntersectionArm[];
}

/** Size of a street name plate at scale 1, and from one plate to the next below it. Metres. */
export const SIGN_BLADE = { width: 3.9, height: 1.04, step: 1.14 } as const;

/** The lowest and the highest house number of a block. */
export type NumberRange = readonly [from: number, to: number];

/** A street name plate, readable from both sides. `at` is its middle, `rotY` faces one of the sides. */
export interface SignBlade {
  /** Index into `WorldData.streets`. */
  street: number;
  at: Point;
  rotY: number;
  /** House numbers of the next block to the left and to the right, as seen from the `rotY` side. */
  left?: NumberRange;
  right?: NumberRange;
}

/** A post with street names, placed clear of walls and balconies. */
export interface StreetSign {
  at: Point;
  /** Upper edge of the highest plate, metres above the ground. */
  top: number;
  scale: number;
  /** From top to bottom. */
  blades: SignBlade[];
}

/** A plate with the number of a house. `at` is on the wall, `rotY` faces the street. */
export interface HouseNumber {
  at: Point;
  rotY: number;
  number: number;
}

export const TreeKind = { Orange: 'orange', Palm: 'palm', Pine: 'pine' } as const;
export type TreeKind = (typeof TreeKind)[keyof typeof TreeKind];

export interface Tree {
  at: Point;
  kind: TreeKind;
  scale: number;
}

/** `rotY` 0 looks towards the sea (-z), like every vehicle. */
export interface ParkedCar {
  at: Point;
  rotY: number;
  tint: number;
}

export const LandmarkKind = {
  Fountain: 'fountain',
  Theatre: 'theatre',
  Castle: 'castle',
  Church: 'church',
  Odeon: 'odeon',
  Lighthouse: 'lighthouse',
  Ruin: 'ruin',
  Ferry: 'ferry',
} as const;
export type LandmarkKind = (typeof LandmarkKind)[keyof typeof LandmarkKind];

export interface Landmark {
  kind: LandmarkKind;
  /** Middle of the footprint. */
  at: Point;
  rotY: number;
  /** Real width and depth in metres, when the map has them. */
  size?: Point;
  /** The real line of the walls, for models that follow it. */
  outline?: Point[];
  /** The foot of the hill that the castle stands on. */
  foot?: Point[];
  /** Orthodox churches have domes, the others a gable. */
  hasDome?: boolean;
}

export interface Square {
  label: string;
  outline: Point[];
  /** Lawns with paths instead of paving. */
  isPark: boolean;
}

export const GreenKind = { Lawn: 'lawn', Wild: 'wild' } as const;
export type GreenKind = (typeof GreenKind)[keyof typeof GreenKind];

/** Watered grass, or the dry weeds of an excavation or a hillside. */
export interface Green {
  kind: GreenKind;
  outline: Point[];
}

/** One painted place in a car park. `rotY` is the way the car faces. */
export interface ParkingBay {
  at: Point;
  rotY: number;
}

/** The city past the bounds. Nobody can go there, so it has no colliders and little detail. */
export interface Outskirts {
  buildings: Building[];
  roads: Byway[];
}

export type Bounds = Rect;

export interface SpawnPoint {
  at: Point;
  rotY: number;
}

export const WorldSource = { Fallback: 'fallback', Osm: 'osm' } as const;
export type WorldSource = (typeof WorldSource)[keyof typeof WorldSource];

/** The whole static city, produced offline by `scripts/build-patras.ts`. */
export interface WorldData {
  source: WorldSource;
  /** Riders cannot leave this rectangle. */
  bounds: Bounds;
  streets: Street[];
  byways: Byway[];
  /** Foot paths and steps, mostly through parks. */
  trails: Point[][];
  /** Railway tracks. */
  rails: Point[][];
  /** Open asphalt at road level: car parks and quays. */
  yards: Point[][];
  bays: ParkingBay[];
  greens: Green[];
  /** Dry land: the mainland first, then the moles. The rest is sea. */
  land: Point[][];
  outskirts: Outskirts;
  intersections: Intersection[];
  streetSigns: StreetSign[];
  buildings: Building[];
  /** Solid outlines for physics. Whole blocks in the fallback, so walls have no seams. */
  solids: Point[][];
  houseNumbers: HouseNumber[];
  squares: Square[];
  landmarks: Landmark[];
  trees: Tree[];
  cars: ParkedCar[];
  lamps: StreetLamp[];
  lanes: Lane[];
  signals: TrafficSignal[];
  trafficSigns: TrafficSign[];
  spawns: SpawnPoint[];
  /** POI id → resolved position. */
  anchors: Record<string, PoiAnchor>;
}
