// @vitest-environment node
// As regras negativas do sistema visual precisam falhar de verdade: aqui o ESLint do projeto
// roda sobre classes proibidas e permitidas, e o tema é conferido por camada.
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import { expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))

// Uma instância só: cada uma recarrega o projeto TypeScript, o passo lento.
const eslint = new ESLint({ cwd: root })
const lintTimeout = 90_000

const rejected = (classes: string[]) =>
  rejectedCode(
    classes,
    classes.map(name => `'${name}'`),
  )

async function lintRules(code: string, file = 'ui/Icon.tsx') {
  const [result] = await eslint.lintText(code, { filePath: `${root}src/${file}` })
  return result?.messages.map(({ line, ruleId }) => ({ line, ruleId })) ?? []
}

async function rejectedCode(classes: string[], expressions = classes, file = 'ui/Icon.tsx') {
  const code = expressions.map((value, index) => `export const c${String(index)} = ${value}`).join('\n')
  const messages = await lintRules(code, file)
  const lines = messages.filter(({ ruleId }) => ruleId === 'no-restricted-syntax').map(({ line }) => line)
  return classes.filter((_, index) => lines.includes(index + 1))
}

const forbidden = [
  'bg-(--raw-green-600)',
  'text-white',
  'hover:bg-red-500',
  'text-sm',
  'sm:text-xl',
  'text-[13px]',
  'leading-tight',
  'tracking-[.04em]',
  'font-medium',
  'mt-5',
  'sm:p-10',
  'gap-1.5',
  'px-[13px]',
  'rounded-2xl',
  'rounded-t-2xl',
  'rounded-[6px]',
  'bg-linear-to-r',
  'bg-gradient-to-r',
  'truncate',
  'line-clamp-2',
  'uppercase',
  'dark:bg-(--surface-raised)',
  'sm:dark:text-(--text-strong)',
  'light-dark(#fff, #000)',
  'bg-[red]',
  'border-[purple]',
  '[padding:17px]',
  '[color:red]',
  '[font-size:13px]',
  '[border-radius:6px]',
  '[box-shadow:0_2px_4px_black]',
  'shadow-lg',
  'sm:drop-shadow-md',
  'shadow-(--shadow-card)',
  'bg-(--surface-hero)',
  'hover:bg-(--surface-hero)',
  'bg-(--surface-accent)',
  'bg-(--surface-danger-strong)',
  'text-(--text-logo)',
]
const allowed = [
  'bg-(--surface-raised) text-(--text-muted)',
  'type-ui font-semibold',
  'text-center text-balance',
  'mt-6 gap-2 px-(--page-gutter) sm:p-8',
  'mx-auto mt-auto',
  'rounded-lg rounded-t-sm rounded-b-none',
  'rounded-xl sm:rounded-t-xl',
  'text-(--text-hero-muted)',
  'Lançamentos do período',
  'group-aria-[current=page]:bg-(--surface-accent)',
]

it(
  'o lint recusa cada classe proibida e aceita as do sistema',
  async () => {
    expect(await rejected(forbidden)).toEqual(forbidden)
    expect(await rejected(allowed)).toEqual([])
  },
  lintTimeout,
)

it(
  'o lint recusa classe interpolada e resposta de rede sem schema',
  async () => {
    const refused = [
      '(tone: string) => `bg-${tone}`',
      '(size: string) => `flex sm:gap-${size}`',
      'async (r: Response) => (await r.json()) as { id: string }',
      '(text: string) => JSON.parse(text) as { id: string }',
    ]
    const accepted = [
      '(id: string) => `entry-${id}`',
      '(extra: string) => `flex gap-2 ${extra}`',
      'async (r: Response) => (await r.json()) as unknown',
    ]
    expect(await rejectedCode(refused)).toEqual(refused)
    expect(await rejectedCode(accepted)).toEqual([])
  },
  lintTimeout,
)

it(
  'classe com dono só passa no arquivo dela',
  async () => {
    const owners = [
      ['shadow-lg', 'ui/Toast.tsx'],
      ['bg-(--surface-accent)', 'ui/classes.ts'],
      ['shadow-(--shadow-card)', 'ui/classes.ts'],
      ['bg-(--surface-hero)', 'ui/classes.ts'],
      ['text-(--text-logo)', 'ui/Brand.tsx'],
    ] as const
    for (const [name, file] of owners) {
      expect(await rejectedCode([name, 'text-sm'], [`'${name}'`, "'text-sm'"], file)).toEqual(['text-sm'])
    }
    // Ser dono de uma classe não libera as dos outros: ui/classes.ts só tem a sombra de cartão.
    const others = ['shadow-lg', 'text-(--text-logo)', 'location.hash']
    const code = ["'shadow-lg'", "'text-(--text-logo)'", 'location.hash']
    expect(await rejectedCode(others, code, 'ui/classes.ts')).toEqual(others)
  },
  lintTimeout,
)

