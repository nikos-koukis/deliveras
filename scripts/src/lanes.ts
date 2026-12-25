import { StreetSurface, USUAL_SWING, type Lane, type Point, type Street, type TrafficSignal } from '@deliveras/shared';
import { roundCorners } from './planar.ts';

/** Parked cars take this much of the right-hand side, so one-way traffic keeps left of the middle. */
const PARKING_SHIFT = 1;
/** Between the edge of the crossing street and the stop line: room for the zebra. */
export const STOP_BACK = 5;
/** Signals mapped on an approach belong to the junction this close by (metres). */
const SIGNAL_REACH = 28;
const SHORTEST_LANE = 6;
/** Cars start to steer this far before a corner in the middle of a street (metres). */
const CORNER_REACH = 5;
const POLE_FROM_KERB = 0.55;
/** Where a pole may stand, best first: how far in from the kerb, then how far past the stop line. */
const POLE_INSETS = [0, 0.4, 0.8, 1.2, 1.6];
const POLE_OFFSETS = [0.8, 2.2, -0.6, 3.6, -2];
/** Approaches within about 45° of each other share a green. */
const SAME_AXIS = 0.7;

export interface TrafficNetwork {
  lanes: Lane[];
  signals: TrafficSignal[];
  links: Link[];
  approaches: Approach[];
}

type IsFree = (at: Point) => boolean;

/** What the walls leave for cars. */
export interface CarRoom {
  /** Moves a lane clear of the walls. Undefined where no car should go. */
  fitLane: (line: Point[]) => Point[] | undefined;
  /** How far cars swing out to turn from one lane into another. Undefined where they cannot get round the corner. */
  swingFor: (from: readonly Point[], to: readonly Point[]) => number | undefined;
}
const OPEN_FIELD: CarRoom = { fitLane: (line) => line, swingFor: () => USUAL_SWING };

/** A drivable stretch of street between two junctions. One-way streets run from `from` to `to`. */
export interface Link {
  points: Point[];
  street: Street;
  from: string;
  to: string;
}

/** One way to arrive at a junction. */
export interface Approach {
  link: Link;
  node: string;
  /** Direction of travel at the junction. */
  dir: Point;
  hasStop: boolean;
}

const keyOf = ([x, z]: Point): string => `${x.toFixed(1)}:${z.toFixed(1)}`;

const lengthOf = (points: readonly Point[]): number =>
  points.slice(1).reduce((sum, [x, z], index) => sum + Math.hypot(x - points[index]![0], z - points[index]![1]), 0);

/** Cuts every drivable street into links that run from one junction to the next. */
function toLinks(streets: readonly Street[]): Link[] {
  const pieces = streets
    .filter((street) => street.surface === StreetSurface.Asphalt)
    .flatMap((street) => street.paths.map((path) => ({ street, path })));
  const degree = new Map<string, number>();
  for (const { path } of pieces) {
    for (const [index, point] of path.entries()) {
      const ends = index === 0 || index === path.length - 1 ? 1 : 2;
      degree.set(keyOf(point), (degree.get(keyOf(point)) ?? 0) + ends);
    }
  }
  const isJunction = (point: Point): boolean => degree.get(keyOf(point)) !== 2;

  const links: Link[] = [];
  for (const { street, path } of pieces) {
    let start = 0;
    for (let index = 1; index < path.length; index += 1) {
      if (index < path.length - 1 && !isJunction(path[index]!)) continue;
      const points = path.slice(start, index + 1);
      links.push({ street, points, from: keyOf(points[0]!), to: keyOf(points.at(-1)!) });
      start = index;
    }
  }
  return joinLinks(links, isJunction);
}

/** Map editors split streets at every change of a tag; traffic should not notice. */
function joinLinks(links: readonly Link[], isJunction: (point: Point) => boolean): Link[] {
  const pending = [...links];
  for (let index = 0; index < pending.length; index += 1) {
    for (;;) {
      const link = pending[index]!;
      if (isJunction(link.points.at(-1)!)) break;
      const other = pending.findIndex(
        (candidate, at) => at !== index && candidate.from === link.to && candidate.street.oneWay === link.street.oneWay,
      );
      if (other < 0 || pending[other]!.to === link.from) break;
      const [next] = pending.splice(other, 1);
      if (other < index) index -= 1;
      pending[index] = { ...link, points: [...link.points, ...next!.points.slice(1)], to: next!.to };
    }
  }
  return pending;
}

