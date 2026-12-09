import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Tests pin plaintext keyrings so Windows runs do not spawn DPAPI for every
    // fixture; DPAPI tests opt in explicitly with ARA_KEYRING_PROTECTION=dpapi.
    env: { ARA_LOG_LEVEL: 'silent', ARA_KEYRING_PROTECTION: 'plain' },
    include: ['test/**/*.test.ts'],
  },
});
