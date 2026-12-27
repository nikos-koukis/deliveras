import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Tells the page where the code is that it loads later: `<meta name="scene-file">`, read by `App.tsx`.
 * There are none under `npm run dev`, which has no such files.
 */
const nameSceneFiles = (): Plugin => ({
  name: 'name-scene-files',
  transformIndexHtml: {
    order: 'post',
    handler: (_, { bundle }) =>
      Object.values(bundle ?? {})
        .filter((file) => file.type === 'chunk' && !file.isEntry)
        .map(({ fileName }) => ({
          tag: 'meta',
          attrs: { name: 'scene-file', content: `/${fileName}` },
          injectTo: 'head',
        })),
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), nameSceneFiles()],
  build: {
    target: 'es2023',
    // Rapier ships its WebAssembly inside the JS. That chunk is lazy-loaded with the 3D scene.
    chunkSizeWarningLimit: 3_500,
  },
});