/** Moves a line sideways, to the right of its direction for positive offsets. */
function shiftRight(points: readonly Point[], offset: number): Point[] {
  return points.map(([x, z], index) => {
    const [ax, az] = points[Math.max(0, index - 1)]!;
    const [bx, bz] = points[Math.min(points.length - 1, index + 1)]!;
    const length = Math.hypot(bx - ax, bz - az) || 1;
    return [x - ((bz - az) / length) * offset, z + ((bx - ax) / length) * offset];
  });
}

/** Cuts `start` and `end` metres off a line. Undefined when nothing useful is left. */
function trim(points: readonly Point[], start: number, end: number): Point[] | undefined {
  const total = lengthOf(points);
  if (total - start - end < SHORTEST_LANE) return undefined;
  const cut = (line: readonly Point[], metres: number): Point[] => {
    let left = metres;
    for (let index = 1; index < line.length; index += 1) {
      const [a, b] = [line[index - 1]!, line[index]!];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (left < length) {
        const share = left / length;
        return [[a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share], ...line.slice(index)];
      }
      left -= length;
    }
    return [];
  };
  return cut(cut(points, start).toReversed(), end).toReversed();
}

const directionAtEnd = (points: readonly Point[]): Point => {
  const [a, b] = [points.at(-2)!, points.at(-1)!];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
};

/**
 * Who has to stop where there are no lights: everyone but the drivers of the main street.
 * That is the widest one, then the one that goes on across the junction, then the longest.
 */
function toApproaches(links: readonly Link[], isLit: (node: string) => boolean): Approach[] {
  const totals = new Map<string, number>();
  const touching = new Map<string, Link[]>();
  for (const link of links) {
    totals.set(link.street.key, (totals.get(link.street.key) ?? 0) + lengthOf(link.points));
    for (const node of new Set([link.from, link.to])) touching.set(node, [...(touching.get(node) ?? []), link]);
  }
  const arrivals = links.flatMap((link) => [
    { link, node: link.to, dir: directionAtEnd(link.points) },
    ...(link.street.oneWay ? [] : [{ link, node: link.from, dir: directionAtEnd(link.points.toReversed()) }]),
  ]);
  const arriving = new Map<string, Set<string>>();
  for (const { link, node } of arrivals) {
    arriving.set(node, (arriving.get(node) ?? new Set()).add(link.street.key));
  }
  const mainStreets = new Map(
    [...touching].map(([node, here]) => {
      const keys = [...new Set(here.map(({ street }) => street.key))];
      const rank = (key: string): readonly number[] => {
        const own = here.filter(({ street }) => street.key === key);
        return [Math.max(...own.map(({ street }) => street.width)), own.length, totals.get(key)!];
      };
      const [main] = keys.toSorted((a, b) => {
        const [first, second] = [rank(a), rank(b)];
        const decisive = first.findIndex((value, index) => value !== second[index]);
        return decisive < 0 ? 0 : second[decisive]! - first[decisive]!;
      });
      return [node, main];
    }),
  );
  return arrivals.map((arrival) => {
    const { node, link } = arrival;
    const isShared = arriving.get(node)!.size > 1;
    return { ...arrival, hasStop: isShared && !isLit(node) && mainStreets.get(node) !== link.street.key };
  });
}

const speedLimit = (width: number): number => (width >= 7.5 ? 11 : width >= 6 ? 9.5 : 7.5);

/**
 * A place for the pole beside the stop line: the right-hand kerb if there is room, then the
 * left-hand one. Many old streets have no pavement at all, so it may have to stand in the gutter.
 */
function placePole(end: Point, [dx, dz]: Point, toMiddle: number, width: number, isFree: IsFree): Point {
  const spots = POLE_INSETS.flatMap((inset) =>
    [1, -1].flatMap((side) =>
      POLE_OFFSETS.map((ahead): Point => {
        const out = toMiddle + side * (width / 2 + POLE_FROM_KERB - inset);
        return [end[0] - dz * out + dx * ahead, end[1] + dx * out + dz * ahead];
      }),
    ),
  );
  return spots.find(isFree) ?? spots[0]!;
}

/**
 * Lanes, turns and traffic lights for the whole city. `lights` are the mapped signal
 * positions; `isFree` tells whether a pole fits somewhere.
 */
