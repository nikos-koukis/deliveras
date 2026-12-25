import { RoadSign } from '@deliveras/shared';
import { SIGN_FONT } from './sign-font.ts';
import type { Draw } from './textures.ts';

/** Colours of the Greek highway code. */
const RED = '#b80f1c';
const BLUE = '#0b4ea2';
const WHITE = '#f6f6f2';
const BLACK = '#161616';
/** The unpainted back of a plate. */
const METAL = '#8f9598';

export const PlateShape = { Disc: 'disc', Octagon: 'octagon', Square: 'square' } as const;
export type PlateShape = (typeof PlateShape)[keyof typeof PlateShape];

type Context = CanvasRenderingContext2D;

/** Fills the outline of a plate, `inset` as a share of its size. Everything outside stays transparent. */
function fillPlate(context: Context, shape: PlateShape, size: number, color: string, inset = 0): void {
  const middle = size / 2;
  const radius = middle * 0.97 - size * inset;
  context.fillStyle = color;
  context.beginPath();
  if (shape === PlateShape.Disc) context.arc(middle, middle, radius, 0, Math.PI * 2);
  else if (shape === PlateShape.Square)
    context.roundRect(middle - radius, middle - radius, radius * 2, radius * 2, size * 0.06);
  else {
    // `radius` reaches the flat sides, not the corners.
    for (let corner = 0; corner < 8; corner += 1) {
      const angle = ((corner + 0.5) * Math.PI) / 4;
      const reach = radius / Math.cos(Math.PI / 8);
      context.lineTo(middle + Math.cos(angle) * reach, middle + Math.sin(angle) * reach);
    }
  }
  context.closePath();
  context.fill();
}

function strokeLine(
  context: Context,
  color: string,
  width: number,
  points: ReadonlyArray<readonly [number, number]>,
): void {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineJoin = 'round';
  context.lineCap = 'butt';
  context.beginPath();
  for (const [x, y] of points) context.lineTo(x, y);
  context.stroke();
}

function fillTriangle(context: Context, color: string, points: ReadonlyArray<readonly [number, number]>): void {
  context.fillStyle = color;
  context.beginPath();
  for (const [x, y] of points) context.lineTo(x, y);
  context.closePath();
  context.fill();
}

