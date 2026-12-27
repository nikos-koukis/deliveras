// Free of three.js on purpose: the HUD imports it too, and three belongs in the lazy 3D chunk.
import greekUrl from '@fontsource/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-greek-800-normal.woff2?url';
import latinUrl from '@fontsource/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-800-normal.woff2?url';
import { download } from '../../net/download.ts';

const FAMILY = 'Sofia Sans Extra Condensed';
export const SIGN_FONT = `"${FAMILY}", "Arial Narrow", sans-serif`;

/**
 * Canvas text silently falls back to another font unless the real one is loaded first. The style sheet asks for
 * the same files, but a browser that gets stuck on one of those never asks again.
 */
export async function loadSignFonts(): Promise<void> {
  await Promise.all(
    [greekUrl, latinUrl].map(async (url) => {
      const file = await download(url);
      document.fonts.add(await new FontFace(FAMILY, await file.arrayBuffer(), { weight: '800' }).load());
    }),
  );
}
