import { defineConfig } from 'vitest/config';

// Tests need none of the app's Vite plugins (PWA, the notice API).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
