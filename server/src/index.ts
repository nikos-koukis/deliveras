import { logger } from '@colyseus/core';
import { DEFAULT_SERVER_PORT } from '@deliveras/shared';
import { createGameServer } from './game-server.ts';

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error(`PORT must be a port number, got "${process.env.PORT}"`);
}

await createGameServer().listen(port);
logger.info(`[deliveras] server listening on ws://localhost:${port}`);
