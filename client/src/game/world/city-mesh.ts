import { Side, type Building, type Point } from '@deliveras/shared';
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  ShapeUtils,
  Vector2,
  Vector3,
  type ColorRepresentation,
} from 'three';
import { FACADE, WallStyle, WITHOUT_SHOPS } from './facade-material.ts';

const toColor = (value: ColorRepresentation): Color => new Color(value);
/** Sun-bleached Greek plaster; `Building.tint` picks one. */
const FACADE_TINTS = [
  '#d9ccb0',
  '#d3b999',
  '#cda97a',
  '#cbab9f',
  '#b9c0c0',
  '#c3c5b2',
  '#dfdacd',
  '#c48f70',
  '#d8c587',
  '#c9baa2',
].map(toColor);
const PARTY_WALL_SHADE = 0.8;
const AWNING_TINTS = ['#a4582c', '#3f6b58', '#8c3b33', '#c9bb97', '#3f5f80', '#d8d3c4', '#7d6a45'].map(toColor);
const RAIL_TINTS = ['#2b2e30', '#4b3525', '#8d9294', '#23382f'].map(toColor);
const PANEL_TINTS = ['#cfc8ba', '#b7a58a', '#c9c9c4'].map(toColor);

/** Walls go on below the pavement, so none shows a gap where the ground beside it is lower. */
const FOOTING = -0.4;
const TILE_ROOF_RISE = 1.9;
const PARAPET = { height: 0.95, thickness: 0.22 } as const;
/** Buildings are grouped into squares of this size, so off-screen parts of the city are culled. */
const CHUNK = 170;
const NEOCLASSICAL = 0;
const LONG_BALCONIES = 2;
export const BALCONY_DEPTH = 1.15;

/** Copies of one small model, all in the same part of the city. */
export interface Copies {
  matrices: Matrix4[];
  colors: Color[];
}
const createCopies = (): Copies => ({ matrices: [], colors: [] });

export const DETAILS = [
  'slabs',
  'rails',
  'panels',
  'awnings',
  'coolers',
  'heaters',
  'cornices',
  'huts',
  'antennas',
] as const;
export type Detail = (typeof DETAILS)[number];

export interface CityChunk {
  id: string;
  walls: BufferGeometry;
  roofs: BufferGeometry | null;
  tiles: BufferGeometry | null;
  details: Readonly<Record<Detail, Copies>>;
}

/** Cheap stable hash → [0, 1), so details do not need to be stored in the world file. */
function hash(x: number, z: number, salt: number): number {
  const value = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43_758.5453;
  return value - Math.floor(value);
}
const pickFrom = (colors: readonly Color[], share: number): Color => colors[Math.floor(share * colors.length)]!;

const UP = new Vector3(0, 1, 0);
const matrixAt = (
  x: number,
  y: number,
  z: number,
  rotY: number,
  scale: readonly [number, number, number] = [1, 1, 1],
): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, rotY), new Vector3(...scale));

type Corner = readonly [number, number, number];

/** Walls carry the numbers the facade shader needs instead of texture coordinates. */
class WallMesh {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly spots: number[] = [];
  private readonly walls: number[] = [];
  private readonly indices: number[] = [];