export function buildTrafficNetwork(
  streets: readonly Street[],
  lights: readonly Point[],
  isFree: IsFree = () => true,
  room: CarRoom = OPEN_FIELD,
): TrafficNetwork {
  const links = toLinks(streets);
  const nodes = new Map<string, { at: Point; widest: number; streets: Set<string> }>();
  for (const { points, street, from, to } of links) {
    for (const [key, at] of [
      [from, points[0]!],
      [to, points.at(-1)!],
    ] as const) {
      const node = nodes.get(key) ?? { at, widest: 0, streets: new Set<string>() };
      node.widest = Math.max(node.widest, street.width);
      node.streets.add(street.key);
      nodes.set(key, node);
    }
  }

  const drafts = links.flatMap((link) => {
    const { points, street, from, to } = link;
    const cut = (key: string): number => nodes.get(key)!.widest / 2 + STOP_BACK;
    const directions = street.oneWay
      ? [{ line: shiftRight(points, -PARKING_SHIFT), from, to }]
      : [
          { line: shiftRight(points, street.width / 4), from, to },
          { line: shiftRight(points.toReversed(), street.width / 4), from: to, to: from },
        ];
    return directions.flatMap((direction) => {
      const line = trim(direction.line, cut(direction.from), cut(direction.to));
      const fitted = line && room.fitLane(roundCorners(line, CORNER_REACH));
      return fitted ? [{ ...direction, line, fitted, street, link }] : [];
    });
  });

  // Traffic must always be able to go on: drop lanes that lead nowhere until none is left.
  let kept = drafts;
  const turns = new Map(
    drafts.map((lane) => {
      const isWayBack = (other: (typeof drafts)[number]): boolean => other.to === lane.from && other.link === lane.link;
      const others = drafts.filter((other) => other.from === lane.to && !isWayBack(other));
      const swings = others.flatMap((other) => {
        const swing = room.swingFor(lane.fitted, other.fitted);
        return swing === undefined ? [] : [[other, swing] as const];
      });
      return [lane, new Map(swings)];
    }),
  );
  const exitsOf = (lane: (typeof drafts)[number]): typeof drafts => kept.filter((other) => turns.get(lane)!.has(other));
  for (let before = -1; before !== kept.length;) {
    before = kept.length;
    kept = kept.filter((lane) => exitsOf(lane).length > 0);
  }

  const junctionKeys = [...new Set(kept.map((lane) => lane.to))];
  const junctionOf = new Map(junctionKeys.map((key, index) => [key, index]));
  const lit = new Set(
    lights.flatMap((light) => {
      let best: { key: string; distance: number } | undefined;
      for (const key of junctionKeys) {
        const { at, streets: names } = nodes.get(key)!;
        const distance = Math.hypot(at[0] - light[0], at[1] - light[1]);
        if (names.size > 1 && distance < SIGNAL_REACH && (!best || distance < best.distance)) best = { key, distance };
      }
      return best ? [best.key] : [];
    }),
  );
  const approaches = toApproaches(links, (node) => lit.has(node));
  const axisOf = new Map<string, Point>();
  const groupOf = (lane: (typeof drafts)[number]): 0 | 1 => {
    const dir = directionAtEnd(lane.line);
    const axis = axisOf.get(lane.to);
    if (!axis) axisOf.set(lane.to, dir);
    return !axis || Math.abs(axis[0] * dir[0] + axis[1] * dir[1]) > SAME_AXIS ? 0 : 1;
  };

  const indexOf = new Map(kept.map((lane, index) => [lane, index]));
  const signals: TrafficSignal[] = [];
  const lanes = kept.map((lane): Lane => {
    const isLit = lit.has(lane.to);
    const group = isLit ? groupOf(lane) : null;
    const junction = junctionOf.get(lane.to)!;
    if (group !== null) {
      const dir = directionAtEnd(lane.line);
      // From the lane back to the middle of the street.
      const toMiddle = lane.street.oneWay ? PARKING_SHIFT : -lane.street.width / 4;
      signals.push({
        at: placePole(lane.line.at(-1)!, dir, toMiddle, lane.street.width, isFree),
        rotY: Math.atan2(-dir[0], -dir[1]),
        junction,
        group,
      });
    }
    const exits = exitsOf(lane).map((exit) => ({ index: indexOf.get(exit)!, swing: turns.get(lane)!.get(exit)! }));
    const wide = exits.filter(({ swing }) => swing !== USUAL_SWING);
    return {
      points: lane.fitted,
      limit: speedLimit(lane.street.width),
      next: exits.map(({ index }) => index),
      ...(wide.length > 0 && { swing: Object.fromEntries(wide.map(({ index, swing }) => [index, swing])) }),
      junction,
      signal: group,
      ...(approaches.some(({ link, node, hasStop }) => hasStop && link === lane.link && node === lane.to) && {
        hasStop: true,
      }),
    };
  });
  return { lanes, signals, links, approaches };
}
