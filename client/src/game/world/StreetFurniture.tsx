import { Light, lightAt, type WorldData } from '@deliveras/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type JSX } from 'react';
import {
  CircleGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { cityNow } from '../../state/city-time.ts';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { LAMP_ARM } from '../atmosphere/lamp-map.ts';
import { Instances, ScatteredInstances } from './Instances.tsx';
import { ModelBuilder } from './model-builder.ts';

const UP = new Vector3(0, 1, 0);
const place = (x: number, y: number, z: number, rotY: number): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, rotY), new Vector3(1, 1, 1));

/** Thin posts are lost in the haze further away than this. Metres. */
const POST_REACH = 280;
const LAMP_HEIGHT = 7.4;
const POLE = '#4b5253';

function createLampPost(): BufferGeometry {
  return new ModelBuilder({ smooth: true })
    .cylinder(0.12, 0.15, 0.9, 8, { at: [0, 0.45, 0], color: POLE })
    .cylinder(0.05, 0.085, LAMP_HEIGHT - 0.8, 6, { at: [0, 0.9 + (LAMP_HEIGHT - 0.8) / 2, 0], color: POLE })
    .cylinder(0.03, 0.04, LAMP_ARM, 5, {
      at: [0, LAMP_HEIGHT + 0.08, LAMP_ARM / 2],
      color: POLE,
      rotation: [Math.PI / 2 - 0.17, 0, 0],
    })
    .box([0.26, 0.09, 0.62], { at: [0, LAMP_HEIGHT + 0.22, LAMP_ARM], color: '#6a7071' })
    .build();
}

const SIGNAL = { height: 3.15, step: 0.3, lens: 0.105 } as const;

function createSignalPost(): BufferGeometry {
  const model = new ModelBuilder({ smooth: true })
    .cylinder(0.055, 0.07, SIGNAL.height, 10, { at: [0, SIGNAL.height / 2, 0], color: '#5c6263' })
    .roundedBox([0.34, 1.02, 0.24], 0.05, { at: [0, SIGNAL.height, 0.06], color: '#17191a' });
  for (const row of [1, 0, -1]) {
    // A hood over each lens keeps the sun off it.
    model.cylinder(0.13, 0.13, 0.2, 12, {
      at: [0, SIGNAL.height + row * SIGNAL.step, 0.22],
      color: '#121414',
      rotation: [Math.PI / 2, 0, 0],
    });
  }
  return model.build();
}

const LENSES = [Light.Red, Light.Yellow, Light.Green] as const;
/** Above 1 on purpose: lit lenses should glow. */
const LIT: Readonly<Record<Light, Color>> = {
  [Light.Red]: new Color(5, 0.16, 0.08),
  [Light.Yellow]: new Color(4.4, 2, 0.12),
  [Light.Green]: new Color(0.12, 3.6, 1.5),
};
const DARK: Readonly<Record<Light, Color>> = {
  [Light.Red]: new Color(0.05, 0.006, 0.004),
  [Light.Yellow]: new Color(0.045, 0.028, 0.004),
  [Light.Green]: new Color(0.004, 0.035, 0.02),
};

/** Repaints the lenses of the signals that have changed since `shown`. */
function updateLenses(lenses: InstancedMesh, signals: WorldData['signals'], shown: Array<Light | undefined>): void {
  const now = cityNow();
  for (const [index, { junction, group }] of signals.entries()) {
    const light = lightAt(now, junction, group);
    if (shown[index] === light) continue;
    shown[index] = light;
    for (const [row, lens] of LENSES.entries()) {
      lenses.setColorAt(index * LENSES.length + row, (lens === light ? LIT : DARK)[lens]);
    }
    if (lenses.instanceColor) lenses.instanceColor.needsUpdate = true;
  }
}

function TrafficLights({ signals }: { signals: WorldData['signals'] }): JSX.Element {
  const { posts, geometry, material, lenses } = useMemo(() => {
    const mesh = new InstancedMesh(
      new CircleGeometry(SIGNAL.lens, 20),
      new MeshBasicMaterial(),
      signals.length * LENSES.length,
    );
    for (const [index, { at, rotY }] of signals.entries()) {
      for (const [row] of LENSES.entries()) {
        const out = 0.325;
        const y = SIGNAL.height + (1 - row) * SIGNAL.step;
        mesh.setMatrixAt(
          index * LENSES.length + row,
          place(at[0] + Math.sin(rotY) * out, y, at[1] + Math.cos(rotY) * out, rotY),
        );
      }
    }
    return {
      posts: signals.map(({ at, rotY }) => place(at[0], 0, at[1], rotY)),
      geometry: createSignalPost(),
      material: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })),
      lenses: mesh,
    };
  }, [signals]);
  const shown = useRef<Array<Light | undefined>>([]);

  useFrame(() => updateLenses(lenses, signals, shown.current));

  return (
    <group>
      <Instances geometry={geometry} material={material} matrices={posts} castShadow />
      <primitive object={lenses} />
    </group>
  );
}

/** Lamp posts and traffic lights. */
export function StreetFurniture({ world }: { world: WorldData }): JSX.Element {
  const lamps = useMemo(
    () => ({
      post: createLampPost(),
      lens: new ModelBuilder().box([0.2, 0.02, 0.5], { at: [0, LAMP_HEIGHT + 0.17, LAMP_ARM], color: 'white' }).build(),
      metal: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 })),
      glass: toCityMaterial(new MeshStandardMaterial({ color: '#d8d8d2', roughness: 0.3 }), {
        key: 'lamp-glass',
        emissive: /* glsl */ `totalEmissiveRadiance += vec3(1.0, 0.8, 0.55) * uNight * 9.0;`,
      }),
      matrices: world.lamps.map(({ at, rotY }) => place(at[0], 0, at[1], rotY)),
    }),
    [world],
  );
  return (
    <group>
      <ScatteredInstances
        geometry={lamps.post}
        material={lamps.metal}
        matrices={lamps.matrices}
        castShadow
        reach={POST_REACH}
      />
      <ScatteredInstances geometry={lamps.lens} material={lamps.glass} matrices={lamps.matrices} />
      <TrafficLights signals={world.signals} />
    </group>
  );
}
