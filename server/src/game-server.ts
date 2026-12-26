import { createEndpoint, createRouter, matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { PLAYERS_PATH, ROOM_NAME, type PlayersNow } from '@deliveras/shared';
import { PatrasRoom } from './patras-room.ts';

/** Bytes. Enough for the longest message a page sends, a voice signal. */
const MAX_MESSAGE_SIZE = 16 * 1024;

/** For the start form, which has no connection to a room yet. Colyseus adds the CORS headers. */
const playersNow = createEndpoint(PLAYERS_PATH, { method: 'GET' }, async () => {
  const answer: PlayersNow = { players: matchMaker.stats.local.ccu };
  return Response.json(answer, { headers: { 'Cache-Control': 'no-store' } });
});

export function createGameServer(room: typeof PatrasRoom = PatrasRoom): Server {
  const server = new Server({
    transport: new WebSocketTransport({ maxPayload: MAX_MESSAGE_SIZE }),
    greet: false,
  });
  server.router = createRouter({ playersNow }, { openapi: { disabled: true } });
  server.define(ROOM_NAME, room);
  return server;
}
