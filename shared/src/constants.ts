/** Colyseus room name, shared so client and server can never disagree. */
export const ROOM_NAME = 'patras';
/** Where the server says over HTTP how many people play right now, as `PlayersNow`. */
export const PLAYERS_PATH = '/players';
export interface PlayersNow {
  players: number;
}
export const DEFAULT_SERVER_PORT = 2567;

/** Position updates per second, both client → server and server → clients. */
export const SYNC_RATE_HZ = 15;

/** Traffic updates per second, server → clients. */
export const TRAFFIC_RATE_HZ = 10;
/** Bumper to bumper, for spacing on the server and collisions on the client (metres). */
export const CAR_SIZE = { length: 4.1, width: 1.72, height: 1.5 } as const;
/** From the middle of a car to either of its axles (metres). */
export const CAR_AXLE = 1.25;
/** A scooter is a ball to everything it can bump into. */
export const RIDER_RADIUS = 0.7;

/** Chat, shoutouts and horns only reach riders within this many metres. */
export const PROXIMITY_RADIUS = 100;

/** Pickup / drop-off zones become visible inside this distance (metres). */
export const ZONE_VISIBLE_RADIUS = 15;
/** The rider must be this close to the zone centre to press E (metres). */
export const ZONE_INTERACT_RADIUS = 6;

/** Top speed of the scooter in metres per second (about 61 km/h). */
export const MAX_SPEED = 17;

export const CHAT_MAX_LENGTH = 120;
export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 16;
export const MAX_RIDERS_PER_ROOM = 40;