function writeCentred(context: Context, text: string, size: number, height: number): void {
  context.fillStyle = WHITE;
  context.font = `800 ${size * height}px ${SIGN_FONT}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, size / 2, size * 0.53);
}

function drawArrowUp(context: Context, size: number): void {
  const at = (share: number): number => size * share;
  strokeLine(context, WHITE, at(0.13), [
    [at(0.5), at(0.82)],
    [at(0.5), at(0.42)],
  ]);
  fillTriangle(context, WHITE, [
    [at(0.5), at(0.15)],
    [at(0.73), at(0.45)],
    [at(0.27), at(0.45)],
  ]);
}

/** A ban: white disc, red ring, a bent black arrow to the left and a red bar across it. */
function drawNoLeftTurn(context: Context, size: number): void {
  const at = (share: number): number => size * share;
  fillPlate(context, PlateShape.Disc, size, RED);
  fillPlate(context, PlateShape.Disc, size, WHITE, 0.1);
  strokeLine(context, BLACK, at(0.095), [
    [at(0.6), at(0.78)],
    [at(0.6), at(0.42)],
    [at(0.42), at(0.42)],
  ]);
  fillTriangle(context, BLACK, [
    [at(0.2), at(0.42)],
    [at(0.44), at(0.28)],
    [at(0.44), at(0.56)],
  ]);
  strokeLine(context, RED, at(0.085), [
    [at(0.19), at(0.19)],
    [at(0.81), at(0.81)],
  ]);
}

function drawWalker(context: Context, x: number, foot: number, height: number): void {
  const width = height * 0.13;
  context.fillStyle = WHITE;
  context.beginPath();
  context.arc(x, foot - height * 0.9, height * 0.1, 0, Math.PI * 2);
  context.fill();
  const limb = (...points: ReadonlyArray<readonly [number, number]>): void =>
    strokeLine(
      context,
      WHITE,
      width,
      points.map(([across, up]) => [x + across * height, foot - up * height] as const),
    );
  limb([0, 0.78], [0, 0.42]);
  limb([0, 0.46], [-0.1, 0.24], [-0.17, 0]);
  limb([0, 0.46], [0.11, 0.25], [0.14, 0]);
  limb([-0.2, 0.5], [0, 0.72], [0.19, 0.52]);
}

export interface PlateArt {
  shape: PlateShape;
  /** Metres across. */
  size: number;
  draw: Draw;
}

export const ROAD_SIGNS: Readonly<Record<RoadSign, PlateArt>> = {
  [RoadSign.Stop]: {
    shape: PlateShape.Octagon,
    size: 0.9,
    draw: (context, size) => {
      fillPlate(context, PlateShape.Octagon, size, WHITE);
      fillPlate(context, PlateShape.Octagon, size, RED, 0.035);
      writeCentred(context, 'STOP', size, 0.36);
    },
  },
  [RoadSign.NoEntry]: {
    shape: PlateShape.Disc,
    size: 0.85,
    draw: (context, size) => {
      fillPlate(context, PlateShape.Disc, size, WHITE);
      fillPlate(context, PlateShape.Disc, size, RED, 0.025);
      context.fillStyle = WHITE;
      context.fillRect(size * 0.17, size * 0.41, size * 0.66, size * 0.18);
    },
  },
  [RoadSign.OneWay]: {
    shape: PlateShape.Square,
    size: 0.8,
    draw: (context, size) => {
      fillPlate(context, PlateShape.Square, size, WHITE);
      fillPlate(context, PlateShape.Square, size, BLUE, 0.025);
      drawArrowUp(context, size);
    },
  },
  [RoadSign.StraightOnly]: {
    shape: PlateShape.Disc,
    size: 0.85,
    draw: (context, size) => {
      fillPlate(context, PlateShape.Disc, size, WHITE);
      fillPlate(context, PlateShape.Disc, size, BLUE, 0.025);
      drawArrowUp(context, size);
    },
  },
  [RoadSign.NoLeftTurn]: { shape: PlateShape.Disc, size: 0.85, draw: drawNoLeftTurn },
  [RoadSign.NoRightTurn]: {
    shape: PlateShape.Disc,
    size: 0.85,
    draw: (context, size) => {
      context.translate(size, 0);
      context.scale(-1, 1);
      drawNoLeftTurn(context, size);
    },
  },
  [RoadSign.NoParking]: {
    shape: PlateShape.Disc,
    size: 0.75,
    draw: (context, size) => {
      fillPlate(context, PlateShape.Disc, size, RED);
      fillPlate(context, PlateShape.Disc, size, BLUE, 0.1);
      strokeLine(context, RED, size * 0.09, [
        [size * 0.2, size * 0.2],
        [size * 0.8, size * 0.8],
      ]);
    },
  },
  [RoadSign.Pedestrians]: {
    shape: PlateShape.Disc,
    size: 0.85,
    draw: (context, size) => {
      fillPlate(context, PlateShape.Disc, size, WHITE);
      fillPlate(context, PlateShape.Disc, size, BLUE, 0.025);
      drawWalker(context, size * 0.42, size * 0.84, size * 0.68);
      drawWalker(context, size * 0.68, size * 0.84, size * 0.46);
    },
  },
  [RoadSign.CarPark]: {
    shape: PlateShape.Square,
    size: 0.85,
    draw: (context, size) => {
      fillPlate(context, PlateShape.Square, size, WHITE);
      fillPlate(context, PlateShape.Square, size, BLUE, 0.025);
      writeCentred(context, 'P', size, 0.86);
    },
  },
};

export const drawPlateBack =
  (shape: PlateShape): Draw =>
  (context, size) =>
    fillPlate(context, shape, size, METAL);
