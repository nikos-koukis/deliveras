import { TreeKind } from '@deliveras/shared';
import {
  BufferGeometry,
  DataTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { ModelBuilder } from './model-builder.ts';

/** Seeded, so every tree of a kind is the same on each load. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

const LEAF_TEXTURE = 512;

function createContext(): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = LEAF_TEXTURE;
  canvas.height = LEAF_TEXTURE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  return context;
}

/**
 * A canvas forgets the colour of clear pixels, which would draw a pale rim round every leaf.
 * Raw pixels keep it, so the gaps are filled with green before the smaller sizes are made.
 */
function toLeafTexture(context: CanvasRenderingContext2D): DataTexture {
  const { data } = context.getImageData(0, 0, LEAF_TEXTURE, LEAF_TEXTURE);
  const pixels = new Uint8Array(data);
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index + 3]! < 40) pixels.set([38, 52, 22], index);
  }
  const texture = new DataTexture(pixels, LEAF_TEXTURE, LEAF_TEXTURE);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = true;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** A spray of leaves on a twig, denser in the middle. */
function drawLeaves(length: number, width: number, count: number, hue: readonly [number, number]): DataTexture {
  const context = createContext();
  const random = createRandom(41);
  const middle = LEAF_TEXTURE / 2;
  for (let leaf = 0; leaf < count; leaf += 1) {
    const reach = Math.sqrt(random()) * middle * 0.8;
    const angle = random() * Math.PI * 2;
    const [x, y] = [middle + Math.cos(angle) * reach, middle + Math.sin(angle) * reach];
    const depth = leaf / count;
    const lightness = 12 + depth * 17 + random() * 8;
    context.save();
    context.translate(x, y);
    context.rotate(angle + (random() - 0.5) * 1.8);
    context.fillStyle = `hsl(${hue[0] + random() * (hue[1] - hue[0])} ${26 + random() * 14}% ${lightness}%)`;
    context.beginPath();
    context.moveTo(-length / 2, 0);
    context.quadraticCurveTo(0, -width, length / 2, 0);
    context.quadraticCurveTo(0, width, -length / 2, 0);
    context.fill();
    context.strokeStyle = `hsl(${hue[1]} 26% ${lightness + 12}% / 0.7)`;
    context.lineWidth = 1.4;
    context.beginPath();
    context.moveTo(-length / 2, 0);
    context.lineTo(length / 2, 0);
    context.stroke();
    context.restore();
  }
  return toLeafTexture(context);
}

/** One palm frond, stem at the bottom: a rib with long thin leaflets. */
function drawFrond(): DataTexture {
  const context = createContext();
  const random = createRandom(7);
  const middle = LEAF_TEXTURE / 2;
  for (let pair = 0; pair < 46; pair += 1) {
    const along = pair / 46;
    const y = LEAF_TEXTURE * (0.97 - along * 0.9);
    const reach = middle * (0.35 + 0.62 * Math.sin(Math.PI * (0.16 + along * 0.8)));
    for (const side of [-1, 1]) {
      context.strokeStyle = `hsl(${76 + random() * 16} ${26 + random() * 12}% ${17 + random() * 15}%)`;
      context.lineWidth = 8 - along * 3;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(middle, y);
      context.quadraticCurveTo(
        middle + side * reach * 0.6,
        y - reach * 0.3,
        middle + side * reach,
        y - reach * (0.42 + random() * 0.16),
      );
      context.stroke();
    }
  }
  context.strokeStyle = '#7d8a4a';
  context.lineWidth = 9;
  context.beginPath();
  context.moveTo(middle, LEAF_TEXTURE);
  context.lineTo(middle, LEAF_TEXTURE * 0.06);
  context.stroke();
  return toLeafTexture(context);
}

/** Pushes a quad with its own normals and shades. */
class LeafMesh {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly colors: number[] = [];

