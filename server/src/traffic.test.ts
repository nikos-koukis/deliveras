import { readFileSync } from 'node:fs';
import {
  CAR_AXLE,
  CAR_SIZE,
  decodeTraffic,
  encodeTraffic,
  hourAt,
  Light,
  lightAt,
  RIDER_RADIUS,
  type Lane,
  type Point,
  type WorldData,
} from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { Traffic } from './traffic.ts';

const DT = 0.1;
/** A deterministic stand-in for Math.random. */
const createRandom = (): (() => number) => {
  let seed = 7;
  return () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
};

/** One block: four one-way lanes in a ring, 60 m a side, with lights at junction 0. */
const RING: Lane[] = [
  {
    points: [
      [0, 0],
      [60, 0],
    ],
    limit: 10,
    next: [1],
    junction: 0,
    signal: 0,
  },
  {
    points: [
      [70, 10],
      [70, 70],
    ],
    limit: 10,
    next: [2],
    junction: 1,
    signal: null,
  },
  {
    points: [
      [60, 80],
      [0, 80],
    ],
    limit: 10,
    next: [3],
    junction: 2,
    signal: null,
  },
  {
    points: [
      [-10, 70],
      [-10, 10],
    ],
    limit: 10,
    next: [0],
    junction: 3,
    signal: null,
  },
];

/** One long street towards +x. */
const STRAIGHT: Lane = {
  points: [
    [0, 0],
    [400, 0],
  ],
  limit: 11,
  next: [0],
  junction: 0,
  signal: null,
};

function run(
  traffic: Traffic,
  seconds: number,
  each: (clockMs: number) => void = () => {},
  riders = [] as const,
): void {
  for (let step = 0; step < seconds / DT; step += 1) {
    const clock = step * DT * 1000;
    traffic.step(DT, clock, riders);
    each(clock);
  }
}

describe('traffic lights', () => {
  it('never show green to both sides, and both get a turn', () => {
    const seen = new Set<string>();
    for (let clock = 0; clock < 120_000; clock += 100) {
      const [a, b] = [lightAt(clock, 3, 0), lightAt(clock, 3, 1)];
      expect(a !== Light.Red && b !== Light.Red).toBe(false);
      seen.add(`${a}/${b}`);
    }
    expect(seen).toEqual(new Set(['green/red', 'yellow/red', 'red/red', 'red/green', 'red/yellow']));
  });
});

describe('city clock', () => {
  it('runs through 24 hours and starts over', () => {
    expect(hourAt(0)).toBe(0);
    expect(hourAt(12.5 * 60_000)).toBeCloseTo(12.5);
    expect(hourAt(25 * 60_000)).toBeCloseTo(1);
  });
});

describe('traffic packet', () => {
  it('survives the trip with centimetre precision', () => {
    const car = { x: -612.34, z: 559.02, rotY: -3.1, speed: 8.4, isBraking: true };
    const decoded = decodeTraffic(encodeTraffic({ clock: 1_798_000_123_456, cars: [car, { ...car, x: 1, rotY: 7 }] }));
    expect(decoded.clock).toBe(1_798_000_123_456);
    expect(decoded.cars).toHaveLength(2);
    expect(decoded.cars[0]!.x).toBeCloseTo(car.x, 1);
    expect(decoded.cars[0]).toMatchObject({ rotY: -3.1, speed: 8.4, isBraking: true });
    expect(decoded.cars[1]!.rotY).toBeCloseTo(7 - 2 * Math.PI, 3);
  });
});

