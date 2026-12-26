import { readFileSync } from 'node:fs';
import {
  CAR_SIZE,
  distance,
  formatClue,
  ShopType,
  StreetSurface,
  type PoiFile,
  type POI,
  type Point,
  type Street,
  type WorldData,
} from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { buildFallbackCity } from './fallback-city.ts';
import { finishWorld } from './finish-world.ts';
import { toLatin, toSignText, toStreetKey } from './greek.ts';
import { buildTrafficNetwork } from './lanes.ts';
import { buildOsmCity } from './osm-city.ts';
import { parseGeoJson, project } from './osm-map.ts';
import { longestRun } from './street-line.ts';
import { validateWorld } from './validate-world.ts';

const readJson = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T;
const { shops, houses } = readJson<PoiFile>('../../shared/data/patras-pois.json');
const pois: POI[] = [...shops, ...houses];
const world = finishWorld(buildFallbackCity(), pois);

describe('Greek street names', () => {
  it('become sign text, latin and keys', () => {
    expect(toSignText('Ρήγα Φεραίου')).toBe('ΡΗΓΑ ΦΕΡΑΙΟΥ');
    expect(toSignText('Καραϊσκάκη')).toBe('ΚΑΡΑΙΣΚΑΚΗ');
    expect(toLatin('Γούναρη')).toBe('Gounari');
    expect(toStreetKey('Όθωνος Αμαλίας')).toBe('othonos-amalias');
  });
});

describe('POIs', () => {
  it('cover the spec: 8 shops of every type and at least 20 houses', () => {
    expect(shops).toHaveLength(8);
    expect(new Set(shops.map((shop) => shop.type))).toEqual(new Set(Object.values(ShopType)));
    expect(houses.length).toBeGreaterThanOrEqual(20);
  });

  it('read like a Greek address with the doorbell', () => {
    const house = houses.find((poi) => poi.id === 'house-maizonos-115')!;
    expect(formatClue(house, world.anchors[house.id]!)).toBe(
      'Μαιζώνος 115, δίπλα στο φαρμακείο. Κουδούνι: Παπαδόπουλος, 3ος όροφος.',
    );
  });

  it('draw every neighbour that a "next to" clue mentions', () => {
    for (const poi of pois.filter(({ hint }) => /δίπλα στ/.test(hint))) expect(poi.cue, poi.id).toBeDefined();
  });

  it('mention the theatre only when it is really next door', () => {
    const theatre = world.landmarks.find((landmark) => landmark.kind === 'theatre')!;
    for (const poi of pois.filter(({ hint }) => hint.includes('Απόλλων'))) {
      const { door } = world.anchors[poi.id]!;
      expect(distance(...door, ...theatre.at), poi.id).toBeLessThan(45);
    }
  });
});

