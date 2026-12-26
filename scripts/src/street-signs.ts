import {
  SIGN_BLADE,
  StreetSurface,
  type Byway,
  type Intersection,
  type IntersectionArm,
  type Point,
  type SignBlade,
  type Street,
  type StreetSign,
} from '@deliveras/shared';
import { distanceBetween, distanceToSegment, isInsideRing, RoadIndex, type Ring, type Segment } from './planar.ts';

/** Names on one post. A third street of a crossing goes on another post. */
const NAMES_PER_POST = 2;
/**
 * Every street is named once per junction, all on one post if riders can read them there. This
 * much worse is a second post: it is worth it only where a name would be out of sight for somebody.
 */
const POST_PRICE = 7;
/** Crossings of the same streets this close are one junction: the carriageways of an avenue. */
const ONE_JUNCTION = { sameNames: 17, sharedName: 7 } as const;

/**
 * How a post carries its plates. Everything that makes them harder to read has a price, in the
 * same currency as `VALUE`.
 */
interface Mount {
  /** Upper edge of the highest plate. */
  top: number;
  /** Free space to every wall. Balconies start above the shops and reach out 1.15 m. */
  clearance: number;
  /** How far a plate may reach out over a road. Riders pass under the high ones only. */
  overRoad: number;
  price: number;
}
const BALCONY = { from: 3.7, depth: 1.2 } as const;
const MOUNTS: readonly Mount[] = [
  { top: 4.72, clearance: 1.3, overRoad: 1.6, price: 0 },
  { top: 3.6, clearance: 0.22, overRoad: 0.45, price: 1 },
  // In the narrowest lanes: high up, right across them.
  { top: 5.1, clearance: 1.2, overRoad: 4, price: 3 },
];
const SCALES = [
  { scale: 1, price: 0 },
  { scale: 0.85, price: 1.5 },
  { scale: 0.7, price: 3 },
] as const;
const FROM_KERB = [
  { fromKerb: 0.45, price: 0 },
  { fromKerb: 0.8, price: 0.1 },
  { fromKerb: 1.2, price: 0.2 },
  { fromKerb: 0.2, price: 0.3 },
  // Some old streets have no pavement at all: then it stands in the gutter.
  { fromKerb: -0.2, price: 2 },
  { fromKerb: -0.6, price: 3 },
] as const;
/**
 * Plates run along the street they name, twisted a little: a rider can then read the cross
 * street head-on and still make out the name of the street they are on. They hang on their
 * middle or on one end; `hang` is the share of the half length, positive away from the crossing.
 */
const POSES = [0.42, 0.2]
  .flatMap((angle) =>
    [angle, -angle].flatMap((twist) =>
      [0, 0.5, 0.95, -0.5, -0.95].map((hang) => ({
        twist,
        hang,
        price: (0.42 - angle) * 2 + Math.abs(hang) * 0.2 + (hang < 0 ? 0.3 : 0),
      })),
    ),
  )
  .toSorted((a, b) => a.price - b.price);

/**
 * What a rider should be able to read on the way to a crossing. The eye is in the middle of the
 * street, this far from the middle of the crossing.
 */
const READING_DISTANCES = [9, 15, 22] as const;
/** Worth of a name that can be read from none, one, two or all of those distances. */
const VALUE = { crossStreet: [0, 14, 19, 21], ownStreet: [0, 1, 1.5, 2] } as const;
/** For every place from where only part of a plate shows: past a wall it looks as if it was stuck in it. */
const CUT_PRICE = { wall: 1.6, balcony: 0.5 } as const;
/** Sine of the flattest angle at which a plate can still be read. */
const READABLE_ANGLE = { crossStreet: 0.5, ownStreet: 0.3 } as const;
/** Cosine of the widest angle off the direction of travel that is still in the picture. */
const IN_VIEW = 0.8;
/** Points along half a plate that all have to be in sight, as shares of the half length. */
const SIGHT_POINTS = [-0.95, 0.95, 0] as const;

