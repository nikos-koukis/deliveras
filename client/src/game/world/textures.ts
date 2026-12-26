import { CanvasTexture, SRGBColorSpace } from 'three';
import type { UvRect } from './quad-mesh.ts';
import { SIGN_FONT } from './sign-font.ts';

export type Draw = (context: CanvasRenderingContext2D, width: number, height: number) => void;

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  return [canvas, context];
}

function toTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export interface Atlas {
  texture: CanvasTexture;
  uv: (key: string) => UvRect;
}

/** Packs many small drawings into one texture, so all signs of a kind share a draw call. */
export function createAtlas(
  entries: ReadonlyArray<{ key: string; draw: Draw }>,
  cellWidth: number,
  cellHeight: number,
  columns: number,
): Atlas {
  const rows = Math.max(1, Math.ceil(entries.length / columns));
  const [canvas, context] = createCanvas(cellWidth * columns, cellHeight * rows);
  const rects = new Map<string, UvRect>();
  for (const [index, { key, draw }] of entries.entries()) {
    const x = (index % columns) * cellWidth;
    const y = Math.floor(index / columns) * cellHeight;
    context.save();
    context.translate(x, y);
    context.beginPath();
    context.rect(0, 0, cellWidth, cellHeight);
    context.clip();
    draw(context, cellWidth, cellHeight);
    context.restore();
    rects.set(key, [
      x / canvas.width,
      1 - (y + cellHeight) / canvas.height,
      (x + cellWidth) / canvas.width,
      1 - y / canvas.height,
    ]);
  }
  return {
    texture: toTexture(canvas),
    uv: (key) => {
      const rect = rects.get(key);
      if (!rect) throw new Error(`"${key}" is not in the atlas`);
      return rect;
    },
  };
}

/** Draws centred text, shrinking the font until it fits the width. */
function fitText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
): void {
  context.font = `800 ${size}px ${SIGN_FONT}`;
  const { width } = context.measureText(text);
  if (width > maxWidth) context.font = `800 ${Math.floor((size * maxWidth) / width)}px ${SIGN_FONT}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, x, y);
}

/** Blue enamel with a white line inside its edge. */
function drawEnamel(context: CanvasRenderingContext2D, width: number, height: number): void {
  context.fillStyle = '#0d3f8c';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#ffffff';
  context.lineWidth = height * 0.045;
  context.strokeRect(height * 0.07, height * 0.07, width - height * 0.14, height * 0.86);
  context.fillStyle = '#ffffff';
}

/** The street signs of Greece: Greek on top, latin underneath, and room for house numbers on both sides of it. */
export function drawStreetSign(greek: string, latin: string): Draw {
  return (context, width, height) => {
    drawEnamel(context, width, height);
    fitText(context, greek, width / 2, height * 0.4, width * 0.9, height * 0.56);
    fitText(context, latin, width / 2, height * 0.78, width * 0.26, height * 0.22);
  };
}

/** The number of a house, as large as the plate allows. */
export function drawHouseNumber(number: string): Draw {
  return (context, width, height) => {
    drawEnamel(context, width, height);
    fitText(context, number, width / 2, height * 0.55, width * 0.82, height * 0.84);
  };
}

/** Which house numbers follow, with an arrow on the side they are on. Its blue is that of the street sign under it. */
export function drawNumberRange(range: string, isToTheLeft: boolean): Draw {
  return (context, width, height) => {
    context.fillStyle = '#0d3f8c';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#ffffff';
    const [tip, base] = isToTheLeft ? [0, height * 0.55] : [width, width - height * 0.55];
    context.beginPath();
    context.moveTo(tip, height / 2);
    context.lineTo(base, height * 0.16);
    context.lineTo(base, height * 0.84);
    context.fill();
    const room = width - height * 0.7;
    // Digits have nothing below the line, so they may be larger than the plate is high.
    fitText(context, range, isToTheLeft ? width - room / 2 : room / 2, height * 0.56, room, height * 1.25);
  };
}

export function drawPanel(text: string, background: string, foreground = '#ffffff'): Draw {
  return (context, width, height) => {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.fillStyle = foreground;
    fitText(context, text, width / 2, height * 0.54, width * 0.9, height * 0.72);
  };
}
