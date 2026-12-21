// @vitest-environment node
// As regras "Nunca" de docs/contexto/DESIGN.md precisam falhar de verdade: aqui o ESLint do projeto
// roda sobre classes proibidas e permitidas, e o tema é conferido por camada.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import { expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))

async function rejected(classes: string[]) {
  const code = classes.map((name, index) => `export const c${String(index)} = '${name}'`).join('\n')
  const [result] = await new ESLint({ cwd: root }).lintText(code, { filePath: `${root}src/ui/classes.ts` })
  const lines = result?.messages.filter(({ ruleId }) => ruleId === 'no-restricted-syntax').map(({ line }) => line)
  return classes.filter((_, index) => lines?.includes(index + 1))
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
  'rounded-xl',
  'rounded-t-2xl',
  'rounded-[6px]',
]
const allowed = [
  'bg-(--surface-raised) text-(--text-muted)',
  'type-ui font-semibold',
  'text-center text-balance',
  'mt-6 gap-2 px-(--page-gutter) sm:p-8',
  'mx-auto mt-auto',
  'rounded-lg rounded-t-sm rounded-b-none',
  'Lançamentos do período',
]

it('o lint recusa cada classe proibida e aceita as do sistema', async () => {
  expect(await rejected(forbidden)).toEqual(forbidden)
  expect(await rejected(allowed)).toEqual([])
}, 30_000)

it('theme.css separa valores crus de papéis', async () => {
  const css = (await readFile(`${root}src/styles/theme.css`, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '')
  const declarations = [...css.matchAll(/^\s*(--[\w-]+):\s*(.+);$/gm)].map(([, name = '', value = '']) => ({
    name,
    value,
  }))
  const raw = declarations.filter(({ name }) => name.startsWith('--raw-'))
  const roles = declarations.filter(({ name }) => !name.startsWith('--raw-'))
  expect(raw.length).toBeGreaterThan(0)
  // Dois nomes para o mesmo valor cru são paleta inchada: o segundo nome devia ser um papel.
  expect(new Set(raw.map(({ value }) => value)).size).toBe(raw.length)
  expect(roles.filter(({ value }) => value.includes('#'))).toEqual([])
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
