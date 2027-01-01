import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    fileParallelism: false,
    poolOptions: {
      threads: { singleThread: true },
    },
    env: {
      ENCRYPTION_KEY: '12345678901234567890123456789012',
      DATA_ENCRYPTION_KEY: '12345678901234567890123456789012',
      EMAIL_HASH_PEPPER: 'p'.repeat(32),
      SESSION_SECRET: 's'.repeat(32),
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '1025',
    },
    setupFiles: ['./test-setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      lines: 70,
      functions: 70,
      branches: 60,
      statements: 70,
    },
  },
});
