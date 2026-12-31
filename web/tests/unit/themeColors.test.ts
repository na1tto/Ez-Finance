// @vitest-environment node
// Cores só em styles/theme.css, por função. O ESLint cobra o TS/TSX; este teste cobra o CSS,
// que o ESLint não lê.
import { readdir, readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

const colorLiteral =
  /#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![\w-])|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|light-dark)\(/

function colorLines(css: string) {
  return css
    .split(/\r?\n/)
    .map((line, index) => ({ line: index + 1, text: line.trim() }))
    .filter(({ text }) => colorLiteral.test(text))
}

it('reconhece cores literais e ignora ids e variáveis', () => {
  const css = [
    'a { color: #0a0; }',
    'b { fill: oklch(0.5 0 0); }',
    'c { color: light-dark(var(--a), var(--b)); }',
    '#ledger-title { color: var(--ink); }',
  ].join('\n')
  expect(colorLines(css).map(({ line }) => line)).toEqual([1, 2, 3])
})

it('nenhum CSS de web/src fora de theme.css declara cor literal', async () => {
  const root = new URL('../../src/', import.meta.url)
  const files = (await readdir(root, { recursive: true })).filter(
    path => path.endsWith('.css') && !path.endsWith('theme.css'),
  )
  expect(files.length).toBeGreaterThan(0)
  const hits = await Promise.all(
    files.map(async path =>
      colorLines(await readFile(new URL(path.replaceAll('\\', '/'), root), 'utf8')).map(hit => ({ path, ...hit })),
    ),
  )
  expect(hits.flat()).toEqual([])
})
