import type { Point } from '@deliveras/shared';

/** Ends of streets this close to each other are the same corner. */
export const nodeKey = ([x, z]: Point): string => `${x.toFixed(1)}:${z.toFixed(1)}`;

/** Joins the pieces of a street end to end and returns the longest run, sea/east end first. */
export function longestRun(paths: readonly Point[][]): Point[] {
  const pending = paths.map((path) => [...path]);
  let best: Point[] = [];
  const lengthOf = (path: readonly Point[]): number =>
    path.slice(1).reduce((sum, [x, z], index) => sum + Math.hypot(x - path[index]![0], z - path[index]![1]), 0);
  while (pending.length > 0) {
    let run = pending.pop()!;
    for (let joined = true; joined;) {
      joined = false;
      for (const [index, piece] of pending.entries()) {
        const [head, tail] = [nodeKey(run[0]!), nodeKey(run.at(-1)!)];
        const [first, last] = [nodeKey(piece[0]!), nodeKey(piece.at(-1)!)];
        if (tail === first) run = [...run, ...piece.slice(1)];
        else if (tail === last) run = [...run, ...piece.toReversed().slice(1)];
        else if (head === last) run = [...piece, ...run.slice(1)];
        else if (head === first) run = [...piece.toReversed(), ...run.slice(1)];
        else continue;
        pending.splice(index, 1);
        joined = true;
        break;
      }
    }
    if (lengthOf(run) > lengthOf(best)) best = run;
  }
  if (best.length === 0) return [];
  const [start, end] = [best[0]!, best.at(-1)!];
  const runsAlongShore = Math.abs(end[0] - start[0]) > Math.abs(end[1] - start[1]);
  const isReversed = runsAlongShore ? start[0] < end[0] : start[1] > end[1];
  return isReversed ? best.toReversed() : best;
}

export function pointAlong(run: readonly Point[], metres: number): { at: Point; dir: Point } | undefined {
  let left = metres;
  for (let index = 1; index < run.length; index += 1) {
    const [ax, az] = run[index - 1]!;
    const [bx, bz] = run[index]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (left <= length && length > 0) {
      const dir: Point = [(bx - ax) / length, (bz - az) / length];
      return { at: [ax + dir[0] * left, az + dir[1] * left], dir };
    }
    left -= length;
  }
  return undefined;
}

/** Where something stands beside a street. */
export interface Place {
  /** From the start of the street, along it. */
  metres: number;
  /** 1 on the side of the odd numbers, -1 on the side of the even ones. */
  side: 1 | -1;
}

/** A whole street as one line, for putting everything beside it in order. */
export class StreetLine {
  private readonly pieces: ReadonlyArray<{ a: Point; dir: Point; length: number; start: number }>;

  constructor(points: readonly Point[]) {
    let start = 0;
    this.pieces = points.slice(1).flatMap((b, index) => {
      const a = points[index]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length === 0) return [];
      const piece = { a, dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length] as const, length, start };
      start += length;
      return [piece];
    });
  }

  /** The direction of the street next to a spot. */
  directionAt(spot: Point): Point | undefined {
    return this.nearest(spot)?.piece.dir;
  }

  /** Before the start and past the end the street is taken to go straight on. */
  locate(spot: Point): Place | undefined {
    const found = this.nearest(spot);
    if (!found) return undefined;
    const { a, dir, start } = found.piece;
    const [dx, dz] = [spot[0] - a[0], spot[1] - a[1]];
    return { metres: start + found.along, side: dz * dir[0] - dx * dir[1] > 0 ? 1 : -1 };
  }

  private nearest(spot: Point): { piece: StreetLine['pieces'][number]; along: number } | undefined {
    const last = this.pieces.length - 1;
    let best: { piece: StreetLine['pieces'][number]; along: number; distance: number } | undefined;
    for (const [index, piece] of this.pieces.entries()) {
      const { a, dir, length } = piece;
      const straight = (spot[0] - a[0]) * dir[0] + (spot[1] - a[1]) * dir[1];
      const along = Math.min(index === last ? Infinity : length, Math.max(index === 0 ? -Infinity : 0, straight));
      const distance = Math.hypot(a[0] + dir[0] * along - spot[0], a[1] + dir[1] * along - spot[1]);
      if (!best || distance < best.distance) best = { piece, along, distance };
    }
    return best;
  }
}
