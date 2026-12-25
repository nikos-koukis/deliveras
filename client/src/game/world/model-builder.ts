import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector2,
  Vector3,
  type ColorRepresentation,
  type Shape,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Triple = readonly [number, number, number];

export interface Placement {
  at: Triple;
  color: ColorRepresentation;
  rotation?: Triple;
}

/** Edges sharper than this (radians) stay sharp on smooth models. */
const CREASE = 0.7;

/**
 * Builds one vertex-coloured mesh out of simple shapes, so a whole model (scooter, lamp,
 * theatre) costs a single draw call.
 *
 * @example
 * const crate = new ModelBuilder().box([1, 1, 1], { at: [0, 0.5, 0], color: 'brown' }).build();
 */
export class ModelBuilder {
  private readonly parts: BufferGeometry[] = [];
  private readonly isSmooth: boolean;

  /** Smooth models blend the light over round shapes; the others keep every facet. */
  constructor({ smooth = false }: { smooth?: boolean } = {}) {
    this.isSmooth = smooth;
  }

  box(size: Triple, placement: Placement): this {
    return this.add(new BoxGeometry(...size), placement);
  }

  /** Stands upright (along y) unless rotated. */
  cylinder(radiusTop: number, radiusBottom: number, height: number, sides: number, placement: Placement): this {
    return this.add(new CylinderGeometry(radiusTop, radiusBottom, height, sides), placement);
  }

  cone(radius: number, height: number, sides: number, placement: Placement, rings = 1): this {
    return this.add(new ConeGeometry(radius, height, sides, rings), placement);
  }

  ball(radius: number, placement: Placement & { squash?: number }): this {
    const geometry = new IcosahedronGeometry(radius, 1);
    if (placement.squash) geometry.scale(1, placement.squash, 1);
    return this.add(geometry, placement);
  }

  /** A true sphere, for smooth models. */
  sphere(radius: number, placement: Placement & { stretch?: Triple }): this {
    const geometry = new SphereGeometry(radius, 18, 12);
    if (placement.stretch) geometry.scale(...placement.stretch);
    return this.add(geometry, placement);
  }

  roundedBox(size: Triple, radius: number, placement: Placement): this {
    return this.add(new RoundedBoxGeometry(...size, 3, radius), placement);
  }

  /** A rounded limb from one point to another. */
  limb(from: Triple, to: Triple, radius: number, color: ColorRepresentation): this {
    const [start, end] = [new Vector3(...from), new Vector3(...to)];
    const along = end.clone().sub(start);
    const geometry = new CapsuleGeometry(radius, along.length(), 4, 10);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.normalize()));
    return this.add(geometry, { at: start.add(end).multiplyScalar(0.5).toArray(), color });
  }

  /** Spins an outline of [radius, height] points round the y axis. */
  lathe(outline: ReadonlyArray<readonly [number, number]>, sides: number, placement: Placement): this {
    return this.add(
      new LatheGeometry(
        outline.map(([x, y]) => new Vector2(x, y)),
        sides,
      ),
      placement,
    );
  }

  /** Pushes a flat outline (x right, y up) back by `depth`; `bevel` rounds the rim. */
  extrude(shape: Shape, depth: number, placement: Placement, bevel = 0, curveSegments = 8): this {
    const geometry = new ExtrudeGeometry(shape, {
      depth: depth - bevel * 2,
      curveSegments,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelOffset: -bevel,
      bevelSegments: 3,
    });
    geometry.translate(0, 0, -depth / 2 + bevel);
    return this.add(geometry, placement);
  }

  /** Adds a ready geometry, e.g. one bent by hand. */
  part(geometry: BufferGeometry, placement: Placement): this {
    return this.add(geometry, placement);
  }

  /** Triangular prism (pediment, roof): `width` along x, `depth` along z. */
  gable(width: number, height: number, depth: number, placement: Placement): this {
    const geometry = new CylinderGeometry(1, 1, 1, 3, 1);
    // A 3-sided cylinder on its side is a prism with the apex up; scale it to fit.
    geometry.rotateX(-Math.PI / 2);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    geometry.translate(0, -min.y, 0);
    geometry.scale(width / (max.x - min.x), height / (max.y - min.y), depth / (max.z - min.z));
    return this.add(geometry, placement);
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    return merged;
  }

  private add(source: BufferGeometry, { at, color, rotation = [0, 0, 0] }: Placement): this {
    // Non-indexed, so every face can have its own normals.
    const geometry = source.index ? source.toNonIndexed() : source;
    geometry.deleteAttribute('uv');
    geometry.applyMatrix4(
      new Matrix4().compose(
        new Vector3(...at),
        new Quaternion().setFromEuler(new Euler(...rotation)),
        new Vector3(1, 1, 1),
      ),
    );
    if (this.isSmooth) toCreasedNormals(geometry, CREASE);
    else geometry.computeVertexNormals();
    const { r, g, b } = new Color(color);
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) colors.set([r, g, b], index * 3);
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    this.parts.push(geometry);
    return this;
  }
}
