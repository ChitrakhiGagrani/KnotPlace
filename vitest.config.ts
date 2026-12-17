import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/engine/vitestSuites.test.ts'],
  },
});
