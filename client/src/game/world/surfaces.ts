import {
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type MeshStandardMaterialParameters,
  type Texture,
} from 'three';
import { countParts, LoadingStage } from '../../state/loading.ts';

/** Photographed materials (Poly Haven, CC0) and how many metres one repeat covers. */
const SURFACES = {
  asphalt: 4.04,
  sidewalk: 1.8,
  pedestrian: 2,
  plaza: 1.5,
  plaster: 2,
  'roof-tiles': 2.5,
  concrete: 2,
  bark: 1.5,
  'palm-bark': 1.3,
} as const;
export type SurfaceName = keyof typeof SURFACES;

/** Bark has no third image: it is rough all over. */
const WITHOUT_ARM: ReadonlySet<SurfaceName> = new Set<SurfaceName>(['bark', 'palm-bark']);
/** Colour photographs that shaders blend in by themselves, in their own metres. */
const PHOTOS = ['grass', 'earth', 'stone-wall'] as const;
const ANISOTROPY = 8;
const loaderFor = (name: string): TextureLoader =>
  new TextureLoader().setPath(`${import.meta.env.BASE_URL}textures/${name}/`);

export interface Surface {
  color: Texture;
  normal: Texture;
  /** Ambient occlusion, roughness and metalness in red, green and blue. */
  arm: Texture | null;
}
export type Surfaces = Readonly<Record<SurfaceName, Surface>> & {
  photos: Readonly<Record<(typeof PHOTOS)[number], Texture>>;
};

async function loadSurface(name: SurfaceName): Promise<[SurfaceName, Surface]> {
  const loader = loaderFor(name);
  const [color, normal, arm] = await Promise.all([
    loader.loadAsync('color.jpg'),
    loader.loadAsync('normal.jpg'),
    WITHOUT_ARM.has(name) ? null : loader.loadAsync('arm.jpg'),
  ]);
  color.colorSpace = SRGBColorSpace;
  for (const texture of [color, normal, arm]) {
    if (!texture) continue;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    // UVs are metres.
    texture.repeat.setScalar(1 / SURFACES[name]);
    texture.anisotropy = ANISOTROPY;
  }
  return [name, { color, normal, arm }];
}

async function loadPhoto(name: (typeof PHOTOS)[number]): Promise<[typeof name, Texture]> {
  const texture = await loaderFor(name).loadAsync('color.jpg');
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = ANISOTROPY;
  return [name, texture];
}

async function fetchSurfaces(): Promise<Surfaces> {
  const names = Object.keys(SURFACES) as SurfaceName[];
  const part = countParts(LoadingStage.Surfaces, names.length + PHOTOS.length);
  const [entries, photos] = await Promise.all([
    Promise.all(names.map((name) => part(loadSurface(name)))),
    Promise.all(PHOTOS.map((name) => part(loadPhoto(name)))),
  ]);
  return {
    ...(Object.fromEntries(entries) as Record<SurfaceName, Surface>),
    photos: Object.fromEntries(photos) as Surfaces['photos'],
  };
}

let surfaces: Promise<Surfaces> | undefined;

/** Loads all photographed materials once. */
export function loadSurfaces(): Promise<Surfaces> {
  surfaces ??= fetchSurfaces();
  return surfaces;
}

export function toMaterial(
  { color, normal, arm }: Surface,
  parameters?: MeshStandardMaterialParameters,
): MeshStandardMaterial {
  return new MeshStandardMaterial({
    map: color,
    normalMap: normal,
    ...(arm && { roughnessMap: arm, aoMap: arm }),
    ...parameters,
  });
}
