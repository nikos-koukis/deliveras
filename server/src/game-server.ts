import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAME } from '@deliveras/shared';
import { PatrasRoom } from './patras-room.ts';

export function createGameServer(room: typeof PatrasRoom = PatrasRoom): Server {
  const server = new Server({
    transport: new WebSocketTransport(),
    greet: false,
  });
  server.define(ROOM_NAME, room);
  return server;
}