describe('Traffic', () => {
  it('keeps moving round the block without cars touching', () => {
    const traffic = new Traffic(RING, 6, createRandom());
    const travelled = traffic.poses().map(() => 0);
    let previous = traffic.poses();
    run(traffic, 240, () => {
      const poses = traffic.poses();
      for (const [index, car] of poses.entries()) {
        travelled[index]! += Math.hypot(car.x - previous[index]!.x, car.z - previous[index]!.z);
        for (const other of poses.slice(index + 1)) {
          expect(Math.hypot(car.x - other.x, car.z - other.z)).toBeGreaterThan(CAR_SIZE.width);
        }
      }
      previous = poses;
    });
    for (const metres of travelled) expect(metres).toBeGreaterThan(300);
  });

  it('waits behind the stop line while the light is red', () => {
    const traffic = new Traffic([RING[0]!, ...RING.slice(1)], 5, createRandom());
    let before = traffic.poses();
    run(traffic, 200, (clock) => {
      const now = traffic.poses();
      for (const [index, car] of now.entries()) {
        const crossed = before[index]!.x < 60 && car.x >= 60 && Math.abs(car.z) < 0.5;
        if (crossed) expect(lightAt(clock, 0, 0), `at ${clock}`).not.toBe(Light.Red);
      }
      before = now;
    });
  });

  it('stops for a rider standing in the lane', () => {
    const traffic = new Traffic(RING, 4, createRandom());
    const rider = { x: 70, z: 40, rotY: 0, speed: 0 };
    let closest = Infinity;
    for (let step = 0; step < 1_200; step += 1) {
      traffic.step(DT, step * DT * 1000, [rider]);
      for (const car of traffic.poses())
        if (step > 100) closest = Math.min(closest, Math.hypot(car.x - rider.x, car.z - rider.z));
    }
    expect(closest).toBeGreaterThan(CAR_SIZE.length / 2);
    expect(traffic.poses().every((car) => car.speed < 0.1)).toBe(true);
  });

  /** Metres each car drives in a minute, once everyone has found their place. */
  const drivenPerMinute = (lanes: readonly Lane[], count: number): number[] => {
    const traffic = new Traffic(lanes, count, createRandom());
    run(traffic, 120);
    const driven = traffic.poses().map(() => 0);
    let before = traffic.poses();
    run(traffic, 60, () => {
      const now = traffic.poses();
      for (const [index, car] of now.entries()) {
        driven[index]! += Math.hypot(car.x - before[index]!.x, car.z - before[index]!.z);
      }
      before = now;
    });
    return driven;
  };

  it('lets the others pass while a car at the junction waits for its light', () => {
    // Two one-way rings that share the junction at the origin, each with its own green.
    const ring = (first: number, signal: 0 | 1, corners: Point[]): Lane[] =>
      corners.map((corner, index) => ({
        points: [corner, corners[(index + 1) % corners.length]!],
        limit: 10,
        next: [first + ((index + 1) % corners.length)],
        junction: index === corners.length - 1 ? 0 : first + index + 1,
        signal: index === corners.length - 1 ? signal : null,
      }));
    const lanes = [
      ...ring(0, 0, [
        [6, 0],
        [60, 0],
        [60, 60],
        [-60, 60],
        [-60, 0],
        [-6, 0],
      ]),
      ...ring(6, 1, [
        [0, 6],
        [0, 50],
        [-50, 50],
        [-50, -60],
        [0, -60],
        [0, -6],
      ]),
    ];
    for (const metres of drivenPerMinute(lanes, 24)) expect(metres).toBeGreaterThan(20);
  });

  it.each([
    ['comes straight at it', Math.PI / 2, 8],
    ['stands still', Math.PI / 2, 0],
    ['crosses in front of it', 0, 8],
  ])('has braked before it meets a rider who %s', (_, rotY, speed) => {
    // At 90 degrees a rider looks towards -x, against the traffic.
    const traffic = new Traffic([STRAIGHT], 1, () => 0.1);
    run(traffic, 8);
    const rider = { x: traffic.poses()[0]!.x + 40, z: 0, rotY, speed };
    let [car] = traffic.poses();
    expect(car!.speed).toBeGreaterThan(6);
    for (let step = 0; step < 200 && rider.x - car!.x > CAR_SIZE.length / 2 + RIDER_RADIUS; step += 1) {
      // The one who crosses is held up there: only the way they face matters.
      if (rotY !== 0) rider.x -= speed * DT;
      traffic.step(DT, 0, [rider]);
      [car] = traffic.poses();
    }
    // Walking pace at most. It used to ram them at 3.7 m/s, taking whoever comes closer for someone who drives off.
    expect(car!.speed).toBeLessThan(1);
  });

  it('turns smoothly, with the rear wheels following the front ones', () => {
    const traffic = new Traffic(RING, 1, createRandom());
    let before = traffic.poses()[0]!;
    let lastTurn = 0;
    let turned = 0;
    run(traffic, 90, () => {
      const [now] = traffic.poses();
      const turn = Math.atan2(Math.sin(now!.rotY - before.rotY), Math.cos(now!.rotY - before.rotY));
      // It used to turn by 7 degrees at once and then not at all for a while.
      expect(Math.abs(turn - lastTurn)).toBeLessThan((1.5 * Math.PI) / 180);
      const rear = ({ x, z, rotY }: typeof before): Point => [
        x + Math.sin(rotY) * CAR_AXLE,
        z + Math.cos(rotY) * CAR_AXLE,
      ];
      const [[ax, az], [bx, bz]] = [rear(before), rear(now!)];
      const middle = before.rotY + turn / 2;
      expect(Math.abs((bx - ax) * Math.cos(middle) - (bz - az) * Math.sin(middle))).toBeLessThan(0.03);
      turned += Math.abs(turn);
      [before, lastTurn] = [now!, turn];
    });
    expect(turned).toBeGreaterThan(Math.PI * 2);
  });

  it('takes a tight corner slower than a wide one', () => {
    /** Round a corner that starts and ends this far from where the two lanes would meet. */
    const slowest = (reach: number): number => {
      const lanes: Lane[] = [
        {
          ...STRAIGHT,
          points: [
            [0, 0],
            [100, 0],
          ],
          next: [1],
        },
        {
          ...STRAIGHT,
          points: [
            [100 + reach, reach],
            [100 + reach, 300],
          ],
          next: [0],
          junction: 1,
        },
      ];
      const traffic = new Traffic(lanes, 1, () => 0);
      let speed = Infinity;
      run(traffic, 30, () => {
        const [car] = traffic.poses();
        if (Math.hypot(car!.x - 100 - reach / 2, car!.z - reach / 2) < reach) speed = Math.min(speed, car!.speed);
      });
      return speed;
    };
    expect(slowest(5)).toBeGreaterThan(2);
    expect(slowest(5)).toBeLessThan(4);
    expect(slowest(14)).toBeGreaterThan(slowest(5) + 1);
  });

  it('does not brush a rider who waits on the inside of a turn', () => {
    // The corner from the first lane into the second is a curve from (60, 0) to (70, 10).
    const rider = { x: 64.6, z: 5.2, rotY: 0, speed: 0 };
    const traffic = new Traffic(RING, 3, createRandom());
    let closest = Infinity;
    for (let step = 0; step < 1_200; step += 1) {
      traffic.step(DT, step * DT * 1000, [rider]);
      for (const { x, z, rotY } of traffic.poses()) {
        const [dx, dz] = [rider.x - x, rider.z - z];
        const ahead = Math.max(0, Math.abs(dx * Math.sin(rotY) + dz * Math.cos(rotY)) - CAR_SIZE.length / 2);
        const aside = Math.max(0, Math.abs(dx * Math.cos(rotY) - dz * Math.sin(rotY)) - CAR_SIZE.width / 2);
        closest = Math.min(closest, Math.hypot(ahead, aside));
      }
    }
    expect(closest).toBeGreaterThan(RIDER_RADIUS - 0.15);
  });

  it('keeps following a rider who goes the same way', () => {
    const traffic = new Traffic([STRAIGHT], 1, () => 0.1);
    run(traffic, 8);
    const rider = { x: traffic.poses()[0]!.x + 12, z: 0, rotY: -Math.PI / 2, speed: 6 };
    for (let step = 0; step < 150; step += 1) {
      rider.x += rider.speed * DT;
      traffic.step(DT, 0, [rider]);
      expect(rider.x - traffic.poses()[0]!.x).toBeGreaterThan(CAR_SIZE.length / 2 + 1);
    }
    expect(traffic.poses()[0]!.speed).toBeCloseTo(6, 0);
  });

  it('halts at a STOP sign and lets the main street go first', () => {
    const lanes = RING.map((lane, index) => ({ ...lane, signal: null, hasStop: index === 0 }));
    const traffic = new Traffic(lanes, 5, createRandom());
    const slowest = new Map<number, number>();
    let crossed = 0;
    run(traffic, 120, () => {
      for (const [index, { x, z, speed }] of traffic.poses().entries()) {
        const isOnStopLane = Math.abs(z) < 0.5 && x > 45 && x <= 60;
        if (isOnStopLane) slowest.set(index, Math.min(slowest.get(index) ?? Infinity, speed));
        else if (slowest.has(index)) {
          expect(slowest.get(index)).toBeLessThan(0.3);
          slowest.delete(index);
          crossed += 1;
        }
      }
    });
    expect(crossed).toBeGreaterThan(5);
  });

  it('gets out of a ring of full streets by turning another way', () => {
    // A short loop that every car wants to stay in, with a long way round as the only other exit.
    const side = 18;
    const loop: Point[] = [
      [0, 0],
      [side, 0],
      [side, side],
      [0, side],
    ];
    const lanes: Lane[] = loop.map((corner, index) => {
      const next = loop[(index + 1) % loop.length]!;
      const [dx, dz] = [Math.sign(next[0] - corner[0]) * 3, Math.sign(next[1] - corner[1]) * 3];
      return {
        points: [
          [corner[0] + dx, corner[1] + dz],
          [next[0] - dx, next[1] - dz],
        ],
        limit: 8,
        next: index === 0 ? [1, 1, 1, 4] : [(index + 1) % loop.length],
        junction: index,
        signal: null,
      };
    });
    lanes.push({
      points: [
        [side + 3, 0],
        [120, 0],
        [120, 120],
        [-20, 120],
        [-20, side],
        [-3, side],
      ],
      limit: 11,
      next: [3],
      junction: 2,
      signal: null,
    });
    const driven = drivenPerMinute(lanes, 14);
    expect(driven.filter((metres) => metres < 5)).toEqual([]);
  });

  it('does not jam the real city', () => {
    const { lanes } = JSON.parse(
      readFileSync(new URL('../../shared/data/patras-world.json', import.meta.url), 'utf8'),
    ) as WorldData;
    const traffic = new Traffic(lanes, 180, createRandom());
    run(traffic, 420);
    const before = traffic.poses();
    run(traffic, 60);
    const moved = traffic
      .poses()
      .filter((car, index) => Math.hypot(car.x - before[index]!.x, car.z - before[index]!.z) > 5);
    expect(moved.length).toBeGreaterThan(170);
  });
});
