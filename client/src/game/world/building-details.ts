import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { BALCONY_DEPTH, type Detail } from './city-mesh.ts';
import { ModelBuilder } from './model-builder.ts';

const RAIL_HEIGHT = 1.02;
const PANEL_HEIGHT = 0.86;

/** Balustrade planes; `aSolid` is 0 where the shader cuts them into bars. */
function createRails(): BufferGeometry {
  const plane = (width: number, matrix: Matrix4): BufferGeometry =>
    new PlaneGeometry(width, RAIL_HEIGHT).toNonIndexed().applyMatrix4(matrix);
  const y = RAIL_HEIGHT / 2 + 0.08;
  const out = BALCONY_DEPTH - 0.06;
  const bars = [
    plane(1, new Matrix4().makeTranslation(0, y, out)),
    plane(out, new Matrix4().makeRotationY(-Math.PI / 2).setPosition(-0.5, y, out / 2)),
    plane(out, new Matrix4().makeRotationY(Math.PI / 2).setPosition(0.5, y, out / 2)),
  ];
  const solid = new ModelBuilder()
    .box([1, 0.05, 0.06], { at: [0, RAIL_HEIGHT + 0.08, out], color: 'white' })
    .box([1, 0.03, 0.03], { at: [0, 0.16, out], color: 'white' })
    .build();
  solid.deleteAttribute('color');
  const parts = [...bars, solid].map((part) => {
    part.deleteAttribute('uv');
    const count = part.getAttribute('position').count;
    part.setAttribute('aSolid', new Float32BufferAttribute(new Float32Array(count).fill(part === solid ? 1 : 0), 1));
    return part;
  });
  return mergeGeometries(parts);
}