  /** Corners counter-clockwise from the bottom left; `spot` is the bottom left in wall metres. */
  add(
    corners: readonly [Corner, Corner, Corner, Corner],
    normal: Corner,
    color: Color,
    size: readonly [width: number, bottom: number, top: number],
    wall: readonly [length: number, height: number, seed: number, style: number],
  ): void {
    const base = this.positions.length / 3;
    const [width, bottom, top] = size;
    for (const corner of corners) {
      this.positions.push(...corner);
      this.normals.push(...normal);
      this.colors.push(color.r, color.g, color.b);
      this.walls.push(...wall);
    }
    this.spots.push(0, bottom, width, bottom, width, top, 0, top);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('aSpot', new Float32BufferAttribute(this.spots, 2));
    geometry.setAttribute('aWall', new Float32BufferAttribute(this.walls, 4));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

/** Triangles with UVs in metres. */
class RoofMesh {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];

  add(corners: readonly [Vector3, Vector3, Vector3], uvs: ReadonlyArray<readonly [number, number]>): void {
    const [a, b, c] = corners;
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const [index, corner] of corners.entries()) {
      this.positions.push(corner.x, corner.y, corner.z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.uvs.push(...uvs[index]!);
    }
  }

  build(): BufferGeometry | null {
    if (this.positions.length === 0) return null;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    return geometry;
  }
}

interface ChunkBuilder {
  walls: WallMesh;
  roofs: RoofMesh;
  tiles: RoofMesh;
  details: Record<Detail, Copies>;
}

interface Surroundings {
  isBackdrop: boolean;
  /** Signs on the pavement and how far they reach. No awning goes up where it would run into one. */
  signs: ReadonlyArray<{ at: Point; reach: number }>;
}

/**
 * Turns the footprints into walls, roofs and the instance transforms of everything bolted onto them.
 * A backdrop has only walls and roofs: nobody gets close enough to miss the rest.
 */
export function buildCityMesh(
  buildings: readonly Building[],
  { isBackdrop = false, signs = [] }: Partial<Surroundings> = {},
): CityChunk[] {
  const chunks = new Map<string, ChunkBuilder>();
  for (const building of buildings) {
    const [x, z] = building.footprint[0]!;
    const id = `${Math.floor(x / CHUNK)}:${Math.floor(z / CHUNK)}`;
    let chunk = chunks.get(id);
    if (!chunk) {
      chunk = {
        walls: new WallMesh(),
        roofs: new RoofMesh(),
        tiles: new RoofMesh(),
        details: Object.fromEntries(DETAILS.map((detail) => [detail, createCopies()])) as Record<Detail, Copies>,
      };
      chunks.set(id, chunk);
    }
    addBuilding(building, chunk, { isBackdrop, signs });
  }
  return [...chunks].map(([id, { walls, roofs, tiles, details }]) => ({
    id,
    walls: walls.build(),
    roofs: roofs.build(),
    tiles: tiles.build(),
    details,
  }));
}

function put({ matrices, colors }: Copies, matrix: Matrix4, color: Color): void {
  matrices.push(matrix);
  colors.push(color);
}

function addBuilding(building: Building, chunk: ChunkBuilder, { isBackdrop, signs }: Surroundings): void {
  const { footprint, height, facade, sides } = building;
  const { walls, details } = chunk;
  const [seedX, seedZ] = footprint[0]!;
  const seed = hash(seedX, seedZ, 1);
  const tint = FACADE_TINTS[building.tint % FACADE_TINTS.length]!.clone().multiplyScalar(
    0.88 + 0.2 * hash(seedX, seedZ, 2),
  );
  const partyWall = tint.clone().multiplyScalar(PARTY_WALL_SHADE);
  const hasTiles = facade === NEOCLASSICAL && footprint.length === 4;
  const top = hasTiles ? height : height + PARAPET.height;

  for (const [index, a] of footprint.entries()) {
    const b = footprint[(index + 1) % footprint.length]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.05) continue;
    const normal = [(b[1] - a[1]) / length, 0, -(b[0] - a[0]) / length] as const;
    /** Seen from the street, the edge runs from b (left) to a (right). */
    const at = (along: number, out: number): Point => [
      b[0] + ((a[0] - b[0]) * along) / length + normal[0] * out,
      b[1] + ((a[1] - b[1]) * along) / length + normal[2] * out,
    ];
    const side = sides[index];
    const hasView = side === Side.Front || side === Side.Open;
    const style = hasView
      ? facade + 1 + (side === Side.Open ? WITHOUT_SHOPS : 0)
      : side === Side.Back
        ? WallStyle.Back
        : WallStyle.Party;
    const wall = [length, height, seed, style] as const;
    const [left, right] = [at(0, 0), at(length, 0)];
    walls.add(
      [
        [left[0], FOOTING, left[1]],
        [right[0], FOOTING, right[1]],
        [right[0], top, right[1]],
        [left[0], top, left[1]],
      ],
      normal,
      side === Side.Party ? partyWall : tint,
      [length, FOOTING, top],
      wall,
    );
    if (isBackdrop) continue;
    const rotY = Math.atan2(normal[0], normal[2]);
    if (!hasTiles) addParapet(walls, at, length, normal, height, partyWall, seed);
    if (!hasView || length < 2) continue;

    const [midX, midZ] = at(length / 2, 0);
    const trim = tint.clone().lerp(new Color('#d9d4c8'), 0.6);
    // Neoclassical houses end in a heavy cornice, blocks of flats in the edge of the roof slab.
    const cornice =
      facade === NEOCLASSICAL ? ([0.38, 0.42, height - 0.36] as const) : ([0.3, 0.16, height - 0.1] as const);
    put(details.cornices, matrixAt(midX, cornice[2], midZ, rotY, [length + 0.1, cornice[1], cornice[0]]), trim);
    if (height > FACADE.groundFloor + 1) addBalconies(building, details, { at, length, rotY, index, seed, trim });
    if (side === Side.Front) addShopAwnings(details, { at, length, rotY, index, seed }, signs);
  }
  if (hasTiles) addTileRoof(building, chunk.tiles);
  else addFlatRoof(building, chunk, isBackdrop);
}

