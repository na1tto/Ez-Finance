// ESLint 9 (flat config) do front-end. Rodado por `npm run lint` e por `make ci-web` com --max-warnings=0.
import { readFileSync } from 'node:fs'
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs'
import js from '@eslint/js'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Peças genéricas e lógica pura não dependem das áreas da UI.
const areaImports = {
  patterns: [
    {
      regex: '(^|/)(auth|diagnostics|finance/(shell|summary|chart|planning|settings|editor|import))(/|$)',
      message: 'ui/ e finance/model/ não importam componentes de área.',
    },
    {
      regex: '(^|/)finance/(api|useMonthly|useBalanceCount|FinanceScreen)(\\.tsx?)?$',
      message: 'ui/ e finance/model/ não importam componentes de área.',
    },
  ],
}

// Tokens declarados em styles/theme.css: detectar nome inexistente no lint evita esperar pelos testes.
const themeCss = readFileSync(new URL('./src/styles/theme.css', import.meta.url), 'utf8')
const themeTokens = new Set([...themeCss.matchAll(/(--[\w-]+):/g)].map(([, name]) => name))

const ezPlugin = {
  rules: {
    'known-theme-token': {
      meta: { type: 'problem', schema: [] },
      create(context) {
        function check(node, text) {
          for (const [, token] of text.matchAll(/\((--[a-z][\w-]*)\)/g)) {
            if (!themeTokens.has(token)) {
              context.report({
                node,
                message: `Token CSS "${token}" não existe em styles/theme.css. Use um papel já declarado lá.`,
              })
            }
          }
        }
        return {
          Literal(node) {
            if (typeof node.value === 'string') check(node, node.value)
          },
          TemplateElement(node) {
            check(node, node.value.raw)
          },
        }
      },
    },
  },
}

// Cores só em styles/theme.css, por função: nada de hex nem funções de cor no código TS/TSX.
const colorLiteral =
  '/#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![\\w-])|\\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|light-dark)\\(/'
const colorMessage =
  'Cores ficam em styles/theme.css como variáveis por função; par novo de cores entra em `npm --prefix web run test:contrast`.'
const colorRules = [
  { selector: `Literal[value=${colorLiteral}]`, message: colorMessage },
  { selector: `TemplateElement[value.raw=${colorLiteral}]`, message: colorMessage },
]