describe('fallback world', () => {
  it('is playable', () => {
    expect(validateWorld(world, pois)).toEqual([]);
  });

  it('is what is committed in shared/data', () => {
    const committed = readJson<WorldData>('../../shared/data/patras-world.json');
    if (committed.source === 'fallback') expect(committed).toEqual(world);
    else expect(validateWorld(committed, pois)).toEqual([]);
  });

  it('has a sign for every street, and every intersection joins two of them', () => {
    const signed = new Set(
      world.intersections.flatMap(({ arms }) => arms.map((arm) => world.streets[arm.street]!.sign)),
    );
    expect(signed).toEqual(new Set(world.streets.map((street) => street.sign)));
    for (const { arms } of world.intersections) expect(new Set(arms.map((arm) => arm.street)).size).toBe(2);
    for (const name of ['ΜΑΙΖΩΝΟΣ', 'ΚΟΡΙΝΘΟΥ', 'ΡΗΓΑ ΦΕΡΑΙΟΥ', 'ΑΓΙΟΥ ΑΝΔΡΕΟΥ', 'ΓΟΥΝΑΡΗ'])
      expect(signed).toContain(name);
  });

  it('paves Riga Feraiou and lays asphalt on Maizonos', () => {
    const surfaceOf = (key: string): string | undefined => world.streets.find((street) => street.key === key)?.surface;
    expect(surfaceOf('riga-feraiou')).toBe('pedestrian');
    expect(surfaceOf('maizonos')).toBe('asphalt');
  });

  it('reports a crossing without its street names', () => {
    expect(validateWorld({ ...world, streetSigns: [] }, pois)).toHaveLength(world.intersections.length);
    const [crossing] = world.intersections;
    const lost = crossing!.arms[0]!.street;
    const { sign } = world.streets[lost]!;
    const incomplete = world.streetSigns.map((post) => ({
      ...post,
      blades: post.blades.filter(({ street }) => world.streets[street]!.sign !== sign),
    }));
    expect(validateWorld({ ...world, streetSigns: incomplete }, pois).join()).toContain(`no street sign for ${sign}`);
  });

  it('reports an address without its number on the wall', () => {
    const { number, id } = houses[0]!;
    const houseNumbers = world.houseNumbers.filter((plate) => plate.number !== number);
    expect(validateWorld({ ...world, houseNumbers }, pois).join()).toContain(`"${id}" has no number ${number}`);
  });

  it('stands traffic lights beside the stop line, never inside a building', () => {
    const [a, b, c] = [
      [0, 0],
      [60, 0],
      [120, 0],
    ] as const satisfies Point[];
    const street = (key: string, path: Point[]): Street => ({
      key,
      sign: key,
      label: key,
      latin: key,
      width: 8,
      surface: StreetSurface.Asphalt,
      oneWay: false,
      paths: [path],
    });
    const streets = [
      street('main', [a, b, c]),
      street('side', [
        [60, -60],
        [60, 0],
        [60, 60],
      ]),
      street('ring', [a, [60, -60], c, [60, 60], a]),
    ];
    const open = buildTrafficNetwork(streets, [b]).signals;
    expect(open.length).toBe(4);
    // A wall right at one of the kerbs.
    const [blocked] = open;
    const isFree = ([x, z]: Point): boolean => Math.hypot(x - blocked!.at[0], z - blocked!.at[1]) > 1;
    const moved = buildTrafficNetwork(streets, [b], isFree).signals;
    expect(moved.every(({ at }) => isFree(at))).toBe(true);
    expect(moved.slice(1)).toEqual(open.slice(1));
  });

  it('reports a blocked spawn instead of shipping it', () => {
    const broken = { ...world, spawns: [{ at: [-120, -80] as const, rotY: 0 }] };
    expect(validateWorld(broken, pois).join()).toContain('blocked by a building');
  });
});

