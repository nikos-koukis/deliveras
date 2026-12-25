import { LandmarkKind, type Landmark, type Point } from '@deliveras/shared';
import {
  areaOf,
  centreOf,
  EAST,
  isInBounds,
  isWithin,
  OUTSKIRTS_AREA,
  project,
  ringsOf,
  simplify,
  type Feature,
} from './osm-map.ts';
import { boxAround, distanceToRing, edgeNormal, isInsideRing, type Ring } from './planar.ts';

/** Alongside the west pier, bow out to sea. */
const FERRY_BERTH: Point = [-254, -484];
/** Used when the map has no outline of the castle. */
const CASTLE = { lat: 38.2449, lon: 21.742 } as const;
const APOLLON = 'Απόλλων';
const ODEON = 'Ωδείο';
/** A church points east; which of its sides that is matters less when one is clearly longer. */
const LONG_SIDE_BONUS = 1.3;
const DOMELESS = new Set(['catholic', 'anglican', 'protestant', 'evangelical']);
/** Corners of the castle walls closer to a straight line than this are left out. */
const WALL_DETAIL = 2.2;
/** Smaller things on an excavation are ticket booths. */
const MIN_RUIN_AREA = 25;

const facing = ([nx, nz]: Point): number => Math.atan2(nx, nz);
const named = ({ properties }: Feature, text: string): boolean => String(properties.name).includes(text);

/** The Apollon theatre on the main square. */
const isTheatre = (feature: Feature): boolean => feature.properties.amenity === 'theatre' && named(feature, APOLLON);
const isOdeon = (feature: Feature): boolean => feature.properties.building !== undefined && named(feature, ODEON);
const isChurch = ({ properties }: Feature): boolean =>
  properties.amenity === 'place_of_worship' && properties.building !== undefined;
const isLighthouse = ({ properties }: Feature): boolean => properties.man_made === 'lighthouse';
const isCastleWall = ({ properties }: Feature): boolean => properties.barrier === 'city_wall';

/** Buildings with a model of their own, which the block builder must leave alone. */
export const hasOwnModel = (feature: Feature): boolean =>
  isTheatre(feature) || isOdeon(feature) || isChurch(feature) || isLighthouse(feature) || isCastleWall(feature);

export interface LandmarkPlan {
  landmarks: Landmark[];
  /** Outlines that riders cannot enter. */
  solids: Point[][];
  /** Whether a building belongs to an excavation or the castle, and is not a building of today. */
  isRelic: (feature: Feature, centre: Point) => boolean;
}

/** The old raisin factory is listed as an ancient monument, but it is a real building. */
const isFactory = ({ properties }: Feature): boolean => properties.building === 'industrial';

function toChurch({ properties }: Feature, ring: Point[]): Landmark {
  const { centre, along, length, width } = boxAround(ring);
  const across: Point = [-along[1], along[0]];
  const sides = [along, across].flatMap(([x, z], index) =>
    [1, -1].map((sign) => ({
      altar: [x * sign, z * sign] as const,
      isLong: index === 0,
      score: (x * EAST[0] + z * EAST[1]) * sign * (index === 0 ? LONG_SIDE_BONUS : 1),
    })),
  );
  const best = sides.reduce((a, b) => (b.score > a.score ? b : a));
  return {
    kind: LandmarkKind.Church,
    at: centre,
    // Models look towards +z: the entrance, opposite the altar.
    rotY: facing([-best.altar[0], -best.altar[1]]),
    size: best.isLong ? [width, length] : [length, width],
    hasDome: !DOMELESS.has(String(properties.denomination)),
  };
}

/** The Roman Odeon is half a circle: its straight side is the longest edge and looks at the stage. */
function toOdeon(ring: Point[]): Landmark {
  let [longest, length] = [0, 0];
  for (let index = 0; index < ring.length; index += 1) {
    const [a, b] = [ring[index]!, ring[(index + 1) % ring.length]!];
    const edge = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (edge > length) [longest, length] = [index, edge];
  }
  const [a, b] = [ring[longest]!, ring[(longest + 1) % ring.length]!];
  const normal = edgeNormal(ring, longest);
  const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const depth = Math.max(...ring.map(([x, z]) => (middle[0] - x) * normal[0] + (middle[1] - z) * normal[1]));
  return { kind: LandmarkKind.Odeon, at: middle, rotY: facing(normal), size: [length, depth] };
}

