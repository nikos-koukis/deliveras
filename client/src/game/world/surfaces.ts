import {
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type MeshStandardMaterialParameters,
  type Texture,
} from 'three';
import { hasTouch } from '../../input/touch.ts';
import { download } from '../../net/download.ts';
import { countParts, LoadingStage } from '../../state/loading.ts';
import { Quality, useSettings } from '../../state/settings.ts';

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

/**
 * Names that change with the file, so browsers keep the photographs for the next visit. Never inside the
 * JavaScript, not even the tiny ones: the page may not `fetch` those.
 */
const PHOTO_URLS = import.meta.glob<string>('../../assets/textures/*/*.{jpg,webp}', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});
const FULL = '.jpg';
/** Half the width and height: a fifth of the download, and a quarter of the memory. */
const SMALL = '-small.webp';

/** All that were loaded, for when they have to be swapped. */
const photographs: { texture: Texture; path: string }[] = [];
/** Only phones with low graphics start with small ones. */
let areSmall = false;

async function loadFile(file: string): Promise<Texture> {
  const address = URL.createObjectURL(await download(PHOTO_URLS[file]!));
  try {
    return await new TextureLoader().loadAsync(address);
  } finally {
    URL.revokeObjectURL(address);
  }
}

async function loadImage(name: string, image: 'color' | 'normal' | 'arm'): Promise<Texture> {
  const path = `../../assets/textures/${name}/${image}`;
  const texture = await loadFile(path + (areSmall ? SMALL : FULL));
  photographs.push({ texture, path });
  return texture;
}

export interface Surface {
  color: Texture;
  normal: Texture;
  /** Ambient occlusion, roughness and metalness in red, green and blue. */
  arm: Texture | null;
}
export type Surfaces = Readonly<Record<SurfaceName, Surface>> & {
  photos: Readonly<Record<(typeof PHOTOS)[number], Texture>>;
};

type CountPart = ReturnType<typeof countParts>;

async function loadSurface(name: SurfaceName, part: CountPart): Promise<[SurfaceName, Surface]> {
  const [color, normal, arm] = await Promise.all([
    part(loadImage(name, 'color')),
    part(loadImage(name, 'normal')),
    WITHOUT_ARM.has(name) ? null : part(loadImage(name, 'arm')),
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

async function loadPhoto(name: (typeof PHOTOS)[number], part: CountPart): Promise<[typeof name, Texture]> {
  const texture = await part(loadImage(name, 'color'));
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = ANISOTROPY;
  return [name, texture];
}

async function fetchSurfaces(): Promise<Surfaces> {
  areSmall = hasTouch && useSettings.getState().quality === Quality.Low;
  const names = Object.keys(SURFACES) as SurfaceName[];
  const part = countParts(LoadingStage.Surfaces, names.length * 3 - WITHOUT_ARM.size + PHOTOS.length);
  const [entries, photos] = await Promise.all([
    Promise.all(names.map((name) => loadSurface(name, part))),
    Promise.all(PHOTOS.map((name) => loadPhoto(name, part))),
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

/** Swaps small photographs for the full ones, one by one as they arrive. The scene goes on meanwhile. */
export async function sharpenSurfaces(): Promise<void> {
  try {
    await loadSurfaces();
    if (!areSmall) return;
    areSmall = false;
    await Promise.all(
      photographs.map(async ({ texture, path }) => {
        const { image } = await loadFile(path + FULL);
        // The graphics card has only kept room for the old size.
        texture.dispose();
        texture.image = image;
        texture.needsUpdate = true;
      }),
    );
  } catch {
    // The small ones stay, until high graphics are chosen again.
    areSmall = true;
  }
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