// Regras negativas do sistema visual: cada uma é uma busca, não um julgamento.
const never = [
  [
    /--raw-|(?<![\w-])(bg|text|border|fill|stroke|outline|ring|decoration|divide|accent|from|via|to)-(white|black|[a-z]+-\d{2,3})(?![\w-])/,
    'Nunca valor cru nem paleta do Tailwind em componente: use um papel de styles/theme.css (surface-, border-, text-).',
  ],
  [
    /(?<![\w-])(text-(xs|sm|base|lg|[2-9]?xl)(?![\w-])|text-\[|leading-|tracking-|font-\(|font-\[|font-(thin|extralight|light|medium|extrabold|black)(?![\w-]))/,
    'Nunca tamanho, entrelinha ou peso avulso: use um degrau type-* de styles/index.css, com peso normal, semibold ou bold.',
  ],
  [
    /(?<![\w-])(p[xytbse]?|m[xytbse]?|gap(-[xy])?|space-[xy])-(?!(0|px|1|2|3|4|6|8)(?![\w.]))[\d[]/,
    'Nunca espaçamento fora da escala: 1, 2, 3, 4, 6 ou 8 (4, 8, 12, 16, 24 e 32 px).',
  ],
  [
    /(?<![\w-])rounded-(?!([trblse]{1,2}-)?(none|xs|sm|lg|xl|full)(?![\w-]))[\w[(]/,
    'Nunca raio fora da escala: xs (campo), sm (ícone), lg (cartão), xl (topo da tela) ou full (botão).',
  ],
  [
    /(?<![\w-])bg-(gradient|linear|radial|conic)(?![\w])|(linear|radial|conic)-gradient\(/,
    'Sem gradiente: use uma superfície cheia (surface-*, em styles/theme.css).',
  ],
  [
    /(?<![\w-])(truncate|text-ellipsis|line-clamp-[\w[(]+)(?![\w-])/,
    'Nunca corte valor ou descrição: deixe quebrar com [overflow-wrap:anywhere].',
  ],
  [/(?<![\w-])uppercase(?![\w-])/, 'Caixa alta só pelo degrau type-caps.'],
  [
    /(?<![\w-])dark:/,
    'Nunca variante dark: em componente: o tema claro/escuro mora nos papéis de styles/theme.css com light-dark().',
  ],
  [
    /(?<![\w-])(bg|border|fill|stroke|outline|ring|decoration|divide|accent|from|via|to)-\[/,
    'Nunca valor arbitrário de cor ou borda: use um papel de styles/theme.css (surface-, border-, text-).',
  ],
  [
    /\[(color|background(-[a-z]+)?|padding(-[a-z]+)?|margin(-[a-z]+)?|gap|row-gap|column-gap|font-(size|family|weight)|line-height|letter-spacing|border-(radius|color)|box-shadow|text-transform):/,
    'Nunca propriedade visual arbitrária em colchetes: use os papéis de styles/theme.css, degraus type-* ou receitas de ui/classes.ts.',
  ],
]
const classRules = ([pattern, message]) => [
  { selector: `Literal[value=${pattern}]`, message },
  { selector: `TemplateElement[value.raw=${pattern}]`, message },
]
const designRules = never.flatMap(classRules)

// Classes com dono: só os arquivos listados podem escrevê-las. Um arquivo pode aparecer em mais de uma entrada.
const owned = [
  {
    files: ['src/ui/Toast.tsx', 'src/finance/editor/ConfirmDialog.tsx', 'src/ui/SheetDialog.tsx'],
    rules: classRules([
      /(?<![\w-])(drop-|inset-)?shadow(?!-\(--shadow-card\))(-[\w[(]|(?![\w-]))/,
      'Sombra só em diálogo, toast e cartão: cartão usa panel, de ui/classes.ts.',
    ]),
  },
  {
    files: ['src/ui/classes.ts'],
    rules: classRules([/(?<![\w-])shadow-\(--shadow-card\)/, 'A sombra de cartão vem de ui/classes.ts: use panel.']),
  },
  {
    files: ['src/ui/classes.ts'],
    rules: classRules([/(?<![\w-])bg-\(--surface-hero\)/, 'O bloco lilás vem de ui/classes.ts: use hero.']),
  },
  {
    files: ['src/ui/classes.ts'],
    rules: classRules([
      /(?<![\w:-])bg-\(--surface-(accent|danger-strong)\)/,
      'Ação cheia vem de ui/classes.ts: use primary ou destructive.',
    ]),
  },
  {
    files: ['src/ui/Brand.tsx'],
    rules: classRules([/(?<![\w-])text-\(--text-logo\)/, 'Esta cor é só do logo (ui/Brand.tsx), nunca texto comum.']),
  },
]

// Peças com dono: rolagem, diálogo, animação e medida inline já têm lugar certo.
const scrollCall = '/^scroll(IntoView|To|By)$/'
const scrollMessage = 'Role com goTo(elemento), de ui/motion.ts: rola só se precisar e destaca o destino.'
const motionMessage =
  'Animação mora em styles/ (motion.css ou theme.css): crie a classe lá e toque-a com playOnce ou goTo, de ui/motion.ts.'
const styleMessage =
  'Estilo inline só para variável CSS de animação (--bar-from, --ring-from) ou medida dinâmica nas peças donas; use classes do sistema.'
const styleRules = [
  {
    selector: "JSXAttribute[name.name='style'] > Literal",
    message: styleMessage,
  },
  {
    selector: "JSXAttribute[name.name='style'] > JSXExpressionContainer > :not(ObjectExpression):not(TSAsExpression)",
    message: styleMessage,
  },
  {
    selector:
      "JSXAttribute[name.name='style'] > JSXExpressionContainer > TSAsExpression[expression.type!='ObjectExpression']",
    message: styleMessage,
  },
  {
    selector: "JSXAttribute[name.name='style'] ObjectExpression > SpreadElement",
    message: styleMessage,
  },
  {
    selector: "JSXAttribute[name.name='style'] Property[value.type='Literal']",
    message: styleMessage,
  },
  {
    selector: "JSXAttribute[name.name='style'] Property[value.type='TemplateLiteral'][value.expressions.length=0]",
    message: styleMessage,
  },
  {
    selector:
      "JSXAttribute[name.name='style'] Property[key.value=/^--(raw|surface|text|border|category|flow|art|shadow)-|^--focus$/]",
    message: 'Nunca sobrescreva papéis do tema em style inline: declare a intenção em styles/theme.css.',
  },
  {
    selector: "JSXAttribute[name.name='style'] Property[key.type='Literal'][key.value!=/^--/]",
    message: styleMessage,
  },
  {
    selector:
      "JSXAttribute[name.name='style'] Property[key.type='Identifier'][key.name!=/^(width|maxHeight|gridTemplateRows|animationDelay|animationDuration)$/]",
    message: styleMessage,
  },
]
const pieces = [
  {
    files: ['src/ui/motion.ts'],
    rules: [
      { selector: `MemberExpression[property.name=${scrollCall}]`, message: scrollMessage },
      { selector: `MemberExpression[property.value=${scrollCall}]`, message: scrollMessage },
      { selector: `CallExpression[callee.name=${scrollCall}]`, message: scrollMessage },
      ...classRules([
        /(?<![\w-])((animate|transition|duration|ease|delay)-[\w[(]|transition(?![\w-])|\[(animation|transition)[\w-]*:)/,
        motionMessage,
      ]),
      { selector: "CallExpression[callee.property.name='animate']", message: motionMessage },
    ],
  },
  {
    files: ['src/ui/SheetDialog.tsx', 'src/finance/editor/ConfirmDialog.tsx'],
    rules: [
      {
        selector: "JSXOpeningElement[name.name='dialog']",
        message: 'Diálogo usa SheetDialog, de ui/SheetDialog.tsx: foco preso, Escape e rascunho já resolvidos.',
      },
    ],
  },
  {
    files: [
      'src/finance/editor/CategoryPicker.tsx',
      'src/finance/import/ImportFooter.tsx',
      'src/finance/summary/CategoryMenu.tsx',
      'src/finance/summary/GrowingBar.tsx',
      'src/ui/Toast.tsx',
    ],
    rules: [
      {
        selector: "JSXAttribute[name.name='style'] Property[key.type='Identifier']",
        message: styleMessage,
      },
    ],
  },
]

// Controle sem as classes do sistema sai com a aparência do navegador ou abaixo do alvo de 44 px.
const controlRules = [
  {
    selector: "JSXOpeningElement[name.name='button']:not(:has(JSXAttribute[name.name='className']))",
    message: 'Botão usa uma classe de ui/classes.ts (primary, secondary, destructive, textAction).',
  },
  {
    selector:
      "JSXOpeningElement[name.name='button']:has(JSXAttribute[name.name='className'] > Literal[value!=/(?<![\\w-])((min-h|size)-(1[1-9]|[2-9]\\d)|min-h-\\[(?:2\\.75|[3-9](?:\\.\\d+)?)rem\\])(?![\\w-])/])",
    message:
      'Botão usa uma receita de ui/classes.ts (primary, secondary, destructive, textAction, roundButton) ou alvo mínimo de 44 px (min-h-11 ou size-11).',
  },
  {
    selector:
      'JSXOpeningElement[name.name=/^(input|select|textarea)$/]:not(:has(JSXSpreadAttribute))' +
      ":not(:has(JSXAttribute[name.name='className'] Identifier[name='field']))" +
      ":not(:has(JSXAttribute[name.name='type'] Literal[value=/^(radio|checkbox|hidden)$/]))",
    message: 'Campo usa a classe field de ui/classes.ts.',
  },
]

// O Tailwind só encontra classes escritas por inteiro: `bg-${cor}` some do CSS sem erro.
const splitClass =
  '/(?<![\\w-])(bg|text|border|fill|stroke|outline|ring|decoration|divide|from|via|to|rounded|type|font|p[xytbse]?|m[xytbse]?|gap|space-[xy]|w|h|size|min-w|max-w|min-h|max-h|grid-cols|col-span|opacity)-[[(]?$/'
const splitClassRules = [
  {
    selector: `TemplateElement[tail=false][value.raw=${splitClass}]`,
    message: 'Escreva a classe inteira: o Tailwind não gera classes montadas por interpolação.',
  },
]

// Resposta de rede vira tipo só depois do schema (valibot); `as` pularia a validação.
const parsedCall =
  "CallExpression:matches([callee.property.name='json'], [callee.object.name='JSON'][callee.property.name='parse'])"
const schemaMessage = 'Valide com um schema valibot (ver finance/apiSchemas.ts) em vez de afirmar o tipo.'
const schemaRules = ['', 'AwaitExpression > '].map(prefix => ({
  selector: `TSAsExpression[typeAnnotation.type!='TSUnknownKeyword'] > ${prefix}${parsedCall}`,
  message: schemaMessage,
}))

// Toda leitura da URL atual passa por routes.ts.
const urlMessage = 'Leia a URL só em routes.ts.'
const urlParts = '/^(href|pathname|search|hash)$/'
const urlRules = [
  { selector: `MemberExpression[object.name='location'][property.name=${urlParts}]`, message: urlMessage },
  { selector: `MemberExpression[object.property.name='location'][property.name=${urlParts}]`, message: urlMessage },
]

const commonRules = [...colorRules, ...designRules, ...styleRules, ...controlRules, ...splitClassRules, ...schemaRules]
const owners = [...owned, ...pieces]
const sourceRules = [...commonRules, ...owners.flatMap(({ rules }) => rules)]
// Um arquivo pode ter mais de uma posse, e no ESLint a última configuração vence: a dele tira todas de uma vez.
const ownedFiles = [...new Set(owners.flatMap(({ files }) => files))]
const rulesFor = file => {
  const allowed = owners.filter(({ files }) => files.includes(file)).flatMap(({ rules }) => rules)
  return sourceRules.filter(rule => !allowed.includes(rule))
}

export default tseslint.config(
  {
    ignores: ['dist/', 'coverage/', 'node_modules/'],
  },
  js.configs.recommended,
  comments.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // Silenciar uma regra exige justificativa na mesma linha (`-- motivo`).
      '@eslint-community/eslint-comments/require-description': 'error',
      // `const { id: _id, ...rest } = x` é o jeito idiomático de omitir um campo.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      // Estilo, não correção: `() => setX(v)` em handlers é idiomático em React.
      '@typescript-eslint/no-confusing-void-expression': 'off',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { ez: ezPlugin, react, 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
    languageOptions: { globals: globals.browser },
    settings: { react: { version: 'detect' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      'ez/known-theme-token': 'error',
      // Silenciar lint no código de produção esconde lacuna do sistema visual ou de arquitetura: exceção vira posse aqui.
      '@eslint-community/eslint-comments/no-restricted-disable': ['error', '*'],
      'react-hooks/exhaustive-deps': 'error',
      'react/no-multi-comp': 'error',
      'react/jsx-key': 'error',
      'max-lines': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
      // role="list" é intencional: o reset do Tailwind (list-style: none) faz o Safari/VoiceOver esconder a lista.
      'jsx-a11y/no-redundant-roles': ['error', { ul: ['list'] }],
      eqeqeq: 'error',
      'no-console': 'error',
      // Estilo: números e booleanos em template literal são intencionais nas mensagens e classes.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true, allowBoolean: true }],
      'no-restricted-syntax': ['error', ...sourceRules, ...urlRules],
    },
  },
  {
    files: ['src/routes.ts'],
    rules: { 'no-restricted-syntax': ['error', ...sourceRules] },
  },
  ...ownedFiles.map(file => ({
    files: [file],
    rules: { 'no-restricted-syntax': ['error', ...rulesFor(file), ...urlRules] },
  })),
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', areaImports] },
  },
  {
    // Lógica pura: sem React e sem peças visuais, além das fronteiras de área.
    files: ['src/finance/model/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: 'finance/model/ é lógica pura, sem React.' },
            { name: 'react-dom', message: 'finance/model/ é lógica pura, sem React.' },
          ],
          patterns: [
            ...areaImports.patterns,
            { regex: '^react(-dom)?/', message: 'finance/model/ é lógica pura, sem React.' },
            { regex: '(^|/)ui(/|$)', message: 'finance/model/ não depende de peças visuais (ui/).' },
          ],
        },
      ],
    },
  },
  {
    // A página de diagnóstico funciona sem a API e sem sessão.
    files: ['src/diagnostics/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)(auth|finance)(/|$)',
              message: 'diagnostics/ não depende da API nem do Auth.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['*.{js,ts}', 'tests/**/*.{js,mjs,ts,tsx}'],
    languageOptions: { globals: globals.node },
    rules: {
      '@eslint-community/eslint-comments/no-restricted-disable': [
        'error',
        'no-restricted-syntax',
        'no-restricted-imports',
        'ez/*',
      ],
    },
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
