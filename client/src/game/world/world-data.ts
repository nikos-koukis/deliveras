import { countParts, LoadingStage } from '../../state/loading.ts';
import type { HousePoi, PoiFile, POI, ShopPoi, WorldData } from '@deliveras/shared';
import poisUrl from '@deliveras/shared/data/patras-pois.json?url';
import worldUrl from '@deliveras/shared/data/patras-world.json?url';
import { buildRoadField, type RoadField } from './road-field.ts';
import { loadSignFonts } from './sign-font.ts';

export interface City {
  world: WorldData;
  field: RoadField;
  pois: ReadonlyMap<string, POI>;
  shops: readonly ShopPoi[];
  houses: readonly HousePoi[];
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
  return (await response.json()) as T;
}

async function fetchCity(): Promise<City> {
  const part = countParts(LoadingStage.City, 3);
  const [world, { shops, houses }] = await Promise.all([
    part(fetchJson<WorldData>(worldUrl)),
    part(fetchJson<PoiFile>(poisUrl)),
    part(loadSignFonts()),
  ]);
  return {
    world,
    field: buildRoadField(world),
    shops,
    houses,
    pois: new Map<string, POI>([...shops, ...houses].map((poi) => [poi.id, poi])),
  };
}

let cityPromise: Promise<City> | undefined;

/** Loads the static city once; the scene and the HUD share the same promise. */
export function loadCity(): Promise<City> {
  cityPromise ??= fetchCity();
  return cityPromise;
}
