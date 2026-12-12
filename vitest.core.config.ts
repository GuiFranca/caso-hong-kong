import { defineConfig } from 'vitest/config';

// Testes do núcleo (TypeScript puro, sem Angular).
export default defineConfig({
  test: { include: ['test/core/**/*.test.ts'], environment: 'node' },
});
