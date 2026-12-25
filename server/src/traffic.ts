import {
  CAR_AXLE,
  CAR_SIZE,
  crossingBetween,
  Light,
  lightAt,
  locate,
  middleOf,
  pullTo,
  stanceAt,
  toTrack,
  type CarPose,
  type CarStance,
  type Lane,
  type Track,
  type TrackSpot,
} from '@deliveras/shared';

/** How drivers behave. Metres and seconds. */
const DRIVING = {
  acceleration: 1.9,
  comfortableBraking: 2.8,
  hardestBraking: 8,
  /** Seconds they keep to the car in front, and the space left when stopped behind it. */
  headway: 1.1,
  standstillGap: 1.8,
  /** Sideways pull they put up with in a bend, in metres per second squared: the tighter, the slower. */
  cornering: 2.4,
  /** Not even a corner without any curve is taken slower than this. */
  crawl: 1.8,
  lookAhead: 38,
  /** Seconds they wait for a full street to clear before they turn into another one. */
  patience: 5,
  /** Seconds at a STOP sign after which they no longer let everyone else go first. */
  boldness: 6,
} as const;
/** How tight a bend is, is measured over this many metres, about the length of a car. */
const BEND_SPAN = 3;
/** Cars claim a junction this far before the stop line. */
const CLAIM_DISTANCE = 9;
/** A car whose middle is this close to the end of the lane stands at the stop line. */
const AT_THE_LINE = CAR_SIZE.length / 2 + 1.5;
/** Room needed behind the last car across the junction before entering it. */
const EXIT_ROOM = CAR_SIZE.length + 3;
/** A rider closer than this to the line through a car is in the way. */
const RIDER_CLEARANCE = 1.45;

/** A track, and the speed that suits each point where it bends. */
interface Road extends Track {
  bends: ReadonlyArray<{ at: number; speed: number }>;
}

interface Car {
  lane: number;
  /** The lane it will turn into at the end of this one. */
  next: number;
  /** Between two lanes, crossing the junction. */
  isCrossing: boolean;
  /** Distance of the car's middle along its lane or crossing. */
  along: number;
  stance: CarStance;
  speed: number;
  isBraking: boolean;
  /** Seconds it has been standing at the stop line because the street it wants is full. */
  waited: number;
  /** Seconds since it halted at a STOP sign; 0 until then. */
  halted: number;
}

export interface RiderSpot {
  x: number;
  z: number;
  /** 0 looks towards -z, like every vehicle. */
  rotY: number;
  speed: number;
}

function toRoad(track: Track): Road {
  const bends = track.at.slice(1, -1).map((middle) => {
    const [from, to] = [Math.max(0, middle - BEND_SPAN / 2), Math.min(track.length, middle + BEND_SPAN / 2)];
    const [a, b] = [locate(track, from).dir, locate(track, to).dir];
    const angle = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
    const speed = Math.sqrt((DRIVING.cornering * (to - from)) / Math.max(angle, 1e-3));
    return { at: middle, speed: Math.max(DRIVING.crawl, speed) };
  });
  return { ...track, bends };
}

/** Whether a rider is beside, or just in front of, the middle of a car or its rear half. */
function isInTheWay(stance: CarStance, rider: RiderSpot): boolean {
  const [x, z] = middleOf(stance);
  const [dx, dz] = [rider.x - x, rider.z - z];
  const [dirX, dirZ] = stance.dir;
  const ahead = dx * dirX + dz * dirZ;
  const aside = Math.abs(dz * dirX - dx * dirZ);
  return aside < RIDER_CLEARANCE && ahead < RIDER_CLEARANCE && ahead > -CAR_SIZE.length / 2;
}

/**
 * Cars that follow the lanes, keep their distance, stop at red lights and for riders, and
 * take turns at junctions without lights. The server runs it, so everyone meets the same cars.
 */
export class Traffic {
  private readonly lanes: readonly Lane[];
  private readonly roads: readonly Road[];
  private readonly crossings = new Map<string, Road>();
  private readonly cars: Car[] = [];
  private readonly random: () => number;

