import type { Point } from '@deliveras/shared';
import { BufferGeometry, Color, Float32BufferAttribute, type ColorRepresentation } from 'three';

type Vertex = readonly [number, number, number];
export type UvRect = readonly [u0: number, v0: number, u1: number, v1: number];

const FULL: UvRect = [0, 0, 1, 1];
const WHITE = new Color('white');

/** Collects many quads and triangles into one indexed geometry. */
export class QuadMesh {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  /** Corners counter-clockwise as seen from the front: bottom-left, bottom-right, top-right, top-left. */
  quad(
    corners: readonly [Vertex, Vertex, Vertex, Vertex],
    normal: Vertex,
    [u0, v0, u1, v1] = FULL,
    color = WHITE,
  ): void {
    const base = this.positions.length / 3;
    for (const corner of corners) {
      this.positions.push(...corner);
      this.normals.push(...normal);
      this.colors.push(color.r, color.g, color.b);
    }
    this.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** One texel for the whole triangle: used for plain roofs. */
  triangle(
    corners: readonly [Vertex, Vertex, Vertex],
    normal: Vertex,
    uv: readonly [number, number],
    color: Color,
  ): void {
    const base = this.positions.length / 3;
    for (const corner of corners) {
      this.positions.push(...corner);
      this.normals.push(...normal);
      this.uvs.push(...uv);
      this.colors.push(color.r, color.g, color.b);
    }
    this.indices.push(base, base + 1, base + 2);
  }

  /** A flat, upward-facing quad on the ground; UVs are world metres so neighbours tile seamlessly. */
  ground(a: Point, b: Point, c: Point, d: Point, y: number, color = WHITE): void {
    const base = this.positions.length / 3;
    for (const [x, z] of [a, b, c, d]) {
      this.positions.push(x, y, z);
      this.normals.push(0, 1, 0);
      this.uvs.push(x, -z);
      this.colors.push(color.r, color.g, color.b);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** An upright sign centred at (x, y, z), readable from the `rotY` side. */
  sign(x: number, y: number, z: number, rotY: number, width: number, height: number, uv: UvRect): void {
    const [nx, nz] = [Math.sin(rotY), Math.cos(rotY)];
    const [rx, rz] = [(nz * width) / 2, (-nx * width) / 2];
    const [bottom, top] = [y - height / 2, y + height / 2];
    this.quad(
      [
        [x - rx, bottom, z - rz],
        [x + rx, bottom, z + rz],
        [x + rx, top, z + rz],
        [x - rx, top, z - rz],
      ],
      [nx, 0, nz],
      uv,
    );
  }

  get isEmpty(): boolean {
    return this.indices.length === 0;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

export const toColor = (value: ColorRepresentation): Color => new Color(value);