describe('OpenStreetMap import', () => {
  /** World metres → lon/lat by inverting `project` numerically (it is linear). */
  const toLonLat = (x: number, z: number): [number, number] => {
    const [ox, oz] = project(21.735, 38.2463);
    const [ax, az] = project(21.736, 38.2463);
    const [bx, bz] = project(21.735, 38.2473);
    const [a, b, c, d] = [ax - ox, bx - ox, az - oz, bz - oz];
    const det = a * d - b * c;
    return [
      21.735 + (((x - ox) * d - (z - oz) * b) / det) * 0.001,
      38.2463 + (((z - oz) * a - (x - ox) * c) / det) * 0.001,
    ];
  };
  const road = (name: string, highway: string, points: Array<[number, number]>): object => ({
    type: 'Feature',
    properties: { name, highway },
    geometry: { type: 'LineString', coordinates: points.map(([x, z]) => toLonLat(x, z)) },
  });
  const house = (x: number, z: number, tags: object = {}): object => ({
    type: 'Feature',
    properties: { building: 'yes', ...tags },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, z],
          [x + 20, z],
          [x + 20, z + 12],
          [x, z + 12],
          [x, z],
        ].map(([px, pz]) => toLonLat(px!, pz!)),
      ],
    },
  });
  const line = (tags: object, points: Array<[number, number]>): object => ({
    type: 'Feature',
    properties: tags,
    geometry: { type: 'LineString', coordinates: points.map(([x, z]) => toLonLat(x, z)) },
  });
  /** The map draws coastlines with the land on the left: from east to west here. */
  const coast = line({ natural: 'coastline' }, [
    [1_500, -300],
    [0, -300],
    [-1_500, -300],
  ]);
  const area = (tags: object, [x0, z0, x1, z1]: [number, number, number, number]): object => ({
    type: 'Feature',
    properties: tags,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
          [x0, z0],
        ].map(([x, z]) => toLonLat(x!, z!)),
      ],
    },
  });
  const collection = (features: object[]): string => JSON.stringify({ type: 'FeatureCollection', features });
  const poi: POI = { id: 'h', kind: 'house', street: 'maizonos', number: 11, hint: 'εδώ', bell: 'Χ', floor: '1ος' };
  const features = [
    coast,
    road('Μαιζώνος', 'secondary', [
      [-200, 0],
      [0, 0],
    ]),
    road('Μαιζώνος', 'pedestrian', [
      [0, 0],
      [300, 0],
    ]),
    road('Δημητρίου Βότση', 'residential', [
      [0, -80],
      [0, 0],
      [0, 80],
    ]),
    road('Σκάλες', 'steps', [
      [50, 0],
      [50, 90],
    ]),
    ...Array.from({ length: 24 }, (_, index) =>
      house(-195 + index * 20.5, 8, index === 0 ? { 'building:levels': '4' } : {}),
    ),
    ...Array.from({ length: 24 }, (_, index) => house(-195 + index * 20.5, -20)),
  ];

  it('puts the sea at north and the castle at south', () => {
    const [, seaZ] = project(21.7313, 38.2478);
    const [castleX, castleZ] = project(21.742, 38.2449);
    expect(seaZ).toBeLessThan(-200);
    expect(castleZ).toBeGreaterThan(300);
    expect(castleX).toBeGreaterThan(100);
  });

  it('builds a playable world with merged streets, aliases and real heights', () => {
    const osm = finishWorld(buildOsmCity(parseGeoJson(collection(features)), [poi]), [poi]);
    expect(validateWorld(osm, [poi])).toEqual([]);
    expect(osm.streets.map((street) => street.sign)).not.toContain('ΣΚΑΛΕΣ');
    expect(osm.streets.find((street) => street.key === 'votsi')?.sign).toBe('ΒΟΤΣΗ');
    expect(osm.intersections).toHaveLength(1);
    expect(osm.anchors.h).toMatchObject({ streetLabel: 'Μαιζώνος', crossStreetLabel: 'Βότση' });
    expect(osm.buildings[0]!.height).toBeCloseTo(13.4, 1);
    expect(osm.buildings[0]!.sides).toContain('f');
  });

  const importCity = (...more: object[]): WorldData =>
    finishWorld(buildOsmCity(parseGeoJson(collection([...features, ...more])), [poi]), [poi]);

  it('draws unnamed and service roads without giving them a sign', () => {
    const osm = importCity(
      line({ highway: 'residential' }, [
        [120, 0],
        [120, 90],
      ]),
      line({ highway: 'service', name: 'Πάρκινγκ' }, [
        [160, 0],
        [160, 90],
      ]),
      line({ highway: 'footway' }, [
        [200, 0],
        [200, 90],
      ]),
      line({ highway: 'footway', footway: 'sidewalk' }, [
        [0, 5],
        [90, 5],
      ]),
    );
    expect(osm.streets.map(({ key }) => key).toSorted()).toEqual(['maizonos', 'maizonos', 'votsi']);
    expect(osm.byways.map(({ paths }) => Math.round(paths[0]![0]![0]))).toEqual([120, 160]);
    expect(osm.trails).toHaveLength(2);
    expect(osm.intersections).toHaveLength(1);
  });

  it('gives the houses of a narrow street a front, not a blind wall', () => {
    const osm = importCity(
      road('Στενή', 'residential', [
        [-150, 100],
        [150, 100],
      ]),
      ...Array.from({ length: 12 }, (_, index) => house(-140 + index * 21, 102.6)),
      ...Array.from({ length: 12 }, (_, index) => house(-140 + index * 21, 85.4)),
    );
    const lane = osm.streets.find(({ label }) => label === 'Στενή')!;
    expect(lane.width).toBeLessThan(6);
    const beside = osm.buildings.filter(({ footprint }) => footprint.every(([, z]) => z > 80 && z < 120));
    expect(beside).toHaveLength(24);
    for (const { sides } of beside) expect(sides).toMatch(/[fo]/);
  });

  it('starts riders at the kerb of Korinthou beside the main square, looking the way the traffic goes', () => {
    const { spawns, streets } = importCity(
      area({ place: 'square', name: 'Πλατεία Γεωργίου Α΄' }, [100, 100, 150, 150]),
      line({ highway: 'secondary', name: 'Κορίνθου', oneway: 'yes' }, [
        [-150, 155],
        [80, 155],
        [140, 155],
        [260, 155],
      ]),
    );
    const { width } = streets.find(({ key }) => key === 'korinthou')!;
    expect(spawns).toHaveLength(7);
    for (const [index, { at, rotY }] of spawns.entries()) {
      // Towards +x, so the right-hand kerb is the one at +z.
      expect(at[1]).toBeCloseTo(155 + width / 2 - 1, 1);
      expect(-Math.sin(rotY)).toBeCloseTo(1, 3);
      if (index > 0) expect(spawns[index - 1]!.at[0] - at[0]).toBeCloseTo(8, 1);
    }
    expect(spawns[0]!.at[0]).toBeCloseTo(135, 1);
  });

  it('keeps moles and the mainland apart from the sea', () => {
    const asLine = line({ natural: 'coastline' }, [
      [-300, -380],
      [-100, -380],
      [-100, -360],
      [-300, -360],
      [-300, -380],
    ]);
    const osm = importCity(area({ natural: 'coastline' }, [100, -380, 300, -360]), asLine);
    expect(osm.land).toHaveLength(3);
    expect(validateWorld(osm, [poi])).toEqual([]);
    const swimming = { ...osm, spawns: [{ at: [0, -340] as const, rotY: 0 }] };
    expect(validateWorld(swimming, [poi])).toEqual(['Spawn 0 is in the sea']);
  });

  it('marks bays in car parks, clear of the roads and walls, and parks cars only in them', () => {
    const lot: [number, number, number, number] = [-190, 120, -120, 170];
    const osm = importCity(
      area({ amenity: 'parking' }, lot),
      line({ highway: 'service' }, [
        [-155, 110],
        [-155, 180],
      ]),
      house(-190, 120),
    );
    expect(osm.bays.length).toBeGreaterThan(20);
    for (const { at } of osm.bays) {
      expect(at[0]).toBeGreaterThan(lot[0]);
      expect(at[0]).toBeLessThan(lot[2]);
      expect(at[1]).toBeGreaterThan(lot[1]);
      expect(at[1]).toBeLessThan(lot[3]);
      expect(Math.abs(at[0] + 155)).toBeGreaterThan(2.25);
      expect(at[0] > -170 || at[1] > 132).toBe(true);
    }
    const inside = osm.cars.filter(({ at }) => at[0] > lot[0] && at[0] < lot[2] && at[1] > lot[1] && at[1] < lot[3]);
    expect(inside.length).toBeGreaterThan(0);
    const bays = new Set(osm.bays.map(({ at }) => at.join()));
    for (const { at } of inside) expect(bays).toContain(at.join());
  });

  it('parks cars the way the traffic goes, and never across another street', () => {
    const osm = importCity(
      // Drawn from west to east, but `-1` says that cars go west.
      line({ highway: 'residential', name: 'Κανακάρη', oneway: '-1' }, [
        [-400, 60],
        [0, 60],
      ]),
      line({ highway: 'residential', name: 'Ερμού' }, [
        [-100, 40],
        [-100, 90],
      ]),
    );
    const parked = osm.cars.filter(({ at }) => Math.abs(at[1] - 60) < 5);
    expect(parked.length).toBeGreaterThan(15);
    for (const { at, rotY } of parked) {
      // Vehicles look towards -z at 0. Going west, the right-hand kerb is in the north.
      expect(-Math.sin(rotY)).toBeCloseTo(-1, 1);
      expect(at[1]).toBeLessThan(60);
      expect(Math.abs(at[0] + 100)).toBeGreaterThan(CAR_SIZE.length);
    }
  });

  it('joins street pieces whatever their direction', () => {
    const run = longestRun([
      [
        [0, 0],
        [10, 0],
      ],
      [
        [20, 0],
        [10, 0],
      ],
      [
        [20, 0],
        [30, 0],
      ],
      [
        [500, 0],
        [505, 0],
      ],
    ]);
    expect(run).toEqual([
      [30, 0],
      [20, 0],
      [10, 0],
      [0, 0],
    ]);
  });

  it('explains bad input', () => {
    expect(() => parseGeoJson('{"type":"Feature"}')).toThrow('FeatureCollection');
    expect(() => buildOsmCity([], [poi])).toThrow('no named streets');
    const onlyVotsi = parseGeoJson(
      collection([
        coast,
        road('Βότση', 'residential', [
          [0, 0],
          [0, 50],
        ]),
      ]),
    );
    expect(() => buildOsmCity(onlyVotsi, [poi])).toThrow('maizonos');
    expect(() => buildOsmCity(parseGeoJson(collection(features.slice(1))), [poi])).toThrow('coastline');
  });
});