  quad(
    corners: readonly [Vector3, Vector3, Vector3, Vector3],
    normals: readonly Vector3[],
    shades: readonly number[],
    v0 = 0,
    v1 = 1,
  ): void {
    const uv = [
      [0, v0],
      [1, v0],
      [1, v1],
      [0, v1],
    ] as const;
    for (const corner of [0, 1, 2, 0, 2, 3] as const) {
      this.positions.push(...corners[corner].toArray());
      this.normals.push(...normals[corner]!.toArray());
      this.uvs.push(...uv[corner]);
      this.colors.push(shades[corner]!, shades[corner]!, shades[corner]!);
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    return geometry;
  }
}

interface Crown {
  centre: Vector3;
  radius: Vector3;
  cards: number;
  size: number;
}

/**
 * Fills round crowns with leaf cards. Their normals point away from the crown's centre,
 * so a hundred flat cards are lit like one soft volume.
 */
function createCrown(crowns: readonly Crown[], seed: number): BufferGeometry {
  const mesh = new LeafMesh();
  const random = createRandom(seed);
  for (const { centre, radius, cards, size } of crowns) {
    for (let card = 0; card < cards; card += 1) {
      // Evenly spread directions, most of them near the surface.
      const height = 1 - (2 * (card + 0.5)) / cards;
      const turn = card * 2.399_963;
      const ring = Math.sqrt(1 - height * height);
      const direction = new Vector3(Math.cos(turn) * ring, height, Math.sin(turn) * ring);
      const reach = 0.55 + 0.45 * random();
      const middle = direction.clone().multiply(radius).multiplyScalar(reach).add(centre);
      const facing = direction
        .clone()
        .add(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.5))
        .normalize();
      const right = new Vector3(0, 1, 0).cross(facing).normalize();
      if (right.lengthSq() < 0.5) right.set(1, 0, 0);
      const up = facing.clone().cross(right);
      const spin = random() * Math.PI * 2;
      const half = (size * (0.75 + random() * 0.5)) / 2;
      const axisX = right
        .clone()
        .multiplyScalar(Math.cos(spin))
        .addScaledVector(up, Math.sin(spin))
        .multiplyScalar(half);
      const axisY = right
        .clone()
        .multiplyScalar(-Math.sin(spin))
        .addScaledVector(up, Math.cos(spin))
        .multiplyScalar(half);
      const corner = (x: number, y: number): Vector3 =>
        middle.clone().addScaledVector(axisX, x).addScaledVector(axisY, y);
      const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] as const;
      const normals = corners.map((point) => point.clone().sub(centre).divide(radius).normalize());
      // Darker inside and underneath, where other leaves take the light.
      const shades = corners.map((point) => {
        const from = point.clone().sub(centre).divide(radius);
        return Math.min(1, 0.32 + 0.5 * Math.min(1, from.length()) ** 2 + 0.25 * Math.max(-0.6, from.y));
      });
      mesh.quad(corners, normals, shades);
    }
  }
  return mesh.build();
}

/** Curved strips that rise from the top of the trunk and hang down at the ends. */
function createFronds(top: number): BufferGeometry {
  const mesh = new LeafMesh();
  const random = createRandom(19);
  const count = 30;
  const steps = 6;
  for (let frond = 0; frond < count; frond += 1) {
    const angle = frond * 2.399_963;
    const lift = 1.25 - (frond / count) * 1.75;
    const length = 2.9 + random() * 0.7;
    const side = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
    const spine: Vector3[] = [];
    let [out, y, slope] = [0.12, top, lift];
    for (let step = 0; step <= steps; step += 1) {
      spine.push(new Vector3(Math.sin(angle) * out, y, Math.cos(angle) * out));
      out += (Math.cos(slope) * length) / steps;
      y += (Math.sin(slope) * length) / steps;
      slope -= 0.3;
    }
    for (let step = 0; step < steps; step += 1) {
      const [from, to] = [spine[step]!, spine[step + 1]!];
      const edge = (point: Vector3, sign: number): Vector3 =>
        point
          .clone()
          .addScaledVector(side, sign * 0.52)
          .add(new Vector3(0, -0.1, 0));
      const corners = [edge(from, -1), edge(from, 1), edge(to, 1), edge(to, -1)] as const;
      const normal = to.clone().sub(from).cross(side).normalize();
      if (normal.y < 0) normal.negate();
      const shade = 0.5 + 0.5 * Math.min(1, (step + 1) / 3);
      mesh.quad(
        corners,
        [normal, normal, normal, normal],
        [shade, shade, shade, shade],
        step / steps,
        (step + 1) / steps,
      );
    }
  }
  return mesh.build();
}

