import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: 'es2023',
    // Rapier ships its WebAssembly inside the JS. That chunk is lazy-loaded with the 3D scene.
    chunkSizeWarningLimit: 3_500,
  },
});
