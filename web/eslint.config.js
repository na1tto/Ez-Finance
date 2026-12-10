// ESLint 9 (flat config) do front-end. Rodado por `npm run lint` e por `make ci-web` com --max-warnings=0.
import js from '@eslint/js'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Regra 1 do AGENTS.md: peças genéricas e lógica pura não dependem das áreas da UI.
const areaImports = {
  patterns: [
    {
      regex: '(^|/)(auth|diagnostics|finance/(shell|summary|chart|cards|settings|editor))(/|$)',
      message: 'ui/ e finance/model/ não importam componentes de área (AGENTS.md, regra 1).',
    },
    {
      regex: '(^|/)finance/(api|useMonthly|useBalanceCount|FinanceScreen)(\\.tsx?)?$',
      message: 'ui/ e finance/model/ não importam componentes de área (AGENTS.md, regra 1).',
    },
  ],
}

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'coverage/',
      'node_modules/',
      // Sob responsabilidade do agente de infra (portabilidade Linux, F5); volta ao lint na integração.
      'tests/e2e/signup-real-browser.mjs',
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // `const { id: _id, ...rest } = x` é o jeito idiomático de omitir um campo.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      // Temporário (F2 → F3): respostas da API e do Auth ainda sem schema; viram erro com o valibot.
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { react, 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
    languageOptions: { globals: globals.browser },
    settings: { react: { version: 'detect' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      'react-hooks/exhaustive-deps': 'error',
      'react/no-multi-comp': 'error',
      'react/jsx-key': 'error',
      'max-lines': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
      // role="list" é intencional: o reset do Tailwind (list-style: none) faz o Safari/VoiceOver esconder a lista.
      'jsx-a11y/no-redundant-roles': ['error', { ul: ['list'] }],
      eqeqeq: 'error',
      'no-console': 'error',
      // Estilo, não correção: `() => setX(v)` em handlers é idiomático em React.
      '@typescript-eslint/no-confusing-void-expression': 'off',
      // Estilo: números e booleanos em template literal são intencionais nas mensagens e classes.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true, allowBoolean: true }],
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}', 'src/finance/model/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', areaImports] },
  },
  {
    files: ['*.{js,ts}', 'tests/**/*.{js,mjs,ts,tsx}'],
    languageOptions: { globals: globals.node },
  },
  {
    // As jornadas Playwright também executam funções dentro da página (page.evaluate).
    files: ['tests/e2e/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, chrome: 'readonly' } },
  },
  {
    files: ['**/*.{js,mjs}'],
    extends: [tseslint.configs.disableTypeChecked],
  },
)
