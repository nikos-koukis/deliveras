import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Loaded late, because the modules it brings along ask the browser for preferences right away. */
const askWhoPlays = async (): Promise<number | null> => {
  const { useGame } = await import('../state/game-store.ts');
  await (await import('./game-connection.ts')).askWhoPlays();
  return useGame.getState().playersNow;
};

describe('asking who plays', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('location', { protocol: 'http:', hostname: 'localhost', search: '' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ['wss://game.example.com', 'https://game.example.com/players'],
    ['ws://localhost:2599', 'http://localhost:2599/players'],
    ['https://game.example.com', 'https://game.example.com/players'],
    [undefined, 'http://localhost:2567/players'],
  ])('asks %s over HTTP', async (server, expected) => {
    const asked: string[] = [];
    vi.stubEnv('VITE_SERVER_URL', server);
    vi.stubGlobal('fetch', (address: URL) => {
      asked.push(address.href);
      return Promise.resolve(Response.json({ players: 3 }));
    });
    expect(await askWhoPlays()).toBe(3);
    expect(asked).toEqual([expected]);
  });

  it.each([
    ['nobody answers', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['an older server does not know the question', () => Promise.resolve(new Response('Not Found', { status: 404 }))],
    ['the answer makes no sense', () => Promise.resolve(Response.json({ players: 'many' }))],
  ])('does not say when %s', async (_, answer) => {
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ players: 2 })));
    expect(await askWhoPlays()).toBe(2);
    vi.stubGlobal('fetch', answer);
    expect(await askWhoPlays()).toBeNull();
  });
});
