/** One moving car as clients see it. Its index in the list is its identity. */
export interface CarPose {
  x: number;
  z: number;
  /** Same convention as riders: 0 faces -z, positive turns left. */
  rotY: number;
  /** Metres per second. */
  speed: number;
  isBraking: boolean;
}

export interface TrafficFrame {
  /** Server time in milliseconds: drives the traffic lights and the time of day. */
  clock: number;
  cars: CarPose[];
}

const HEADER_BYTES = 8;
const CAR_BYTES = 8;
/** Steps per metre: 2 cm precision reaches 650 m from the centre in 16 bits. */
const POSITION_SCALE = 50;
const ANGLE_SCALE = 10_000;
const SPEED_SCALE = 10;

/** Packs all traffic into 8 bytes per car; as JSON it would be ten times that, ten times a second. */
export function encodeTraffic({ clock, cars }: TrafficFrame): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES + cars.length * CAR_BYTES);
  const view = new DataView(bytes.buffer);
  view.setFloat64(0, clock);
  for (const [index, { x, z, rotY, speed, isBraking }] of cars.entries()) {
    const at = HEADER_BYTES + index * CAR_BYTES;
    view.setInt16(at, Math.round(x * POSITION_SCALE));
    view.setInt16(at + 2, Math.round(z * POSITION_SCALE));
    view.setInt16(at + 4, Math.round(Math.atan2(Math.sin(rotY), Math.cos(rotY)) * ANGLE_SCALE));
    view.setUint8(at + 6, Math.min(255, Math.round(speed * SPEED_SCALE)));
    view.setUint8(at + 7, isBraking ? 1 : 0);
  }
  return bytes;
}

export function decodeTraffic(bytes: Uint8Array): TrafficFrame {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = Math.floor((bytes.byteLength - HEADER_BYTES) / CAR_BYTES);
  const cars = Array.from({ length: Math.max(0, count) }, (_, index) => {
    const at = HEADER_BYTES + index * CAR_BYTES;
    return {
      x: view.getInt16(at) / POSITION_SCALE,
      z: view.getInt16(at + 2) / POSITION_SCALE,
      rotY: view.getInt16(at + 4) / ANGLE_SCALE,
      speed: view.getUint8(at + 6) / SPEED_SCALE,
      isBraking: view.getUint8(at + 7) === 1,
    };
  });
  return { clock: view.getFloat64(0), cars };
}
