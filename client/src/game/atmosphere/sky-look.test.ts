import { describe, expect, it } from 'vitest';
import { createSkyLook, setSkyLook } from './sky-look.ts';

const lookAt = (hour: number): ReturnType<typeof createSkyLook> => setSkyLook(createSkyLook(), hour);

describe('setSkyLook', () => {
  it('has a high sun and no lamps at noon', () => {
    const noon = lookAt(13);
    expect(noon.lightDirection.y).toBeGreaterThan(0.8);
    expect(noon.night).toBe(0);
    expect(noon.lightIntensity).toBeGreaterThan(5);
  });

  it('has moonlight, lamps and lit homes in the evening, and most people asleep at 4', () => {
    const evening = lookAt(21.5);
    expect(evening.night).toBe(1);
    expect(evening.lightIntensity).toBeLessThan(1);
    expect(evening.lightDirection.y).toBeGreaterThan(0.3);
    expect(evening.litHomes).toBeGreaterThan(0.5);
    expect(lookAt(4).litHomes).toBeLessThan(0.15);
  });

  it('sets over the sea, to the west', () => {
    const { sunDirection } = lookAt(19.3);
    expect(sunDirection.x).toBeLessThan(-0.5);
    expect(sunDirection.z).toBeLessThan(-0.5);
  });

  it('never flickers: small steps in time are small steps in light', () => {
    let previous = lookAt(0);
    for (let hour = 0.02; hour <= 24; hour += 0.02) {
      const look = lookAt(hour % 24);
      expect(Math.abs(look.lightIntensity - previous.lightIntensity), `at ${hour}`).toBeLessThan(0.35);
      expect(Math.abs(look.exposure - previous.exposure), `at ${hour}`).toBeLessThan(0.05);
      expect(Math.abs(look.night - previous.night), `at ${hour}`).toBeLessThan(0.06);
      previous = look;
    }
  });
});