const POST_CLEARANCE = 0.15;
/** Walls further from the crossing than this cannot be in the way of a plate, or of the view of one. */
const SURROUNDINGS = { plates: 22, view: 32 } as const;
/** Two streets that meet at a flatter angle than this (sine) would put the corner far away. */
const FLATTEST = 0.4;
/** Between two measurements along a plate; finer than its clearance. */
const MEASURE = 0.25;

/** What stands around one crossing. */
class Surroundings {
  private readonly rings: Ring[];
  private readonly near: Segment[];
  private readonly inView: Segment[];
  private readonly roads: RoadIndex;
  /** Whether cars pass over a spot. */
  readonly isDriven: (at: Point) => boolean;

  constructor(at: Point, solids: readonly Ring[], roads: RoadIndex, isDriven: (at: Point) => boolean) {
    this.roads = roads;
    this.isDriven = isDriven;
    const around = solids.map((ring) => ({
      ring,
      edges: ring
        .map((point, index): Segment => [point, ring[(index + 1) % ring.length]!])
        .filter(([a, b]) => distanceToSegment(at, a, b) < SURROUNDINGS.view),
    }));
    this.rings = around.filter(({ edges }) => edges.length > 0).map(({ ring }) => ring);
    this.inView = around.flatMap(({ edges }) => edges);
    this.near = this.inView.filter(([a, b]) => distanceToSegment(at, a, b) < SURROUNDINGS.plates);
  }

  /** Distance to the nearest wall. */
  gapAt(at: Point): number {
    return this.near.reduce((gap, [a, b]) => Math.min(gap, distanceToSegment(at, a, b)), Infinity);
  }

  isOnRoad(at: Point, overRoad: number): boolean {
    return this.roads.covers(at, -overRoad);
  }

  isIndoors(at: Point): boolean {
    return this.rings.some((ring) => isInsideRing(at, ring));
  }

  /** How close a wall comes to a line of sight, 0 when one is in the way. Only looks as far as `reach`. */
  gapAlong(sight: Segment, reach: number): number {
    const [[ax, az], [bx, bz]] = sight;
    const [minX, maxX] = [Math.min(ax, bx) - reach, Math.max(ax, bx) + reach];
    const [minZ, maxZ] = [Math.min(az, bz) - reach, Math.max(az, bz) + reach];
    let gap = Infinity;
    for (const wall of this.inView) {
      const [[cx, cz], [dx, dz]] = wall;
      // Most walls are nowhere near: this runs millions of times.
      if ((cx < minX && dx < minX) || (cx > maxX && dx > maxX)) continue;
      if ((cz < minZ && dz < minZ) || (cz > maxZ && dz > maxZ)) continue;
      gap = Math.min(gap, distanceBetween(sight, wall));
      if (gap === 0) break;
    }
    return gap;
  }
}

/** The two ends of a street name plate. */
export const plateEnds = ({ at, rotY }: Pick<SignBlade, 'at' | 'rotY'>, scale: number, share = 1): Segment => {
  const half = (SIGN_BLADE.width * scale * share) / 2;
  const [dx, dz] = [Math.cos(rotY) * half, -Math.sin(rotY) * half];
  return [
    [at[0] - dx, at[1] - dz],
    [at[0] + dx, at[1] + dz],
  ];
};

/** Points close enough together that no corner of a wall slips through between two of them. */
function measuringPoints(blade: Pick<SignBlade, 'at' | 'rotY'>, scale: number): Point[] {
  const [a, b] = plateEnds(blade, scale);
  const steps = Math.ceil((SIGN_BLADE.width * scale) / MEASURE);
  return Array.from({ length: steps + 1 }, (_, index) => {
    const share = index / steps;
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  });
}

