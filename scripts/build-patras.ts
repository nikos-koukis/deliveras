/**
 * Builds `shared/data/patras-world.json`.
 *
 *   npm run world:build                                   → fallback grid of central Patras
 *   npm run world:build -- scripts/data/patras.geojson    → real OpenStreetMap export
 *
 * With no argument it also picks up `scripts/data/patras.geojson` when that file exists.
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { PoiFile } from '@deliveras/shared';
import { buildFallbackCity } from './src/fallback-city.ts';
import { finishWorld } from './src/finish-world.ts';
import { buildOsmCity } from './src/osm-city.ts';
import { parseGeoJson } from './src/osm-map.ts';
import { validateWorld } from './src/validate-world.ts';

const pathTo = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

const DEFAULT_GEOJSON = pathTo('./data/patras.geojson');
const POIS = pathTo('../shared/data/patras-pois.json');
const OUTPUT = process.env.WORLD_OUTPUT ?? pathTo('../shared/data/patras-world.json');

const requested = process.argv[2];
if (requested && !existsSync(requested)) {
  console.error(`GeoJSON file not found: ${requested}`);
  process.exit(1);
}
const geoJsonPath = requested ?? (existsSync(DEFAULT_GEOJSON) ? DEFAULT_GEOJSON : undefined);

const { shops, houses } = JSON.parse(await readFile(POIS, 'utf8')) as PoiFile;
const pois = [...shops, ...houses];
const plan = geoJsonPath ? buildOsmCity(parseGeoJson(await readFile(geoJsonPath, 'utf8')), pois) : buildFallbackCity();
const world = finishWorld(plan, pois);

const problems = validateWorld(world, pois);
if (problems.length > 0) {
  console.error(`World is not playable:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

const json = JSON.stringify(world);
await writeFile(OUTPUT, `${json}\n`);
console.log(
  `${world.source} world: ${world.streets.length} streets, ${world.intersections.length} intersections, ` +
    `${world.buildings.length} buildings, ${world.cars.length} cars, ${world.trees.length} trees, ` +
    `${pois.length} POIs, ${(json.length / 1024).toFixed(0)} KB → ${OUTPUT}`,
);