/** The inside and the top of the low wall round a flat roof. */
function addParapet(
  walls: WallMesh,
  at: (along: number, out: number) => Point,
  length: number,
  [nx, , nz]: Corner,
  height: number,
  color: Color,
  seed: number,
): void {
  const top = height + PARAPET.height;
  const [outerLeft, outerRight] = [at(0, 0), at(length, 0)];
  const [innerLeft, innerRight] = [at(0, -PARAPET.thickness), at(length, -PARAPET.thickness)];
  const blank = [length, height, seed, WallStyle.Party] as const;
  // Counted from the roof, so the inside is not as clean or dark as the street level.
  const size = [length, 4, 4 + PARAPET.height] as const;
  walls.add(
    [
      [innerRight[0], height, innerRight[1]],
      [innerLeft[0], height, innerLeft[1]],
      [innerLeft[0], top, innerLeft[1]],
      [innerRight[0], top, innerRight[1]],
    ],
    [-nx, 0, -nz],
    color,
    size,
    blank,
  );
  walls.add(
    [
      [outerLeft[0], top, outerLeft[1]],
      [outerRight[0], top, outerRight[1]],
      [innerRight[0], top, innerRight[1]],
      [innerLeft[0], top, innerLeft[1]],
    ],
    [0, 1, 0],
    color,
    size,
    blank,
  );
}

interface Front {
  at: (along: number, out: number) => Point;
  length: number;
  rotY: number;
  index: number;
  seed: number;
}

/** Balconies line up with the doors that the facade shader draws. */
function addBalconies(
  { footprint, height, facade }: Building,
  details: Record<Detail, Copies>,
  { at, length, rotY, index, seed, trim }: Front & { trim: Color },
): void {
  if (length < 2.6) return;
  const [keyX, keyZ] = footprint[index]!;
  const floors = Math.round((height - FACADE.groundFloor) / FACADE.floor);
  const bays = Math.max(1, Math.round(length / FACADE.bay));
  const bayWidth = length / bays;
  const hasPanels = facade !== NEOCLASSICAL && hash(keyX, keyZ, 21) > 0.62;
  const guard = hasPanels
    ? { copies: details.panels, color: pickFrom(PANEL_TINTS, seed) }
    : { copies: details.rails, color: pickFrom(RAIL_TINTS, seed) };

  const addBalcony = (along: number, y: number, width: number): void => {
    const [x, z] = at(along, 0);
    const matrix = matrixAt(x, y, z, rotY, [width, 1, 1]);
    put(details.slabs, matrix, trim);
    put(guard.copies, matrix, guard.color);
  };
  for (let floor = 0; floor < floors; floor += 1) {
    const y = FACADE.groundFloor + floor * FACADE.floor;
    if (facade === LONG_BALCONIES) addBalcony(length / 2, y, length - 0.5);
    for (let bay = 0; bay < bays; bay += 1) {
      const roll = hash(keyX + bay, keyZ, floor * 7 + index);
      const along = (bay + 0.5) * bayWidth;
      if (facade !== LONG_BALCONIES) {
        // A neoclassical house has one small balcony, over its door.
        const hasDoor = facade === NEOCLASSICAL ? floor === 0 && bay === Math.floor(bays / 2) : bay % 2 === 1;
        if (!hasDoor || roll < 0.06) continue;
        addBalcony(along, y, bayWidth * (facade === NEOCLASSICAL ? 0.62 : 0.98));
      }
      if (facade !== NEOCLASSICAL && roll > 0.7) {
        const [x, z] = at(along, 0);
        const color = pickFrom(AWNING_TINTS, hash(keyX, keyZ, 40 + (roll > 0.9 ? bay : 0)));
        put(details.awnings, matrixAt(x, y + 2.62, z, rotY, [bayWidth * 0.9, 1, roll > 0.85 ? 1.15 : 0.8]), color);
      }
      if (roll > 0.3 && roll < 0.42) {
        const [x, z] = at(along + bayWidth * 0.36, 0.17);
        put(details.coolers, matrixAt(x, y + 0.45, z, rotY), new Color('#ffffff'));
      }
    }
  }
}

