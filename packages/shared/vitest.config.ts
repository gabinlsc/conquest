import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Les règles du jeu sont pures : elles doivent rester quasi entièrement couvertes.
    coverage: {
      enabled: process.env['CI'] === 'true',
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      reporter: ['text-summary'],
      thresholds: { statements: 95, branches: 90, functions: 95, lines: 95 },
    },
  },
});
