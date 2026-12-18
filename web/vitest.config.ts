import { defineConfig } from 'vitest/config'

// Testes de comportamento da web (`npm test`, `make ci-web`). As jornadas Playwright ficam em tests/e2e.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/unit/setup.ts'],
    // Desde o Vitest 4, restoreMocks só restaura spies; mockReset zera também os vi.fn() entre os testes.
    restoreMocks: true,
    mockReset: true,
    unstubGlobals: true,
    unstubEnvs: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      reporter: ['text-summary', 'text'],
      reportsDirectory: 'coverage',
      // Piso por área; suba junto com os testes, nunca desça para o gate passar.
      thresholds: {
        'src/finance/**': { lines: 70 },
        'src/auth/**': { lines: 70 },
        'src/ui/**': { lines: 70 },
      },
    },
  },
})