  constructor(lanes: readonly Lane[], count: number, random: () => number = Math.random) {
    this.lanes = lanes;
    this.roads = lanes.map((lane) => toRoad(toTrack(lane.points)));
    this.random = random;
    this.spawn(count);
  }

  /** Moves everything on by `dt` seconds. */
  step(dt: number, clockMs: number, riders: readonly RiderSpot[]): void {
    for (const car of this.cars) {
      this.losePatience(car, dt);
      this.haltAtStopSign(car, dt);
    }
    const claims = this.claimJunctions(clockMs);
    // Decide for everyone first: nobody may react to a move made in this same step.
    const speeds = this.cars.map((car) => this.chooseSpeed(car, dt, clockMs, riders, claims));
    for (const [index, car] of this.cars.entries()) {
      const speed = speeds[index]!;
      car.isBraking = speed < car.speed - 0.4 * dt || speed < 0.2;
      car.speed = speed;
      car.along += speed * dt;
      this.advance(car);
      car.stance = pullTo(car.stance, this.ahead(car, CAR_AXLE).at);
    }
  }

  poses(): CarPose[] {
    return this.cars.map(({ stance, speed, isBraking }) => {
      const [x, z] = middleOf(stance);
      return { x, z, rotY: Math.atan2(-stance.dir[0], -stance.dir[1]), speed, isBraking };
    });
  }

  private spawn(count: number): void {
    const slots = this.roads.flatMap(({ length }, lane) =>
      Array.from({ length: Math.floor(length / (EXIT_ROOM * 2)) }, (_, slot) => ({
        lane,
        along: (slot + 0.5) * EXIT_ROOM * 2,
      })),
    );
    for (let index = 0; index < count && slots.length > 0; index += 1) {
      const [slot] = slots.splice(Math.floor(this.random() * slots.length), 1);
      this.cars.push({
        ...slot!,
        stance: stanceAt(locate(this.roads[slot!.lane]!, slot!.along)),
        next: this.pickNext(slot!.lane),
        isCrossing: false,
        speed: 0,
        isBraking: false,
        waited: 0,
        halted: 0,
      });
    }
  }

  private pickNext(lane: number): number {
    const { next } = this.lanes[lane]!;
    return next[Math.floor(this.random() * next.length)]!;
  }

  private crossingOf({ lane, next }: Car): Road {
    const key = `${lane}>${next}`;
    let crossing = this.crossings.get(key);
    if (!crossing) {
      crossing = toRoad(crossingBetween(this.roads[lane]!, this.roads[next]!, this.lanes[lane]!.swing?.[next]));
      this.crossings.set(key, crossing);
    }
    return crossing;
  }

  private roadOf(car: Car): Road {
    return car.isCrossing ? this.crossingOf(car) : this.roads[car.lane]!;
  }

  /** What the car drives on once its present road ends. */
  private roadAfter(car: Car): Road {
    return car.isCrossing ? this.roads[car.next]! : this.crossingOf(car);
  }

  /** The spot this many metres in front of the car's middle, on the way it is going. */
  private ahead(car: Car, metres: number): TrackSpot {
    const road = this.roadOf(car);
    const along = car.along + metres;
    return along <= road.length ? locate(road, along) : locate(this.roadAfter(car), along - road.length);
  }

  /** How fast the car may go to be slow enough in every bend that it comes to. */
  private bendLimit(car: Car): number {
    let limit = Infinity;
    const slowDownFor = ({ bends }: Road, start: number): void => {
      for (const { at, speed } of bends) {
        const room = start + at - car.along;
        // Until the rear wheels are through it as well.
        if (room < -CAR_AXLE) continue;
        limit = Math.min(limit, Math.sqrt(speed ** 2 + 2 * DRIVING.comfortableBraking * Math.max(0, room)));
      }
    };
    const road = this.roadOf(car);
    slowDownFor(road, 0);
    slowDownFor(this.roadAfter(car), road.length);
    return limit;
  }

