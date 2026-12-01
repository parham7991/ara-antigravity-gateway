import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    env: { ARA_LOG_LEVEL: 'silent' },
    include: ['test/**/*.test.ts'],
  },
});
