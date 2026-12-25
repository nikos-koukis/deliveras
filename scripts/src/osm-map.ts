import { clipRing, grow, type Bounds, type Point } from '@deliveras/shared';
import { distanceToSegment, signedArea, type Ring } from './planar.ts';

type Position = readonly [lon: number, lat: number, ...rest: number[]];

export interface Feature {
  properties: Record<string, unknown>;
  geometry:
    | { type: 'Point'; coordinates: Position }
    | { type: 'LineString'; coordinates: Position[] }
    | { type: 'Polygon'; coordinates: Position[][] }
    | { type: 'MultiPolygon'; coordinates: Position[][][] };
}

/** Plateia Georgiou, the world origin. */
const ORIGIN = { lat: 38.2463, lon: 21.735 } as const;
const METRES_PER_DEGREE = 111_320;
/** The street grid is turned this much from true north; undoing it puts the sea at -z. */
const GRID_ANGLE = (-45.8 * Math.PI) / 180;

/** From the port to just past Psila Alonia. */
export const BOUNDS: Bounds = { minX: -620, maxX: 520, minZ: -420, maxZ: 560 };
/** Streets are drawn in full this far past the bounds. */
const STREET_REACH = 85;
export const STREET_AREA = grow(BOUNDS, STREET_REACH);
/** Beyond that, plain buildings and strips of road up to here. */
const OUTSKIRTS_REACH = 260;
export const OUTSKIRTS_AREA = grow(BOUNDS, OUTSKIRTS_REACH);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * Reads a GeoJSON FeatureCollection, e.g. an overpass-turbo export, keeping only
 * the point, line and polygon features the city needs.
 */
export function parseGeoJson(text: string): Feature[] {
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    throw new Error('Expected a GeoJSON FeatureCollection');
  }
  return data.features.filter((feature: unknown): feature is Feature => {
    if (!isRecord(feature) || !isRecord(feature.properties) || !isRecord(feature.geometry)) return false;
    return ['Point', 'LineString', 'Polygon', 'MultiPolygon'].includes(String(feature.geometry.type));
  });
}

/** Longitude/latitude → world metres, turned so the sea is north. */
export function project(lon: number, lat: number): Point {
  const east = (lon - ORIGIN.lon) * METRES_PER_DEGREE * Math.cos((ORIGIN.lat * Math.PI) / 180);
  const north = (lat - ORIGIN.lat) * METRES_PER_DEGREE;
  const cos = Math.cos(-GRID_ANGLE);
  const sin = Math.sin(-GRID_ANGLE);
  return [east * sin + north * cos, east * cos - north * sin];
}

/** True east on the turned grid: where the altar of a church points. */
export const EAST: Point = [Math.sin(-GRID_ANGLE), Math.cos(-GRID_ANGLE)];

export const isWithin = ([x, z]: Point, { minX, maxX, minZ, maxZ }: Bounds): boolean =>
  x >= minX && x <= maxX && z >= minZ && z <= maxZ;

export const isInBounds = (point: Point, margin = 0): boolean => isWithin(point, grow(BOUNDS, margin));

export const toPath = (positions: readonly Position[]): Point[] => positions.map(([lon, lat]) => project(lon, lat));

export const toClockwise = (ring: Point[]): Point[] => (signedArea(ring) < 0 ? ring.toReversed() : ring);

/** The outer rings of an area, clockwise and not closed. Holes are ignored. */
export function ringsOf({ geometry }: Feature): Point[][] {
  const closed =
    geometry.type === 'Polygon'
      ? [geometry.coordinates[0]]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates.map(([outer]) => outer)
        : // Overpass exports closed ways without area tags as lines.
          geometry.type === 'LineString'
          ? [geometry.coordinates]
          : [];
  return closed.flatMap((ring) => (ring && ring.length >= 4 ? [toClockwise(toPath(ring.slice(0, -1)))] : []));
}

export const areaOf = (ring: Ring): number => Math.abs(signedArea(ring)) / 2;

export const centreOf = (ring: Ring): Point => {
  const [x, z] = ring.reduce<Point>(([sx, sz], [px, pz]) => [sx + px, sz + pz], [0, 0]);
  return [x / ring.length, z / ring.length];
};

/** Areas cut to where the ground is drawn in full. */
export const clipToStreets = (ring: Point[]): Point[][] => {
  const clipped = clipRing(ring, STREET_AREA);
  return clipped.length > 0 ? [clipped] : [];
};

/** Drops points that are within `tolerance` metres of the line between their neighbours (Douglas–Peucker). */
export function simplify(path: readonly Point[], tolerance: number): Point[] {
  if (path.length < 3) return [...path];
  const [first, last] = [path[0]!, path.at(-1)!];
  let [worst, farthest] = [0, 0];
  for (const [index, point] of path.entries()) {
    const away = distanceToSegment(point, first, last);
    if (away > farthest) [worst, farthest] = [index, away];
  }
  if (farthest <= tolerance) return [first, last];
  return [...simplify(path.slice(0, worst + 1), tolerance).slice(0, -1), ...simplify(path.slice(worst), tolerance)];
}