  private advance(car: Car): void {
    const { length } = this.roadOf(car);
    if (car.along < length) return;
    car.along -= length;
    if (car.isCrossing) {
      car.lane = car.next;
      car.next = this.pickNext(car.lane);
    }
    car.isCrossing = !car.isCrossing;
  }

  private leftOf(car: Car): number {
    return this.roadOf(car).length - car.along;
  }

  /**
   * Do not block the box: there has to be a place in the next lane for this car and for
   * everyone who is already on the way there.
   */
  private hasRoomAhead(car: Car, next = car.next): boolean {
    let taken = 0;
    for (const other of this.cars) {
      if (other === car) continue;
      if (other.isCrossing ? other.next !== next : other.lane !== next) continue;
      if (!other.isCrossing && other.along < EXIT_ROOM && other.speed < 1.5) return false;
      taken += 1;
    }
    const places = Math.max(1, Math.floor(this.roads[next]!.length / (CAR_SIZE.length + DRIVING.standstillGap)));
    return taken < places;
  }

  /** Full streets that wait for each other in a ring never clear unless somebody goes another way. */
  private losePatience(car: Car, dt: number): void {
    const isHeldUp = !car.isCrossing && car.speed < 0.2 && this.leftOf(car) < CLAIM_DISTANCE && !this.hasRoomAhead(car);
    car.waited = isHeldUp ? car.waited + dt : 0;
    if (car.waited < DRIVING.patience) return;
    car.waited = 0;
    const open = this.lanes[car.lane]!.next.filter((next) => this.hasRoomAhead(car, next));
    if (open.length > 0) car.next = open[Math.floor(this.random() * open.length)]!;
  }

  private haltAtStopSign(car: Car, dt: number): void {
    const isAtSign = !car.isCrossing && this.lanes[car.lane]!.hasStop && this.leftOf(car) < CLAIM_DISTANCE;
    if (!isAtSign) car.halted = 0;
    else if (car.halted > 0 || (car.speed < 0.3 && this.leftOf(car) < AT_THE_LINE)) car.halted += dt;
  }

  private isHeldByLight(car: Car, clockMs: number): boolean {
    const { junction, signal } = this.lanes[car.lane]!;
    if (signal === null) return false;
    const light = lightAt(clockMs, junction, signal);
    const front = this.leftOf(car) - CAR_SIZE.length / 2;
    const canStop = front > car.speed ** 2 / (2 * DRIVING.comfortableBraking);
    return light === Light.Red || (light === Light.Yellow && canStop);
  }

  /**
   * Junction → the lane whose cars may be on it. Cars already crossing keep it. Only cars that
   * can really go may claim one: whoever waits for a light or a full street lets the others pass.
   */
  private claimJunctions(clockMs: number): Map<number, number> {
    const claims = new Map<number, number>();
    const waiting: Array<{ junction: number; lane: number; left: number; mustYield: boolean }> = [];
    for (const car of this.cars) {
      const { junction } = this.lanes[car.lane]!;
      if (car.isCrossing) claims.set(junction, car.lane);
      const left = this.roads[car.lane]!.length - car.along;
      if (car.isCrossing || left >= CLAIM_DISTANCE) continue;
      const { hasStop } = this.lanes[car.lane]!;
      if (hasStop && car.halted === 0) continue;
      if (this.isHeldByLight(car, clockMs) || !this.hasRoomAhead(car)) continue;
      waiting.push({ junction, lane: car.lane, left, mustYield: Boolean(hasStop) && car.halted < DRIVING.boldness });
    }
    // The main street first, then first come, first served: the car nearest to its stop line goes next.
    for (const { junction, lane } of waiting.toSorted(
      (a, b) => Number(a.mustYield) - Number(b.mustYield) || a.left - b.left,
    )) {
      if (!claims.has(junction)) claims.set(junction, lane);
    }
    return claims;
  }