/** One rider on the way to the crossing who wants to read one street name. */
interface Reader {
  eye: Point;
  /** Direction of travel. */
  ahead: Point;
  /** The name, as an index into the names of the crossing. */
  name: number;
  isOwnStreet: boolean;
  /** Readers of the same name on the same arm, from every distance, are counted together. */
  group: number;
}

function toReaders({ crossings, names }: Junction, streets: readonly Street[]): Reader[] {
  return crossings
    .flatMap((crossing) =>
      crossing.arms
        .filter(({ dir }) => !leadsToAnother(crossing, dir, crossings))
        .map((arm) => ({ ...arm, at: crossing.at })),
    )
    .flatMap(({ at, street, dir }, arm) =>
      names.flatMap((named, name) =>
        READING_DISTANCES.map((distance) => ({
          eye: [at[0] + dir[0] * distance, at[1] + dir[1] * distance] as const,
          ahead: [-dir[0], -dir[1]] as const,
          name,
          isOwnStreet: streets[named.street]!.sign === streets[street]!.sign,
          group: arm * names.length + name,
        })),
      ),
    );
}

/** The short piece of street between two crossings of one junction is no way to approach it. */
const leadsToAnother = ({ at }: Intersection, dir: Point, crossings: readonly Intersection[]): boolean =>
  crossings.some((other) => {
    const [dx, dz] = [other.at[0] - at[0], other.at[1] - at[1]];
    return dx * dir[0] + dz * dir[1] > IN_VIEW * Math.hypot(dx, dz);
  });

const Sight = { Full: 'full', CutByWall: 'cut-by-wall', CutByBalcony: 'cut-by-balcony', None: 'none' } as const;
type Sight = (typeof Sight)[keyof typeof Sight];

/** What one reader sees of a plate, wherever it hangs above the pavement. */
interface View {
  reader: number;
  pastWalls: Sight;
  /** For a plate up between the balconies. */
  pastBalconies: Sight;
}

/** How much of a plate a reader sees past walls and balconies, and whether it faces them enough to be read. */
function lookAt(
  { eye, ahead, isOwnStreet }: Reader,
  blade: SignBlade,
  scale: number,
  around: Surroundings,
): Omit<View, 'reader'> {
  const nothing = { pastWalls: Sight.None, pastBalconies: Sight.None };
  const [dx, dz] = [blade.at[0] - eye[0], blade.at[1] - eye[1]];
  const distance = Math.hypot(dx, dz);
  if (dx * ahead[0] + dz * ahead[1] < IN_VIEW * distance) return nothing;
  const facing = Math.abs(dx * Math.sin(blade.rotY) + dz * Math.cos(blade.rotY)) / distance;
  if (facing < READABLE_ANGLE.ownStreet) return nothing;
  const gaps = SIGHT_POINTS.map((share) => around.gapAlong([eye, plateEnds(blade, scale, share)[1]], BALCONY.depth));
  const inSight = gaps.filter((gap) => gap > 0).length;
  if (inSight === 0) return nothing;
  if (inSight < gaps.length) return { pastWalls: Sight.CutByWall, pastBalconies: Sight.CutByWall };
  const pastWalls = isOwnStreet || facing >= READABLE_ANGLE.crossStreet ? Sight.Full : Sight.None;
  const isClear = gaps.every((gap) => gap >= BALCONY.depth);
  return { pastWalls, pastBalconies: isClear ? pastWalls : Sight.CutByBalcony };
}

/** Height of a plate, for telling whether one can cover another. */
interface Plate {
  top: number;
  bottom: number;
  scale: number;
}
const plateOf = ({ top, scale }: Pick<StreetSign, 'top' | 'scale'>, index: number): Plate => {
  const upper = top - index * SIGN_BLADE.step * scale;
  return { top: upper, bottom: upper - SIGN_BLADE.height * scale, scale };
};

