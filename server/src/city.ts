import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Bounds, HousePoi, Point, PoiFile, ShopPoi, SpawnPoint, WorldData, Lane } from '@deliveras/shared';

/** The slice of the world the server needs: no geometry, only gameplay positions. */
export interface City {
  shops: readonly ShopPoi[];
  houses: readonly HousePoi[];
  /** POI id → centre of its pickup / drop-off zone. */
  zones: ReadonlyMap<string, Point>;
  spawns: readonly SpawnPoint[];
  bounds: Bounds;
  /** Where cars drive. Empty for a city without traffic. */
  lanes: readonly Lane[];
}

function readData<T>(file: string): T {
  const path = fileURLToPath(import.meta.resolve(`@deliveras/shared/data/${file}`));
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

export function loadCity(): City {
  const { shops, houses } = readData<PoiFile>('patras-pois.json');
  const { anchors, spawns, bounds, lanes } = readData<WorldData>('patras-world.json');
  const zones = new Map<string, Point>();
  for (const { id } of [...shops, ...houses]) {
    const anchor = anchors[id];
    if (!anchor) throw new Error(`POI "${id}" is missing from the world. Run "npm run world:build".`);
    zones.set(id, anchor.zone);
  }
  return { shops, houses, zones, spawns, bounds, lanes };
}
