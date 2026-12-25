import type { Point } from '@deliveras/shared';
import { LatheGeometry, Vector2, type BufferGeometry } from 'three';
import { ModelBuilder } from './model-builder.ts';

const MARBLE = '#d9d3c5';
const MARBLE_WORN = '#c3bba9';
const BRICK = '#b07f62';
const RUBBLE = '#c9b592';
const SHADOW = '#2c241d';

/** The Roman Odeon: tiers of marble seats in half a circle, facing a brick stage wall. Origin: middle of the
 * straight side, which looks towards +z. */
export function createOdeon([width, depth]: Point): BufferGeometry {
  const model = new ModelBuilder({ smooth: true });
  const radius = width / 2;
  const middle = -(depth - radius);
  const [rows, first] = [11, radius * 0.36];
  const tread = (radius - 1.4 - first) / rows;
  const rise = 0.52;

  const tiers: Vector2[] = [new Vector2(first, 0.05)];
  for (let row = 0; row < rows; row += 1) {
    const top = (row + 1) * rise;
    tiers.push(new Vector2(first + row * tread, top), new Vector2(first + (row + 1) * tread, top));
  }
  const crest = rows * rise + 1.5;
  /** Shells open towards the stage. */
  const shell = (outline: Vector2[], color: string): void => {
    model.part(new LatheGeometry(outline, 40, Math.PI / 2, Math.PI), { at: [0, 0, middle], color });
  };
  // Outlines run up the outside and down the inside, so every face looks away from the stone.
  shell([new Vector2(radius, 0), new Vector2(radius, crest)], BRICK);
  shell([new Vector2(radius, crest), new Vector2(radius - 1.4, crest), new Vector2(radius - 1.4, rows * rise)], RUBBLE);
  shell(tiers.toReversed(), MARBLE);
  // Buttresses with dark arches between them round the outside.
  const piers = 15;
  for (let pier = 0; pier < piers; pier += 1) {
    const turn = Math.PI / 2 + ((pier + 0.5) / piers) * Math.PI;
    const at = (out: number, y: number): [number, number, number] => [
      Math.sin(turn) * out,
      y,
      middle + Math.cos(turn) * out,
    ];
    model
      .box([0.9, crest * 0.82, 0.8], { at: at(radius + 0.2, crest * 0.41), color: RUBBLE, rotation: [0, turn, 0] })
      .box([1.1, 2.2, 0.1], {
        at: [
          Math.sin(turn + Math.PI / piers) * (radius + 0.02),
          1.1,
          middle + Math.cos(turn + Math.PI / piers) * (radius + 0.02),
        ],
        color: SHADOW,
        rotation: [0, turn + Math.PI / piers, 0],
      });
  }
  // The ends of the tiers, stepped down towards the stage.
  for (const side of [-1, 1]) {
    for (let row = 0; row < rows; row += 1) {
      const top = (row + 1) * rise;
      model.box([tread, top, 1.2], {
        at: [side * (first + (row + 0.5) * tread), top / 2, middle + 0.6],
        color: MARBLE_WORN,
      });
    }
    model.box([1.4, crest, 1.2], { at: [side * (radius - 0.7), crest / 2, middle + 0.6], color: BRICK });
  }
  // Orchestra floor, stage and the wall behind it, with niches for statues.
  const [stage, wall] = [-2.4, 7.4];
  model
    .cylinder(first, first, 0.06, 40, { at: [0, 0.08, middle], color: '#8f9aa0' })
    .box([width * 0.82, 1.1, 4.6], { at: [0, 0.55, stage - 2.8], color: MARBLE_WORN })
    .box([width, wall, 1.3], { at: [0, wall / 2, stage + 0.4], color: BRICK })
    .box([width + 0.3, 0.3, 1.5], { at: [0, wall * 0.62, stage + 0.4], color: MARBLE });
  for (let niche = 0; niche < 7; niche += 1) {
    const x = ((niche - 3) * width) / 8;
    const isDoor = niche % 2 === 1;
    const height = isDoor ? 3 : 1.9;
    for (const face of [-1, 1]) {
      model.box([isDoor ? 1.7 : 1.2, height, 0.1], {
        at: [x, isDoor ? height / 2 + (face < 0 ? 1.1 : 0) : 3, stage + 0.4 + face * 0.66],
        color: SHADOW,
      });
    }
    if (!isDoor) model.cylinder(0.16, 0.24, 1.4, 10, { at: [x, 2.8, stage - 0.3], color: MARBLE });
  }
  // Broken tops: the wall never survived to one height.
  for (let block = 0; block < 9; block += 1) {
    const height = 0.4 + ((block * 7) % 5) * 0.32;
    model.box([width / 10, height, 1.3], {
      at: [((block - 4) * width) / 9.4, wall + height / 2, stage + 0.4],
      color: BRICK,
    });
  }
  return model.build();
}

/** Excavated walls: low, uneven and following the outline on the map. */
export function createRuin(outline: readonly Point[]): BufferGeometry {
  const model = new ModelBuilder();
  for (const [index, [ax, az]] of outline.entries()) {
    const [bx, bz] = outline[(index + 1) % outline.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.3) continue;
    const pieces = Math.max(1, Math.round(length / 2.4));
    const rotation = [0, -Math.atan2(bz - az, bx - ax), 0] as const;
    for (let piece = 0; piece < pieces; piece += 1) {
      const share = (piece + 0.5) / pieces;
      const roll = Math.abs(Math.sin(ax * 3.1 + az * 1.7 + piece * 5.3));
      const height = 1 + roll * 1.7;
      model.box([length / pieces + 0.05, height, 0.7], {
        at: [ax + (bx - ax) * share, height / 2, az + (bz - az) * share],
        color: roll > 0.5 ? RUBBLE : BRICK,
        rotation,
      });
    }
  }
  return model.build();
}