/** A post that fits, and which readers it serves. */
interface Candidate {
  sign: StreetSign;
  /** The names it shows, see `Reader.name`. */
  shown: readonly number[];
  corner: number;
  price: number;
  /** Per plate, indices of the readers who can read it. */
  readers: number[][];
}

/** One street name per arm; the first arm of every distinct name. */
export function namedArms({ arms }: Intersection, streets: readonly Street[]): IntersectionArm[] {
  return [...new Map(arms.toReversed().map((arm) => [streets[arm.street]!.sign, arm])).values()];
}

/** One or more crossings that riders take for one. */
interface Junction {
  crossings: Intersection[];
  names: IntersectionArm[];
}

function toJunctions(intersections: readonly Intersection[], streets: readonly Street[]): Junction[] {
  const signsOf = (crossing: Intersection): string[] =>
    namedArms(crossing, streets).map(({ street }) => streets[street]!.sign);
  const isOneWith = (a: Intersection, b: Intersection): boolean => {
    const [first, second] = [signsOf(a), signsOf(b)];
    const shared = first.filter((sign) => second.includes(sign)).length;
    if (shared === 0) return false;
    const isSame = shared === first.length && shared === second.length;
    const reach = isSame ? ONE_JUNCTION.sameNames : ONE_JUNCTION.sharedName;
    return Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < reach;
  };
  const groups: Intersection[][] = [];
  for (const crossing of intersections) {
    const joined = groups.filter((group) => group.some((other) => isOneWith(crossing, other)));
    for (const group of joined) groups.splice(groups.indexOf(group), 1);
    groups.push([...joined.flat(), crossing]);
  }
  return groups.map((crossings) => ({
    crossings,
    names: namedArms({ at: crossings[0]!.at, arms: crossings.flatMap(({ arms }) => arms) }, streets),
  }));
}

/** Worth of everything the readers in `served` can read. */
function worthOf(served: ReadonlySet<number>, readers: readonly Reader[]): number {
  const counts = new Map<number, { count: number; isOwnStreet: boolean }>();
  for (const index of served) {
    const { group, isOwnStreet } = readers[index]!;
    counts.set(group, { count: (counts.get(group)?.count ?? 0) + 1, isOwnStreet });
  }
  return [...counts.values()].reduce(
    (sum, { count, isOwnStreet }) => sum + (isOwnStreet ? VALUE.ownStreet : VALUE.crossStreet)[count]!,
    0,
  );
}

/** Who can still read anything once these posts stand in front of each other. */
function servedBy(posts: readonly Candidate[], readers: readonly Reader[]): Set<number> {
  const served = new Set<number>();
  for (const post of posts) {
    for (const [index, blade] of post.sign.blades.entries()) {
      const plate = plateOf(post.sign, index);
      const [a, b] = plateEnds(blade, plate.scale, 0.8);
      for (const reader of post.readers[index]!) {
        if (served.has(reader)) continue;
        const { eye } = readers[reader]!;
        const isCovered = posts.some(
          (other) =>
            other !== post &&
            other.sign.blades.some((cover, at) => {
              const { top, bottom, scale } = plateOf(other.sign, at);
              if (bottom >= plate.top || top <= plate.bottom) return false;
              const ends = plateEnds(cover, scale);
              return [a, blade.at, b].some((spot) => distanceBetween([eye, spot], ends) === 0);
            }),
        );
        if (!isCovered) served.add(reader);
      }
    }
  }
  return served;
}

