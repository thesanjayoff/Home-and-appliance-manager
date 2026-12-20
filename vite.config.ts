import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@veedu/reminder-engine': path.resolve(__dirname, 'packages/reminder-engine/index.ts'),
      '@veedu/tariff-engine': path.resolve(__dirname, 'packages/tariff-engine/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
  },
});
