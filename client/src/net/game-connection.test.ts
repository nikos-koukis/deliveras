import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Loaded late, because the modules it brings along ask the browser for preferences right away. */
const wakeServer = async (): Promise<void> => (await import('./game-connection.ts')).wakeServer();

describe('waking the server', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('location', { protocol: 'http:', hostname: 'localhost', search: '' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ['wss://game.example.com', 'https://game.example.com/__healthcheck'],
    ['ws://localhost:2599', 'http://localhost:2599/__healthcheck'],
    ['https://game.example.com', 'https://game.example.com/__healthcheck'],
    [undefined, 'http://localhost:2567/__healthcheck'],
  ])('knocks on %s over HTTP', async (server, expected) => {
    const asked: string[] = [];
    vi.stubEnv('VITE_SERVER_URL', server);
    vi.stubGlobal('fetch', (address: URL) => {
      asked.push(address.href);
      return Promise.resolve();
    });
    await wakeServer();
    expect(asked).toEqual([expected]);
  });

  // Vitest fails the run when a rejection is left unhandled.
  it('stays quiet when nobody answers', async () => {
    vi.stubEnv('VITE_SERVER_URL', 'ws://localhost:1');
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(wakeServer()).resolves.toBeUndefined();
  });
});