const CORNERS = [
  [1, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
] as const;
/** Name posts at every junction, where riders from all sides can read them in time. */
export function placeStreetSigns(
  streets: readonly Street[],
  byways: readonly Byway[],
  intersections: readonly Intersection[],
  solids: readonly Ring[],
  isDriven: (at: Point) => boolean = () => false,
): StreetSign[] {
  // Unnamed pedestrian ways are paved places: a post may stand there.
  const roads = new RoadIndex([...streets, ...byways.filter(({ surface }) => surface === StreetSurface.Asphalt)]);
  return toJunctions(intersections, streets).flatMap((junction) => {
    if (junction.names.length < 2) return [];
    const readers = toReaders(junction, streets);
    const candidates = junction.crossings.flatMap((crossing, index) => {
      const around = new Surroundings(crossing.at, solids, roads, isDriven);
      return CORNERS.flatMap((_, corner) =>
        findCandidates(corner, index * CORNERS.length, crossing, junction.names, readers, streets, around),
      );
    });
    return choosePosts(candidates, junction.names.length, readers).map(({ sign }) => sign);
  });
}

/** Everything that fits on one corner. Of those that serve the same readers, only the cheapest. */
function findCandidates(
  corner: number,
  firstCorner: number,
  crossing: Intersection,
  names: readonly IntersectionArm[],
  readers: readonly Reader[],
  streets: readonly Street[],
  around: Surroundings,
): Candidate[] {
  const [first, second] = namedArms(crossing, streets);
  if (!first || !second) return [];
  const { at } = crossing;
  const sine = Math.max(FLATTEST, Math.abs(first.dir[0] * second.dir[1] - first.dir[1] * second.dir[0]));
  const [alongFirst, alongSecond] = CORNERS[corner]!;
  const best = new Map<string, Candidate>();
  for (const { fromKerb, price: awkward } of FROM_KERB) {
    const a = (alongFirst * (streets[second.street]!.width / 2 + fromKerb)) / sine;
    const b = (alongSecond * (streets[first.street]!.width / 2 + fromKerb)) / sine;
    const out: Point = [first.dir[0] * a + second.dir[0] * b, first.dir[1] * a + second.dir[1] * b];
    const post: Point = [at[0] + out[0], at[1] + out[1]];
    if (around.isOnRoad(post, Math.max(0, -fromKerb) + 0.1) || around.gapAt(post) < POST_CLEARANCE) continue;
    if (around.isIndoors(post) || around.isDriven(post)) continue;
    for (const { scale, price: small } of SCALES) {
      const poses = names.map((named, name) => posesOf(post, out, named, name, scale, readers, around));
      for (const mount of MOUNTS) {
        const fitting = poses.map((ways) => ways.filter((pose) => isFree(pose, mount, around)));
        const rows = Array.from({ length: NAMES_PER_POST }, (_, row) => {
          const plate = plateOf({ top: mount.top, scale }, row);
          return fitting.map((ways) => hangPlate(ways, plate, readers));
        });
        for (const shown of groupsOf(names.length)) {
          const blades = shown.map((name, row) => rows[row]![name]);
          if (!blades.every((blade) => blade !== undefined)) continue;
          const price = awkward + small + mount.price + blades.reduce((sum, blade) => sum + blade.price, 0);
          const key = [shown.join(), ...blades.map(({ served }) => served.join())].join('|');
          if ((best.get(key)?.price ?? Infinity) <= price) continue;
          best.set(key, {
            sign: { at: post, top: mount.top, scale, blades: blades.map(({ blade }) => blade) },
            shown,
            corner: firstCorner + corner,
            price,
            readers: blades.map(({ served }) => served),
          });
        }
      }
    }
  }
  return [...best.values()];
}

/** Every set of names that can share a post. */
const groupsOf = (count: number): number[][] =>
  Array.from({ length: count }, (_, first) => [
    [first],
    ...Array.from({ length: count - first - 1 }, (__, offset) => [first, first + offset + 1]),
  ]).flat();

/** Every way to spread these names over posts, each of them on one post only. */
function spreadsOf(names: readonly number[]): number[][][] {
  const [first, ...rest] = names;
  if (first === undefined) return [[]];
  return [
    ...spreadsOf(rest).map((spread) => [[first], ...spread]),
    ...rest.flatMap((other) =>
      spreadsOf(rest.filter((name) => name !== other)).map((spread) => [[first, other], ...spread]),
    ),
  ];
}

/** One way to hang a plate on a post. Measured once, on demand, for every height it could hang at. */
interface Pose {
  blade: SignBlade;
  price: number;
  points: Point[];
  gap: () => number;
  views: () => View[];
}

function posesOf(
  post: Point,
  out: Point,
  { street, dir }: IntersectionArm,
  name: number,
  scale: number,
  readers: readonly Reader[],
  around: Surroundings,
): Pose[] {
  // Away from the crossing, on the side of the street where this corner is.
  const outward = Math.sign(dir[0] * out[0] + dir[1] * out[1]) || 1;
  const half = (SIGN_BLADE.width * scale) / 2;
  return POSES.map(({ twist, hang, price }) => {
    const rotY = Math.atan2(-dir[1], dir[0]) + twist;
    const shift = hang * half * outward;
    const blade: SignBlade = { street, at: [post[0] + Math.cos(rotY) * shift, post[1] - Math.sin(rotY) * shift], rotY };
    const points = measuringPoints(blade, scale);
    return {
      blade,
      price,
      points,
      gap: once(() => Math.min(...points.map((point) => around.gapAt(point)))),
      views: once(() =>
        readers.flatMap((reader, index) =>
          reader.name === name ? [{ reader: index, ...lookAt(reader, blade, scale, around) }] : [],
        ),
      ),
    };
  });
}

function once<T>(measure: () => T): () => T {
  let known: { value: T } | undefined;
  return () => (known ??= { value: measure() }).value;
}

/** The post is not indoors: then a plate cannot get in without coming close to a wall. */
const isFree = ({ gap, points }: Pose, { clearance, overRoad }: Mount, around: Surroundings): boolean =>
  gap() >= clearance && !points.some((point) => around.isOnRoad(point, overRoad));

/** Hangs a plate the way most riders can read it, or reports that there is no way. */
function hangPlate(
  poses: readonly Pose[],
  { top }: Plate,
  readers: readonly Reader[],
): { blade: SignBlade; price: number; served: number[] } | undefined {
  let best: { blade: SignBlade; price: number; served: number[]; worth: number } | undefined;
  for (const { blade, price, views } of poses) {
    const served: number[] = [];
    let total: number = price;
    for (const { reader, pastWalls, pastBalconies } of views()) {
      const sight = top > BALCONY.from ? pastBalconies : pastWalls;
      if (sight === Sight.Full) served.push(reader);
      else if (sight === Sight.CutByWall) total += CUT_PRICE.wall;
      else if (sight === Sight.CutByBalcony) total += CUT_PRICE.balcony;
    }
    const worth = worthOf(new Set(served), readers) - total;
    if (!best || worth > best.worth) best = { blade, price: total, served, worth };
  }
  return best;
}

/** The posts that together show every name once and help riders most. */
function choosePosts(candidates: readonly Candidate[], names: number, readers: readonly Reader[]): Candidate[] {
  const byNames = Map.groupBy(candidates, ({ shown }) => shown.join());
  let best: { posts: Candidate[]; worth: number } = { posts: [], worth: -Infinity };
  for (const spread of spreadsOf(Array.from({ length: names }, (_, name) => name))) {
    let posts: Candidate[] = [];
    let worth = 0;
    for (const shown of spread) {
      let next: typeof best = { posts: [], worth: -Infinity };
      for (const candidate of byNames.get(shown.join()) ?? []) {
        if (posts.some(({ corner }) => corner === candidate.corner)) continue;
        const together = [...posts, candidate];
        const price = together.reduce((sum, post) => sum + post.price + POST_PRICE, 0);
        const total = worthOf(servedBy(together, readers), readers) - price;
        if (total > next.worth) next = { posts: together, worth: total };
      }
      ({ posts, worth } = next);
      if (posts.length === 0) break;
    }
    if (posts.length > 0 && worth > best.worth) best = { posts, worth };
  }
  return best.posts;
}