/** Bent tubes, thinner towards the end. UVs are metres for the bark. */
function createWood(
  branches: ReadonlyArray<{ path: ReadonlyArray<readonly [number, number, number]>; from: number; to: number }>,
): BufferGeometry {
  return mergeGeometries(
    branches.map(({ path, from, to }) => {
      const curve = new CatmullRomCurve3(path.map((point) => new Vector3(...point)));
      const rings = Math.max(3, path.length * 2);
      const sides = from > 0.1 ? 9 : 5;
      const geometry = new TubeGeometry(curve, rings, 1, sides, false);
      const [position, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')];
      const [centre, point] = [new Vector3(), new Vector3()];
      const length = curve.getLength();
      for (let index = 0; index < position.count; index += 1) {
        const share = uv.getX(index);
        curve.getPointAt(share, centre);
        const radius = from + (to - from) * share;
        point.fromBufferAttribute(position, index).sub(centre).multiplyScalar(radius).add(centre);
        position.setXYZ(index, point.x, point.y, point.z);
        uv.setXY(index, uv.getY(index) * Math.max(0.6, Math.round(from * 6.3)), share * length);
      }
      return geometry;
    }),
  );
}

export interface TreeModel {
  leaves: BufferGeometry;
  wood: BufferGeometry;
  /** Bitter oranges. */
  fruit: BufferGeometry | null;
}

function createFruit(): BufferGeometry {
  const model = new ModelBuilder();
  const random = createRandom(5);
  for (let index = 0; index < 14; index += 1) {
    const [turn, height] = [random() * Math.PI * 2, random() * 1.3 - 0.75];
    const ring = Math.sqrt(Math.max(0.1, 1 - height * height)) * 1.12;
    model.part(new IcosahedronGeometry(0.055, 0), {
      at: [Math.cos(turn) * ring, 2.95 + height * 0.95, Math.sin(turn) * ring],
      color: '#e8791a',
    });
  }
  return model.build();
}

export function createTreeModel(kind: TreeKind): TreeModel {
  switch (kind) {
    case TreeKind.Orange:
      // Bitter orange trees line the pavements of every Greek town.
      return {
        leaves: createCrown(
          [{ centre: new Vector3(0, 2.95, 0), radius: new Vector3(1.25, 1.1, 1.25), cards: 84, size: 0.95 }],
          11,
        ),
        wood: createWood([
          {
            path: [
              [0, -0.1, 0],
              [0.03, 0.9, 0.02],
              [0, 1.9, 0],
              [0.05, 2.7, 0],
            ],
            from: 0.1,
            to: 0.05,
          },
          {
            path: [
              [0, 1.7, 0],
              [0.3, 2.2, 0.1],
              [0.65, 2.8, 0.25],
            ],
            from: 0.05,
            to: 0.02,
          },
          {
            path: [
              [0, 1.75, 0],
              [-0.3, 2.25, 0.2],
              [-0.55, 2.9, 0.35],
            ],
            from: 0.05,
            to: 0.02,
          },
          {
            path: [
              [0, 1.8, 0],
              [0.05, 2.3, -0.35],
              [0.1, 2.9, -0.65],
            ],
            from: 0.05,
            to: 0.02,
          },
        ]),
        fruit: createFruit(),
      };
    case TreeKind.Palm:
      return {
        leaves: createFronds(7.2),
        wood: createWood([
          {
            path: [
              [0, -0.1, 0],
              [0.08, 2.4, 0],
              [0.04, 4.8, 0.05],
              [0, 7.3, 0],
            ],
            from: 0.3,
            to: 0.21,
          },
        ]),
        fruit: null,
      };
    case TreeKind.Pine:
      return {
        leaves: createCrown(
          [
            { centre: new Vector3(0, 7.4, 0), radius: new Vector3(2.9, 1.7, 2.9), cards: 110, size: 1.8 },
            { centre: new Vector3(1.5, 6.3, 0.9), radius: new Vector3(1.7, 1.1, 1.7), cards: 42, size: 1.5 },
            { centre: new Vector3(-1.5, 6.1, -0.8), radius: new Vector3(1.6, 1.1, 1.6), cards: 40, size: 1.5 },
          ],
          23,
        ),
        wood: createWood([
          {
            path: [
              [0, -0.1, 0],
              [0.1, 1.8, 0.05],
              [0, 3.8, 0.1],
              [0.1, 6.4, 0],
            ],
            from: 0.27,
            to: 0.12,
          },
          {
            path: [
              [0, 3.4, 0.1],
              [0.7, 4.6, 0.4],
              [1.6, 6, 0.9],
            ],
            from: 0.13,
            to: 0.05,
          },
          {
            path: [
              [0, 3.8, 0.1],
              [-0.7, 4.9, -0.3],
              [-1.6, 6, -0.8],
            ],
            from: 0.13,
            to: 0.05,
          },
        ]),
        fruit: null,
      };
  }
}

const SWAY = /* glsl */ `
{
  float phase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
  float bend = smoothstep(0.5, 6.0, transformed.y);
  transformed.x += sin(uTime * 1.3 + phase + transformed.z * 1.7) * 0.05 * bend;
  transformed.z += cos(uTime * 1.1 + phase + transformed.x * 1.9) * 0.05 * bend;
}
`;

function createLeafMaterial(map: DataTexture, isStill: boolean): MeshStandardMaterial {
  return toCityMaterial(
    new MeshStandardMaterial({
      map,
      vertexColors: true,
      roughness: 0.62,
      side: DoubleSide,
      alphaTest: 0.38,
      alphaToCoverage: true,
    }),
    {
      key: isStill ? 'leaves-still' : 'leaves',
      vertexHead: 'uniform float uTime;',
      ...(!isStill && { vertexMove: SWAY }),
      // Leaves between the camera and the rider dissolve, so a tree never blocks the view.
      color: /* glsl */ `
        if (cityHash(gl_FragCoord.xy) > smoothstep(2.5, 7.5, distance(vCityPosition, cameraPosition))) discard;
      `,
      // The built-in flip for back faces would undo the round shading.
      normal: 'normal = normalize(vNormal);',
      light: /* glsl */ `
        // Sunlight that comes through the leaves from behind.
        #if NUM_DIR_LIGHTS > 0
          float through = max(0.0, dot(normalize(vCityPosition - cameraPosition), uLight));
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * 0.1 * pow(through, 3.0);
        #endif
        reflectedLight.indirectDiffuse *= 1.25;
      `,
    },
  );
}

export function createLeafMaterials(isStill: boolean): Readonly<Record<TreeKind, MeshStandardMaterial>> {
  return {
    [TreeKind.Orange]: createLeafMaterial(drawLeaves(64, 24, 330, [78, 104]), isStill),
    [TreeKind.Palm]: createLeafMaterial(drawFrond(), isStill),
    [TreeKind.Pine]: createLeafMaterial(drawLeaves(46, 9, 900, [76, 100]), isStill),
  };
}

export const leafTint = (shade: number): Color => new Color().setHSL(0.24 + shade * 0.06, 0.25, 0.78 + shade * 0.2);
