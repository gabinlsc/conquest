import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Les tests d'intégration repartent d'une base vide (DROP SCHEMA) : ils ne doivent pas tourner en parallèle.
    fileParallelism: false,
    // En CI (avec Postgres et Redis, donc les tests d'intégration), la couverture ne doit pas reculer.
    coverage: {
      enabled: process.env['CI'] === 'true',
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/cli/**', 'src/index.ts', 'src/test-helpers.ts'],
      reporter: ['text-summary'],
      thresholds: { statements: 90, branches: 75, functions: 90, lines: 92 },
    },
  },
});