it(
  'o lint recusa botão e campo sem as classes do sistema',
  async () => {
    const refused = [
      '() => <button type="button">Salvar</button>',
      '() => <button type="button" className="px-4 py-2">Salvar</button>',
      '() => <button type="button" className="min-h-8 px-4">Salvar</button>',
      '() => <input type="text" />',
      '() => <select className="mt-2" />',
    ]
    const accepted = [
      '(primary: string) => <button type="button" className={primary}>Salvar</button>',
      '() => <button type="button" className="min-h-11 px-4">Salvar</button>',
      '() => <button type="button" className="grid size-11 place-items-center">X</button>',
      '(field: string) => <input type="text" className={`${field} mt-0`} />',
      '(props: object) => <select {...props} />',
      '() => <input type="radio" className="peer sr-only" />',
    ]
    expect(await rejectedCode(refused)).toEqual(refused)
    expect(await rejectedCode(accepted)).toEqual([])
  },
  lintTimeout,
)

it(
  'o lint restringe style inline a variável de animação ou medida dinâmica nas peças donas',
  async () => {
    const alwaysRefused = [
      '() => <div style={{ padding: "17px" }} />',
      '(x: string) => <div style={{ color: x }} />',
      '(x: object) => <div style={x} />',
      '(x: object) => <div style={{ ...x }} />',
      '() => <div style={{ width: "50%" }} />',
      '(x: string) => <div style={{ "--surface-raised": x } as React.CSSProperties} />',
    ]
    const dynamicMeasure = ['(n: number) => <div style={{ width: `${n}%` }} />']
    const customVar = ['(n: number) => <div style={{ "--ring-from": `${n} 100` } as React.CSSProperties} />']
    expect(await rejectedCode(alwaysRefused)).toEqual(alwaysRefused)
    expect(await rejectedCode(dynamicMeasure)).toEqual(dynamicMeasure)
    expect(await rejectedCode(customVar)).toEqual([])
    expect(await rejectedCode(dynamicMeasure, undefined, 'finance/summary/GrowingBar.tsx')).toEqual([])
    expect(await rejectedCode(alwaysRefused, undefined, 'finance/summary/GrowingBar.tsx')).toEqual(alwaysRefused)
  },
  lintTimeout,
)

it(
  'o lint recusa token CSS inexistente e qualquer eslint-disable em src/',
  async () => {
    const missingTokens = await lintRules(
      [
        "export const a = 'bg-(--surface-card)'",
        'export const b = `text-(--text-primary) px-(--page-gutter)`',
        "export const c = 'bg-(--surface-raised) text-(--text-muted)'",
      ].join('\n'),
    )
    expect(missingTokens.filter(({ ruleId }) => ruleId === 'ez/known-theme-token').map(({ line }) => line)).toEqual([
      1, 2,
    ])

    const disabled = await lintRules(
      [
        '// eslint-disable-next-line no-restricted-syntax -- motivo',
        "export const a = 'text-sm'",
        '// eslint-disable-next-line no-console -- motivo',
        'export const b = () => console.log(1)',
      ].join('\n'),
    )
    const disableLines = disabled
      .filter(({ ruleId }) => ruleId === '@eslint-community/eslint-comments/no-restricted-disable')
      .map(({ line }) => line)
    expect(disableLines).toEqual([1, 3])
  },
  lintTimeout,
)

// Cada peça pronta barra a versão feita à mão e só abre exceção para os arquivos donos dela.
const handmade = [
  {
    piece: 'rolagem',
    owners: ['ui/motion.ts'],
    refused: [
      '(node: HTMLElement) => node.scrollIntoView()',
      '(node: HTMLElement | null) => node?.scrollIntoView({ block: "center" })',
      '() => window.scrollTo(0, 0)',
      '() => scrollBy(0, 40)',
      '(node: HTMLElement) => node["scrollTo"](0, 0)',
    ],
    accepted: ['(node: HTMLElement) => node.scrollTop', '(goTo: (node: Element) => void) => goTo(document.body)'],
  },
  {
    piece: 'diálogo',
    owners: ['ui/SheetDialog.tsx', 'finance/editor/ConfirmDialog.tsx'],
    refused: ['() => <dialog open />', '() => <dialog aria-label="Menu"><p>Texto</p></dialog>'],
    accepted: ['() => <div role="group" />'],
  },
  {
    piece: 'animação',
    owners: ['ui/motion.ts'],
    refused: [
      "'animate-spin'",
      "'motion-safe:animate-[spin_1s]'",
      "'transition'",
      "'hover:transition-colors'",
      "'duration-200'",
      "'ease-out'",
      "'sm:delay-100'",
      "'[transition:opacity_1s]'",
      '(open: string) => `flex transition-opacity ${open}`',
      '(node: HTMLElement) => node.animate([], 200)',
    ],
    accepted: ["'control-motion go-to-target'", "'Transição de mês'", '(node: HTMLElement) => node.getAnimations()'],
  },
]
it.each(handmade)(
  'o lint recusa $piece à mão, menos nos arquivos donos',
  async ({ owners, refused, accepted }) => {
    expect(await rejectedCode(refused)).toEqual(refused)
    expect(await rejectedCode(accepted)).toEqual([])
    for (const file of owners) {
      const code = file.endsWith('.tsx') ? refused : refused.filter(line => !line.includes('<dialog'))
      expect(await rejectedCode([...code, "'text-sm'"], undefined, file)).toEqual(["'text-sm'"])
    }
  },
  lintTimeout,
)