function createAwning(): BufferGeometry {
  const [reach, drop, valance] = [1.25, 0.5, 0.22];
  const rows: ReadonlyArray<readonly [y: number, z: number]> = [
    [0, 0.04],
    [-drop, reach],
    [-drop - valance, reach + 0.01],
  ];
  const positions: number[] = [];
  for (const [index, [y, z]] of rows.slice(1).entries()) {
    const [topY, topZ] = rows[index]!;
    positions.push(-0.5, y, z, 0.5, y, z, 0.5, topY, topZ, -0.5, y, z, 0.5, topY, topZ, -0.5, topY, topZ);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function createCooler(): BufferGeometry {
  return new ModelBuilder()
    .box([0.82, 0.58, 0.3], { at: [0, 0, 0], color: '#c9c8c2' })
    .cylinder(0.22, 0.22, 0.02, 18, { at: [-0.12, 0, 0.155], color: '#4a4c4d', rotation: [Math.PI / 2, 0, 0] })
    .cylinder(0.05, 0.05, 0.03, 8, { at: [-0.12, 0, 0.16], color: '#8f9190', rotation: [Math.PI / 2, 0, 0] })
    .box([0.7, 0.04, 0.34], { at: [0, -0.33, 0], color: '#77797a' })
    .build();
}

function createHeater(): BufferGeometry {
  return new ModelBuilder()
    .box([1.9, 0.08, 1.5], { at: [0, 0.62, 0.35], color: '#1b2836', rotation: [0.75, 0, 0] })
    .box([1.96, 0.05, 1.56], { at: [0, 0.6, 0.33], color: '#9ba0a2', rotation: [0.75, 0, 0] })
    .cylinder(0.27, 0.27, 1.8, 14, { at: [0, 1.3, -0.35], color: '#d4d6d6', rotation: [0, 0, Math.PI / 2] })
    .box([0.06, 1.2, 0.06], { at: [-0.7, 0.6, -0.35], color: '#80868a' })
    .box([0.06, 1.2, 0.06], { at: [0.7, 0.6, -0.35], color: '#80868a' })
    .build();
}

function createAntenna(): BufferGeometry {
  const model = new ModelBuilder().box([0.04, 3.2, 0.04], { at: [0, 1.6, 0], color: '#8a8d8f' });
  model.box([1.5, 0.03, 0.03], { at: [0, 3, 0], color: '#a6a9aa' });
  for (let bar = 0; bar < 7; bar += 1) {
    model.box([0.02, 0.02, 0.75 - bar * 0.06], { at: [-0.7 + bar * 0.23, 3, 0], color: '#a6a9aa' });
  }
  return model.build();
}

const white = 'white';
/** One small model per kind; widths are 1 m and stretched per instance. */
export function createDetailGeometries(): Readonly<Record<Detail, BufferGeometry>> {
  const depth = BALCONY_DEPTH;
  return {
    slabs: new ModelBuilder().box([1, 0.17, depth], { at: [0, 0, depth / 2], color: white }).build(),
    rails: createRails(),
    panels: new ModelBuilder()
      .box([1, PANEL_HEIGHT, 0.07], { at: [0, PANEL_HEIGHT / 2 + 0.08, depth - 0.05], color: white })
      .box([0.02, PANEL_HEIGHT, depth], { at: [-0.49, PANEL_HEIGHT / 2 + 0.08, depth / 2], color: white })
      .box([0.02, PANEL_HEIGHT, depth], { at: [0.49, PANEL_HEIGHT / 2 + 0.08, depth / 2], color: white })
      .box([1, 0.05, 0.05], { at: [0, PANEL_HEIGHT + 0.22, depth - 0.05], color: '#6d7072' })
      .build(),
    awnings: createAwning(),
    coolers: createCooler(),
    heaters: createHeater(),
    cornices: new ModelBuilder().box([1, 1, 1], { at: [0, 0.5, 0.5], color: white }).build(),
    huts: new ModelBuilder()
      .box([3.3, 2.5, 2.9], { at: [0, 1.25, 0], color: white })
      .box([3.6, 0.14, 3.2], { at: [0, 2.55, 0], color: '#c9c4b8' })
      .box([0.9, 2, 0.05], { at: [0.6, 1, 1.46], color: '#5c6467' })
      .build(),
    antennas: createAntenna(),
  };
}

/** Details stop being drawn where they are only two or three pixels high. Metres. */
export const DETAIL_REACH: Readonly<Record<Detail, number>> = {
  slabs: 420,
  rails: 240,
  panels: 300,
  awnings: 300,
  coolers: 160,
  heaters: 260,
  cornices: 300,
  huts: 700,
  antennas: 200,
};

export const CASTS_SHADOW: ReadonlySet<Detail> = new Set<Detail>([
  'slabs',
  'panels',
  'awnings',
  'heaters',
  'cornices',
  'huts',
  'coolers',
]);

export function createDetailMaterials(): Readonly<Record<Detail, MeshStandardMaterial>> {
  const plain = toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), {
    key: 'weathered',
    color: /* glsl */ `diffuseColor.rgb *= 0.82 + 0.28 * cityNoise(vCityPosition.xz * 0.9 + vCityPosition.y * 1.7);`,
  });
  const bars = toCityMaterial(
    new MeshStandardMaterial({ roughness: 0.55, side: DoubleSide, transparent: true, depthWrite: false }),
    {
      key: 'bars',
      vertexHead: 'attribute float aSolid; varying float vSolid;',
      vertexMain: 'vSolid = aSolid;',
      head: 'varying float vSolid;',
      color: /* glsl */ `
      {
        const float PITCH = 0.115;
        const float BAR = 0.02;
        vec3 facing = normalize(vCityNormal);
        float along = dot(vCityPosition.xz, vec2(facing.z, -facing.x));
        float pixel = max(fwidth(along), 1e-4);
        float from = abs(fract(along / PITCH) - 0.5) * PITCH;
        float bar = 1.0 - smoothstep(BAR * 0.5 - pixel * 0.5, BAR * 0.5 + pixel * 0.5, from);
        // Far away the bars melt into an even tint instead of a shimmering pattern.
        bar = mix(bar, BAR / PITCH, smoothstep(PITCH * 0.25, PITCH * 0.6, pixel));
        diffuseColor.a = max(bar, step(0.5, vSolid));
        if (diffuseColor.a < 0.02) discard;
      }
    `,
    },
  );
  const canvas = toCityMaterial(new MeshStandardMaterial({ roughness: 0.95, side: DoubleSide }), {
    key: 'canvas',
    color: /* glsl */ `diffuseColor.rgb *= 0.75 + 0.35 * cityNoise(vCityPosition.xz * 1.3 + vCityPosition.y);`,
    // Sunlight shines through the cloth.
    light: /* glsl */ `reflectedLight.indirectDiffuse += diffuseColor.rgb * uSkyGlow * 0.12;`,
  });
  return {
    slabs: plain,
    rails: bars,
    panels: plain,
    awnings: canvas,
    coolers: plain,
    heaters: plain,
    cornices: plain,
    huts: plain,
    antennas: plain,
  };
}