/** The castle on its hill: from the foot of the slope up to the line of the walls. */
function readCastle(features: readonly Feature[]): Landmark {
  const walls = features.find(isCastleWall);
  const site = features.find(({ properties }) => properties.historic === 'castle');
  const [outline, foot] = [walls && ringsOf(walls)[0], site && ringsOf(site)[0]];
  if (!outline || !foot) return { kind: LandmarkKind.Castle, at: project(CASTLE.lon, CASTLE.lat), rotY: 0 };
  // A ring has no ends: cut it at two far corners and simplify each half.
  const half = Math.floor(outline.length / 2);
  const line = [
    ...simplify(outline.slice(0, half + 1), WALL_DETAIL).slice(0, -1),
    ...simplify([...outline.slice(half), outline[0]!], WALL_DETAIL).slice(0, -1),
  ];
  // Where the walls touch the fence the slope still needs a little room.
  const isInside = (point: Point): boolean => isInsideRing(point, foot) && distanceToRing(point, foot) > 0.5;
  return { kind: LandmarkKind.Castle, at: centreOf(foot), rotY: 0, outline: line.filter(isInside), foot };
}

const boxOf = (ring: Ring): { at: Point; width: number; depth: number } => {
  const [xs, zs] = [ring.map(([x]) => x), ring.map(([, z]) => z)];
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { at: [(minX + maxX) / 2, (minZ + maxZ) / 2], width: maxX - minX, depth: maxZ - minZ };
};

export function readLandmarks(features: readonly Feature[]): LandmarkPlan {
  const castle = readCastle(features);
  const landmarks: Landmark[] = [castle, { kind: LandmarkKind.Ferry, at: FERRY_BERTH, rotY: 0 }];
  const solids: Point[][] = castle.foot ? [castle.foot] : [];
  const digs = features
    .filter(({ properties }) => properties.historic === 'archaeological_site' && !properties.landuse)
    .flatMap(ringsOf);
  const isInDig = (feature: Feature, centre: Point): boolean =>
    !isFactory(feature) && digs.some((dig) => isInsideRing(centre, dig));

  for (const feature of features) {
    for (const ring of ringsOf(feature)) {
      const centre = centreOf(ring);
      if (!isWithin(centre, OUTSKIRTS_AREA)) continue;
      const isNear = isInBounds(centre, 30);
      if (isLighthouse(feature)) {
        const { at, width, depth } = boxOf(ring);
        landmarks.push({ kind: LandmarkKind.Lighthouse, at, rotY: 0, size: [width, depth] });
      } else if (isChurch(feature)) {
        landmarks.push(toChurch(feature, ring));
        if (isNear) solids.push(ring);
      } else if (!isInBounds(centre)) {
        continue;
      } else if (feature.properties.amenity === 'fountain') {
        const { at, width, depth } = boxOf(ring);
        landmarks.push({ kind: LandmarkKind.Fountain, at, rotY: 0, size: [width, depth] });
      } else if (isTheatre(feature)) {
        // The theatre looks west, onto the square.
        const { at, width, depth } = boxOf(ring);
        landmarks.push({ kind: LandmarkKind.Theatre, at, rotY: -Math.PI / 2, size: [depth, width] });
        solids.push(ring);
      } else if (isOdeon(feature)) {
        landmarks.push(toOdeon(ring));
        solids.push(ring);
      } else if (
        feature.properties.building &&
        !isCastleWall(feature) &&
        areaOf(ring) > MIN_RUIN_AREA &&
        isInDig(feature, centre)
      ) {
        landmarks.push({ kind: LandmarkKind.Ruin, at: centre, rotY: 0, outline: ring });
        solids.push(ring);
      }
    }
  }
  return {
    landmarks,
    solids,
    isRelic: (feature, centre) =>
      isInDig(feature, centre) || (castle.foot !== undefined && isInsideRing(centre, castle.foot)),
  };
}
