import { clipRing, GreenKind, StreetSurface, type Byway, type Green, type Point } from '@deliveras/shared';
import {
  clipToStreets,
  isWithin,
  OUTSKIRTS_AREA,
  ringsOf,
  STREET_AREA,
  toClockwise,
  toPath,
  type Feature,
} from './osm-map.ts';
import { clipPath } from './planar.ts';

/** Drivable `highway` classes → kerb-to-kerb width. */
export const ROAD_WIDTHS: Readonly<Record<string, number>> = {
  primary: 10,
  secondary: 8,
  tertiary: 7,
  residential: 6,
  unclassified: 6,
  living_street: 6,
  pedestrian: 7,
};
const SERVICE_WIDTH = 4.5;
/** Squares often have a net of short pedestrian ways across them: paths, not streets. */
const UNNAMED_PEDESTRIAN_WIDTH = 5;
const TRAILS = new Set(['footway', 'steps', 'path']);
/** Pavements and zebra crossings are drawn along every street already. */
const STREET_FOOTWAYS = new Set(['sidewalk', 'crossing', 'traffic_island']);

/** The quays: all land north of the avenue along the sea. */
const QUAY = { ...OUTSKIRTS_AREA, minX: -620, maxZ: -313 };

/** Far corners that close the coastline into land. The hills behind the city start before the last row. */
const EAST_SHORE: Point = [4_500, -2_200];
const WEST_SHORE: Point = [-4_500, 1_700];
const INLAND_Z = 2_100;

/** Named streets keep their own list: they have signs, addresses and traffic. */
export const isNamedStreet = ({ properties }: Feature): boolean =>
  ROAD_WIDTHS[String(properties.highway)] !== undefined && typeof properties.name === 'string';

const surfaceOf = (highway: unknown): StreetSurface =>
  highway === 'pedestrian' ? StreetSurface.Pedestrian : StreetSurface.Asphalt;

/** Roads without a name, and every service road. */
export function readByways(features: readonly Feature[]): Byway[] {
  return features.flatMap((feature) => {
    const { properties, geometry } = feature;
    const { highway } = properties;
    if (geometry.type !== 'LineString' || isNamedStreet(feature)) return [];
    const width =
      highway === 'service'
        ? SERVICE_WIDTH
        : highway === 'pedestrian'
          ? UNNAMED_PEDESTRIAN_WIDTH
          : ROAD_WIDTHS[String(highway)];
    if (width === undefined) return [];
    const paths = clipPath(toPath(geometry.coordinates), STREET_AREA);
    return paths.length > 0 ? [{ surface: surfaceOf(highway), width, paths }] : [];
  });
}

export function readTrails(features: readonly Feature[]): Point[][] {
  return features.flatMap(({ properties, geometry }) => {
    if (geometry.type !== 'LineString' || !TRAILS.has(String(properties.highway))) return [];
    if (STREET_FOOTWAYS.has(String(properties.footway))) return [];
    return clipPath(toPath(geometry.coordinates), STREET_AREA);
  });
}

export function readRails(features: readonly Feature[]): Point[][] {
  return features.flatMap(({ properties, geometry }) =>
    geometry.type === 'LineString' && ['narrow_gauge', 'rail'].includes(String(properties.railway))
      ? clipPath(toPath(geometry.coordinates), STREET_AREA)
      : [],
  );
}

/** Roads of the city past the drawn streets. They start where the streets stop. */
export function readOuterRoads(features: readonly Feature[]): Byway[] {
  return features.flatMap(({ properties, geometry }) => {
    const width = ROAD_WIDTHS[String(properties.highway)];
    if (geometry.type !== 'LineString' || width === undefined) return [];
    const paths = clipPath(toPath(geometry.coordinates), OUTSKIRTS_AREA).filter(
      (path) => !path.every((point) => isWithin(point, STREET_AREA)),
    );
    return paths.length > 0 ? [{ surface: surfaceOf(properties.highway), width, paths }] : [];
  });
}

/** Open car parks. Some also carry a `building` tag: those are garages. */
export const isCarPark = ({ properties }: Feature): boolean =>
  properties.amenity === 'parking' && !properties.building && properties.parking !== 'multi-storey';

export const readCarParks = (features: readonly Feature[]): Point[][] =>
  features.filter(isCarPark).flatMap((feature) => ringsOf(feature).flatMap(clipToStreets));

export function readQuays(land: readonly Point[][]): Point[][] {
  return land.flatMap((ring) => {
    const quay = clipRing(ring, QUAY);
    return quay.length > 0 ? clipToStreets(quay) : [];
  });
}

function greenKind({ properties }: Feature): GreenKind | undefined {
  const { historic, landuse, leisure, natural } = properties;
  if (historic === 'archaeological_site' || historic === 'castle') return GreenKind.Wild;
  if (landuse === 'forest' || landuse === 'brownfield') return GreenKind.Wild;
  if (natural === 'wood' || natural === 'scrub' || natural === 'grassland') return GreenKind.Wild;
  if (leisure === 'park' || leisure === 'garden' || landuse === 'grass') return GreenKind.Lawn;
  return undefined;
}

/** Parks and lawns first, so the dry ground of an excavation inside a park wins. */
export function readGreens(features: readonly Feature[]): Green[] {
  const greens = features.flatMap((feature) => {
    const kind = greenKind(feature);
    if (!kind || feature.properties.building) return [];
    return ringsOf(feature)
      .flatMap(clipToStreets)
      .map((outline) => ({ kind, outline }));
  });
  return [
    ...greens.filter(({ kind }) => kind === GreenKind.Lawn),
    ...greens.filter(({ kind }) => kind === GreenKind.Wild),
  ];
}

/** Joins the coastline into the outline of the mainland, followed by separate moles. */
export function readLand(features: readonly Feature[]): Point[][] {
  const key = ([x, z]: Point): string => `${x.toFixed(1)}:${z.toFixed(1)}`;
  const moles: Point[][] = [];
  const coast: Point[][] = [];
  for (const feature of features) {
    if (feature.properties.natural !== 'coastline') continue;
    if (feature.geometry.type !== 'LineString') moles.push(...ringsOf(feature));
    else {
      const path = toPath(feature.geometry.coordinates);
      // Some exporters write an island as a line that ends where it starts.
      if (path.length > 3 && key(path[0]!) === key(path.at(-1)!)) moles.push(toClockwise(path.slice(0, -1)));
      else coast.push(path);
    }
  }
  const [first, ...rest] = coast;
  if (!first) throw new Error('The GeoJSON has no coastline: export it with the query in the README');
  let shore = first;
  for (let joined = true; joined;) {
    joined = false;
    for (const [index, piece] of rest.entries()) {
      if (key(piece[0]!) === key(shore.at(-1)!)) shore = [...shore, ...piece.slice(1)];
      else if (key(piece.at(-1)!) === key(shore[0]!)) shore = [...piece, ...shore.slice(1)];
      else continue;
      rest.splice(index, 1);
      joined = true;
      break;
    }
  }
  // OpenStreetMap draws coastlines with the land on the left: here, from east to west.
  const mainland = [EAST_SHORE, ...shore, WEST_SHORE, [WEST_SHORE[0], INLAND_Z], [EAST_SHORE[0], INLAND_Z]] as const;
  return [toClockwise([...mainland]), ...moles];
}
