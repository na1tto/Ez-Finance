import { defineConfig } from 'vitest/config'

// Testes de comportamento da web (`npm test`, `make ci-web`). As jornadas Playwright ficam em tests/e2e.
export default defineConfig({
  test: {
    environment: 'jsdom',
    // Com um processo por núcleo, os testes de tela ficam até 4x mais lentos e chegam ao prazo de 5 s.
    // Com metade, a suíte leva o mesmo tempo.
    maxWorkers: '50%',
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
