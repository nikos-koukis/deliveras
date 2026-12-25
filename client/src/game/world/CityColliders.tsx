import { CAR_SIZE, grow, type Point, type WorldData } from '@deliveras/shared';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';
import { ShapeUtils, Vector2 } from 'three';
import { DEFAULT_SIZE } from './landmarks.ts';
import { shoreEdges } from './shore.ts';

const WALL_HEIGHT = 6;
const TREE_RADIUS = 0.35;
const POLE_RADIUS = 0.12;
const BORDER = 2;
/** A rail nobody sees at the edge of the quay, low enough for the camera to look over. */
const SHORE_RAIL = { height: 1.2, thickness: 0.3 } as const;

function isConvex(ring: readonly Point[]): boolean {
  return ring.every(([bx, bz], index) => {
    const [ax, az] = ring[(index + ring.length - 1) % ring.length]!;
    const [cx, cz] = ring[(index + 1) % ring.length]!;
    return (bx - ax) * (cz - bz) - (bz - az) * (cx - bx) >= -1e-3;
  });
}

const prism = (ring: readonly Point[]): Float32Array =>
  new Float32Array(ring.flatMap(([x, z]) => [x, 0, z, x, WALL_HEIGHT, z]));

/** Convex outlines become one hull; others are cut into triangles first. */
function toHulls(ring: readonly Point[]): Float32Array[] {
  if (isConvex(ring)) return [prism(ring)];
  const faces = ShapeUtils.triangulateShape(
    ring.map(([x, z]) => new Vector2(x, z)),
    [],
  );
  return faces.map((face) => prism(face.map((index) => ring[index]!)));
}

/**
 * Creates every static collider directly in Rapier. There are thousands and they never
 * change, so a React component for each would only cost memory and start-up time.
 */
export function CityColliders({ world: city }: { world: WorldData }): null {
  const { world, rapier } = useRapier();

  useEffect(() => {
    const { ColliderDesc, RigidBodyDesc } = rapier;
    const body = world.createRigidBody(RigidBodyDesc.fixed());
    const add = (shape: ReturnType<typeof ColliderDesc.ball> | null): void => {
      if (shape) world.createCollider(shape.setFriction(0).setRestitution(0), body);
    };
    for (const ring of city.solids) for (const hull of toHulls(ring)) add(ColliderDesc.convexHull(hull));
    for (const { at, scale } of city.trees) {
      add(ColliderDesc.cylinder(2, TREE_RADIUS * scale).setTranslation(at[0], 2, at[1]));
    }
    for (const { at, rotY } of city.cars) {
      add(
        ColliderDesc.cuboid(CAR_SIZE.width / 2, CAR_SIZE.height / 2, CAR_SIZE.length / 2)
          .setTranslation(at[0], CAR_SIZE.height / 2, at[1])
          .setRotation({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) }),
      );
    }
    for (const { at } of [...city.lamps, ...city.signals]) {
      add(ColliderDesc.cylinder(2, POLE_RADIUS).setTranslation(at[0], 2, at[1]));
    }
    for (const { kind, at, size = DEFAULT_SIZE.fountain } of city.landmarks) {
      if (kind === 'fountain') add(ColliderDesc.cylinder(2, size[0] / 2).setTranslation(at[0], 2, at[1]));
    }
    for (const { from, to, length, seaward } of shoreEdges(city.land, grow(city.bounds, 10))) {
      const turn = Math.atan2(seaward[0], seaward[1]);
      add(
        ColliderDesc.cuboid(length / 2, SHORE_RAIL.height / 2, SHORE_RAIL.thickness / 2)
          .setTranslation(
            (from[0] + to[0]) / 2 - seaward[0] * 0.4,
            SHORE_RAIL.height / 2,
            (from[1] + to[1]) / 2 - seaward[1] * 0.4,
          )
          .setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }),
      );
    }
    // Invisible fence round the playable area.
    const { minX, maxX, minZ, maxZ } = city.bounds;
    const [midX, midZ] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
    const [halfX, halfZ] = [(maxX - minX) / 2 + BORDER, (maxZ - minZ) / 2 + BORDER];
    for (const side of [-1, 1]) {
      add(ColliderDesc.cuboid(halfX, WALL_HEIGHT, BORDER).setTranslation(midX, 0, midZ + side * halfZ));
      add(ColliderDesc.cuboid(BORDER, WALL_HEIGHT, halfZ).setTranslation(midX + side * halfX, 0, midZ));
    }
    return () => {
      // When <Physics> unmounts it frees its world first; removing a freed body panics the WebAssembly.
      if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
    };
  }, [city, rapier, world]);

  return null;
}