  private chooseSpeed(
    car: Car,
    dt: number,
    clockMs: number,
    riders: readonly RiderSpot[],
    claims: ReadonlyMap<number, number>,
  ): number {
    const left = this.leftOf(car);
    const limit = Math.min(this.lanes[car.lane]!.limit, this.bendLimit(car));

    let acceleration = DRIVING.acceleration * (1 - (car.speed / limit) ** 4);
    const keepClear = (gap: number, theirSpeed: number, standstill: number): void => {
      acceleration = Math.min(acceleration, this.follow(car.speed, limit, gap, theirSpeed, standstill));
    };

    const leader = this.findLeader(car);
    if (leader) keepClear(leader.gap - CAR_SIZE.length, leader.speed, DRIVING.standstillGap);
    if (!car.isCrossing && !this.mayCross(car, left, clockMs, claims)) {
      keepClear(left - CAR_SIZE.length / 2, 0, 0.4);
    }
    const rider = this.findRider(car, riders);
    if (rider) keepClear(rider.gap - CAR_SIZE.length / 2 - 0.9, rider.speed, DRIVING.standstillGap);

    return Math.max(0, car.speed + Math.max(acceleration, -DRIVING.hardestBraking) * dt);
  }

  /** Intelligent Driver Model: the usual formula for following something at a safe distance. */
  private follow(speed: number, limit: number, gap: number, theirSpeed: number, standstill: number): number {
    const { acceleration, comfortableBraking, headway, hardestBraking } = DRIVING;
    if (gap <= 0.05) return -hardestBraking;
    const closing = (speed * (speed - theirSpeed)) / (2 * Math.sqrt(acceleration * comfortableBraking));
    const wanted = standstill + Math.max(0, speed * headway + closing);
    return acceleration * (1 - (speed / limit) ** 4 - (wanted / gap) ** 2);
  }

  private mayCross(car: Car, left: number, clockMs: number, claims: ReadonlyMap<number, number>): boolean {
    if (left > DRIVING.lookAhead) return true;
    const { junction, hasStop } = this.lanes[car.lane]!;
    if (this.isHeldByLight(car, clockMs) || (hasStop && car.halted === 0)) return false;
    if (left > CLAIM_DISTANCE) return true;
    return claims.get(junction) === car.lane && this.hasRoomAhead(car);
  }

  /** The nearest car ahead on this car's own way, across the junction if need be. */
  private findLeader(car: Car): { gap: number; speed: number } | undefined {
    const own = this.roadOf(car);
    const crossingLength = this.crossingOf(car).length;
    let best: { gap: number; speed: number } | undefined;
    for (const other of this.cars) {
      if (other === car) continue;
      let gap: number;
      if (other.lane === car.lane && other.isCrossing === car.isCrossing) {
        // Cars of the same lane may fan out to different exits; they only part once they turn.
        gap = other.along - car.along;
      } else if (other.lane === car.lane && other.isCrossing) {
        gap = own.length - car.along + other.along;
      } else if (other.lane === car.next && !other.isCrossing) {
        gap = own.length - car.along + (car.isCrossing ? 0 : crossingLength) + other.along;
      } else continue;
      if (gap > 0 && gap < DRIVING.lookAhead && (!best || gap < best.gap)) best = { gap, speed: other.speed };
    }
    return best;
  }

  /** The nearest rider in the way of the car. `speed` is along the road: below 0 they come closer. */
  private findRider(car: Car, riders: readonly RiderSpot[]): { gap: number; speed: number } | undefined {
    const [x, z] = middleOf(car.stance);
    const reach = DRIVING.lookAhead / 2;
    const near = riders.filter((rider) => Math.hypot(rider.x - x, rider.z - z) < reach);
    if (near.length === 0) return undefined;
    // Goes through the coming metres with the whole car: in a bend its rear cuts the corner.
    let { stance } = car;
    for (let ahead = 1; ahead < reach; ahead += 1) {
      stance = pullTo(stance, this.ahead(car, CAR_AXLE + ahead).at);
      const { dir } = stance;
      const speeds = near
        .filter((rider) => isInTheWay(stance, rider))
        .map((rider) => rider.speed * (-Math.sin(rider.rotY) * dir[0] - Math.cos(rider.rotY) * dir[1]));
      if (speeds.length > 0) return { gap: ahead, speed: Math.min(...speeds) };
    }
    return undefined;
  }
}
