// Free of three.js on purpose: the HUD imports it too, and three belongs in the lazy 3D chunk.
export const SIGN_FONT = '"Sofia Sans Extra Condensed", "Arial Narrow", sans-serif';

/** Canvas text silently falls back to another font unless the real one is loaded first. */
export async function loadSignFonts(): Promise<void> {
  await Promise.all([
    document.fonts.load(`800 64px ${SIGN_FONT}`, 'ΑΒΓαβγ'),
    document.fonts.load(`800 64px ${SIGN_FONT}`, 'ABCabc123'),
  ]);
}
