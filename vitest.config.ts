import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{shared,server,client,scripts}/src/**/*.test.ts'],
    environment: 'node',
  },
});