it(
  'arquivo com mais de uma posse mantém todas',
  async () => {
    const both = ["'shadow-lg'", '() => <dialog open />']
    for (const file of ['ui/SheetDialog.tsx', 'finance/editor/ConfirmDialog.tsx'])
      expect(await rejectedCode(both, undefined, file)).toEqual([])
    expect(await rejectedCode(both, undefined, 'ui/Toast.tsx')).toEqual(['() => <dialog open />'])
  },
  lintTimeout,
)

it('nenhum estilo tem gradiente', async () => {
  const folder = `${root}src/styles/`
  const files = (await readdir(folder)).filter(name => name.endsWith('.css'))
  expect(files).toContain('theme.css')
  for (const name of files) expect(await readFile(folder + name, 'utf8'), name).not.toMatch(/gradient\(/)
})

it('o Tailwind varre todo TS e TSX de web/src', async () => {
  const css = await readFile(`${root}src/styles/index.css`, 'utf8')
  for (const glob of ['../**/*.ts', '../**/*.tsx']) expect(css).toContain(`@source "${glob}";`)
})

// Papel novo entra em um par de tests/e2e/visual-contrast.mjs ou aqui, com o motivo de não precisar.
const withoutContrastPair = [
  '--surface-backdrop', // véu atrás do diálogo, sem conteúdo
  '--border-subtle', // filete decorativo
  '--border-panel', // filete decorativo
  '--border-accent', // mesmo valor cru de text-accent, já testado a 4,5:1
  '--border-selected', // reforço de aria-pressed e do rótulo
  '--border-danger', // o texto do erro carrega a informação
]
it('todo papel de cor tem par de contraste ou isenção explicada', async () => {
  const css = await readFile(`${root}src/styles/theme.css`, 'utf8')
  const pairs = await readFile(`${root}tests/e2e/visual-contrast.mjs`, 'utf8')
  const roles = [...css.matchAll(/^\s*--((?!art-)[\w-]+): (?:var\(--raw-|color-mix|light-dark)/gm)].map(
    ([, name = '']) => name,
  )
  const tested = new Set(pairs.match(/[a-z]+(?:-[a-z]+)*/g))
  expect(roles.length).toBeGreaterThan(0)
  expect(roles.filter(name => !tested.has(name)).map(name => `--${name}`)).toEqual(withoutContrastPair)
})

it('theme.css declara color-scheme e separa valores crus de papéis', async () => {
  const css = (await readFile(`${root}src/styles/theme.css`, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '')
  expect(css).toMatch(/^\s*color-scheme:\s*light(?:\s+dark)?;/m)
  const declarations = [...css.matchAll(/^\s*(--[\w-]+):\s*(.+);$/gm)].map(([, name = '', value = '']) => ({
    name,
    value,
  }))
  const raw = declarations.filter(({ name }) => name.startsWith('--raw-'))
  const roles = declarations.filter(({ name }) => !name.startsWith('--raw-'))
  expect(raw.length).toBeGreaterThan(0)
  // Dois nomes para o mesmo valor cru são paleta inchada: o segundo nome devia ser um papel.
  expect(new Set(raw.map(({ value }) => value)).size).toBe(raw.length)
  expect(roles.filter(({ value }) => /#|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/.test(value))).toEqual([])
  expect(raw.filter(({ name }) => !roles.some(({ value }) => value.includes(`var(${name})`)))).toEqual([])
  const outsideRoles = css.split('\n').filter(line => line.includes('var(--raw-') && !/^\s*--[\w-]+:/.test(line))
  expect(outsideRoles).toEqual([])
})

it('nenhum componente lê um papel que o tema não declara', async () => {
  const css = await readFile(`${root}src/styles/theme.css`, 'utf8')
  const declared = new Set([...css.matchAll(/(--[\w-]+):/g)].map(([, name]) => name))
  const sources = import.meta.glob<string>('../../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
  const used = Object.values(sources).flatMap(source =>
    [...source.matchAll(/\((--[a-z][\w-]*)\)/g)].map(([, name]) => name),
  )
  expect(used.length).toBeGreaterThan(0)
  expect([...new Set(used)].filter(name => !declared.has(name))).toEqual([])
})
