import { DEFAULT_SCOOTER_COLOR } from '@deliveras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Settings = typeof import('./settings.ts');

/** The module as a page that has just been opened sees it. */
const openPage = (): Promise<Settings> => {
  vi.resetModules();
  return import('./settings.ts');
};
const stubStorage = (kept: Map<string, string>): void =>
  void vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });

describe('the rider of the last shift', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));
  afterEach(() => vi.unstubAllGlobals());

  it('is filled in the next time', async () => {
    stubStorage(new Map());
    const { rememberRider } = await openPage();
    rememberRider({ nickname: 'Μήτσος', color: 'green' });
    const { useSettings } = await openPage();
    expect(useSettings.getState()).toMatchObject({ nickname: 'Μήτσος', color: 'green' });
  });

  it('is nobody on the first visit', async () => {
    stubStorage(new Map());
    const { useSettings } = await openPage();
    expect(useSettings.getState()).toMatchObject({ nickname: '', color: DEFAULT_SCOOTER_COLOR });
  });

  it('is not taken over when somebody has changed what was stored', async () => {
    stubStorage(
      new Map([
        ['deliveras.nickname', '\u200b'],
        ['deliveras.color', 'constructor'],
      ]),
    );
    const { useSettings } = await openPage();
    expect(useSettings.getState()).toMatchObject({ nickname: '', color: DEFAULT_SCOOTER_COLOR });
  });

  it('lasts until the page closes when nothing can be stored', async () => {
    const blocked = (): never => {
      throw new Error('Storage is blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    const { rememberRider, useSettings } = await openPage();
    rememberRider({ nickname: 'Μήτσος', color: 'green' });
    expect(useSettings.getState()).toMatchObject({ nickname: 'Μήτσος', color: 'green' });
  });
});
