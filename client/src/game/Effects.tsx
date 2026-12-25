import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Box3, DepthTexture, HalfFloatType, MathUtils, Vector2, Vector3, WebGLRenderTarget, type Camera } from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { cityUniforms } from './atmosphere/city-material.ts';

const MULTISAMPLES = 4;
const OCCLUSION = { radius: 1.1, thickness: 1.2, distanceFallOff: 1, scale: 1.15, samples: 16 } as const;
/** Metres around the camera with darker corners. Further out the depth is too coarse and they turn into dirt. */
const OCCLUSION_REACH = 250;
/** By day only the sun and its reflections glow; white walls in the sun must not. */
const GLOW = { strength: 0.32, radius: 0.55, threshold: { day: 4, night: 1.15 } } as const;
/** Anything above 0 takes over drawing from React Three Fiber. */
const RENDER_PRIORITY = 1;

const reach = new Vector3().setScalar(OCCLUSION_REACH * 2);
const nearby = new Box3();

function followCamera(occlusion: GTAOPass, camera: Camera): void {
  occlusion.setSceneClipBox(nearby.setFromCenterAndSize(camera.position, reach));
}

function followDaylight(glow: UnrealBloomPass): void {
  glow.threshold = MathUtils.lerp(GLOW.threshold.day, GLOW.threshold.night, cityUniforms.uNight.value);
}

/** Draws the scene in HDR, darkens corners and contact points, lets bright lights glow, then tone maps. */
export function Effects(): null {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const dpr = useThree((state) => state.viewport.dpr);

  const passes = useMemo(() => {
    const drawn = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      samples: MULTISAMPLES,
      depthTexture: new DepthTexture(1, 1),
    });
    const shaded = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    const occlusion = new GTAOPass(scene, camera, 1, 1);
    // Without a normal buffer the pass derives normals from depth, which saves drawing the city twice.
    occlusion.setGBuffer(drawn.depthTexture ?? undefined);
    occlusion.updateGtaoMaterial(OCCLUSION);
    occlusion.renderToScreen = false;
    const glow = new UnrealBloomPass(new Vector2(1, 1), GLOW.strength, GLOW.radius, GLOW.threshold.night);
    glow.renderToScreen = false;
    const output = new OutputPass();
    output.renderToScreen = true;
    return { drawn, shaded, occlusion, glow, output };
  }, [scene, camera]);

  useEffect(() => {
    const [width, height] = [Math.round(size.width * dpr), Math.round(size.height * dpr)];
    passes.drawn.setSize(width, height);
    passes.shaded.setSize(width, height);
    // Occlusion is soft anyway: half resolution costs a quarter.
    passes.occlusion.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    passes.glow.setSize(width, height);
  }, [passes, size, dpr]);

  useEffect(
    () => () => {
      for (const part of Object.values(passes)) part.dispose();
    },
    [passes],
  );

  useFrame((_, delta) => {
    const { drawn, shaded, occlusion, glow, output } = passes;
    gl.setRenderTarget(drawn);
    gl.render(scene, camera);
    followCamera(occlusion, camera);
    occlusion.render(gl, shaded, drawn, delta, false);
    followDaylight(glow);
    glow.render(gl, drawn, shaded, delta, false);
    output.render(gl, drawn, shaded, delta, false);
  }, RENDER_PRIORITY);

  return null;
}