/** Some shops keep a canvas awning out over the pavement. */
function addShopAwnings(
  details: Record<Detail, Copies>,
  { at, length, rotY, index, seed }: Front,
  signs: Surroundings['signs'],
): void {
  const shops = Math.max(1, Math.round(length / FACADE.shopBay));
  const width = length / shops;
  if (width < 2.6) return;
  for (let bay = 0; bay < shops; bay += 1) {
    const roll = hash(seed * 97 + bay, index, 51);
    if (roll > 0.2) continue;
    const [x, z] = at((bay + 0.5) * width, 0);
    const isInTheWay = signs.some(({ at: [sx, sz], reach }) => Math.hypot(sx - x, sz - z) < width / 2 + reach + 0.5);
    if (isInTheWay) continue;
    put(details.awnings, matrixAt(x, 2.98, z, rotY, [width - 0.35, 1, 1.25]), pickFrom(AWNING_TINTS, roll * 5));
  }
}

function centreOf(footprint: readonly Point[]): Point {
  const sum = footprint.reduce<[number, number]>(([sx, sz], [x, z]) => [sx + x, sz + z], [0, 0]);
  return [sum[0] / footprint.length, sum[1] / footprint.length];
}

function isInside(ring: readonly Point[], x: number, z: number): boolean {
  let inside = false;
  for (const [index, [ax, az]] of ring.entries()) {
    const [bx, bz] = ring[(index + 1) % ring.length]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

/** Low tiled pyramid. Rings run clockwise on the map, so (b, a, top) faces outwards. */
function addTileRoof({ footprint, height }: Building, tiles: RoofMesh): void {
  const [cx, cz] = centreOf(footprint);
  const apex = new Vector3(cx, height + TILE_ROOF_RISE, cz);
  for (const [index, a] of footprint.entries()) {
    const b = footprint[(index + 1) % footprint.length]!;
    const [left, right] = [new Vector3(b[0], height, b[1]), new Vector3(a[0], height, a[1])];
    const width = left.distanceTo(right);
    tiles.add(
      [left, right, apex],
      [
        [0, 0],
        [width, 0],
        [width / 2, apex.distanceTo(left.clone().lerp(right, 0.5))],
      ],
    );
  }
}

function addFlatRoof(building: Building, { roofs, details }: ChunkBuilder, isBackdrop: boolean): void {
  const { footprint, height } = building;
  const faces = ShapeUtils.triangulateShape(
    footprint.map(([x, z]) => new Vector2(x, z)),
    [],
  );
  for (const [i, j, k] of faces as Array<[number, number, number]>) {
    const [a, b, c] = [footprint[i]!, footprint[j]!, footprint[k]!];
    // Order the corners so that the face points up, whatever earcut returned.
    const isUp = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
    const ordered = isUp ? ([a, b, c] as const) : ([a, c, b] as const);
    roofs.add(
      [
        new Vector3(ordered[0][0], height, ordered[0][1]),
        new Vector3(ordered[1][0], height, ordered[1][1]),
        new Vector3(ordered[2][0], height, ordered[2][1]),
      ],
      ordered,
    );
  }
  if (isBackdrop) return;
  // The stairwell hut, solar water heaters and an antenna: every Greek roof has them.
  const [x, z] = centreOf(footprint);
  const isRoomy = [-2.4, 2.4].every((dx) => [-2.4, 2.4].every((dz) => isInside(footprint, x + dx, z + dz)));
  if (!isRoomy) return;
  const white = new Color('#ffffff');
  const turn = Math.floor(hash(x, z, 6) * 4) * (Math.PI / 2);
  if (height > FACADE.groundFloor + FACADE.floor) {
    put(details.huts, matrixAt(x, height, z, turn), FACADE_TINTS[building.tint % FACADE_TINTS.length]!);
    if (hash(x, z, 7) > 0.35) put(details.antennas, matrixAt(x + 0.9, height + 2.5, z + 0.7, turn), white);
  }
  for (const [index, [dx, dz]] of (
    [
      [3.6, 0.6],
      [-3.6, -0.8],
      [0.4, 3.8],
    ] as const
  ).entries()) {
    if (hash(x, z, 8 + index) < 0.4 || !isInside(footprint, x + dx, z + dz)) continue;
    // Collectors look south, away from the sea.
    put(details.heaters, matrixAt(x + dx, height, z + dz, -Math.PI * 0.25), white);
  }
}
