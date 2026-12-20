import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@veedu/reminder-engine': path.resolve(__dirname, 'packages/reminder-engine/index.ts'),
      '@veedu/tariff-engine': path.resolve(__dirname, 'packages/tariff-engine/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'packages/**/*.test.ts'],
  },
});
