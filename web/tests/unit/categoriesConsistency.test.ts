// @vitest-environment node
// Migrado de tests/unit/categories-consistency.test.mjs: o catálogo da web, o OpenAPI e a
// migration SQL precisam listar as mesmas categorias, com o mesmo tipo.
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { categories, expenseCategories, incomeCategories } from '../../src/finance/model/categories'

function enumItems(block: string | undefined, pattern: RegExp, label: string) {
  const items = block?.match(pattern)?.[1]?.trim()
  if (!items) throw new Error('Enum ausente no OpenAPI: ' + label)
  return items.split(/\r?\n/).map(line => {
    const item = /^\s*-\s+([a-z][a-z0-9-]*)\s*$/.exec(line)?.[1]
    if (!item) throw new Error('Item inválido no enum de ' + label + ': ' + line)
    return item
  })
}

it('categorias e tipos coincidem na web, no OpenAPI e na migration SQL', async () => {
  const [openapi, migration] = await Promise.all([
    readFile(new URL('../../../contracts/openapi.yaml', import.meta.url), 'utf8'),
    readFile(new URL('../../../supabase/migrations/20261007000100_financial_foundation.sql', import.meta.url), 'utf8'),
  ])
  const web = [
    ...Object.keys(expenseCategories).map(id => [id, 'expense']),
    ...Object.keys(incomeCategories).map(id => [id, 'income']),
  ]
  const webIds = web.map(([id]) => id).sort()
  expect(webIds, 'Catálogo web por tipo').toEqual(Object.keys(categories).sort())

  const insert = /insert into public\.categories \(id, kind, name\) values\s+([\s\S]+?);/i.exec(migration)?.[1]
  if (!insert) throw new Error('INSERT de categorias ausente na migration')
  const sql = insert
    .trim()
    .split(/\r?\n/)
    .map(line => {
      const row = /^\s*\('([^']+)',\s*'([^']+)',\s*'(?:[^']|'')*'\)\s*,?\s*$/.exec(line)
      if (!row) throw new Error('Categoria inválida no INSERT: ' + line)
      return [row[1], row[2]]
    })
  expect(sql.sort(), 'IDs e tipos no SQL').toEqual(web.sort())

  const schemas = openapi.split(/^ {2}schemas:\s*$/m)[1]
  const responseCategories: string[][] = []
  const categoryEnum = /^ {8}categoryId:\r?\n {10}type: string\r?\n {10}enum:\r?\n((?: {12}- [^\r\n]+(?:\r?\n|$))+)/m
  const kindEnum = /^ {8}kind:\r?\n {10}type: string\r?\n {10}enum:\r?\n((?: {12}- [^\r\n]+(?:\r?\n|$))+)/m
  for (const [schemaName, kind] of [
    ['ExpenseInput', 'expense'],
    ['Expense', 'expense'],
    ['Income', 'income'],
  ] as const) {
    const schema = schemas?.match(
      new RegExp('^ {4}' + schemaName + ':\\r?\\n((?:^ {6}[^\\r\\n]*(?:\\r?\\n|$))+)', 'm'),
    )?.[1]
    const ids = enumItems(schema, categoryEnum, schemaName + '.categoryId')
    if (schemaName === 'ExpenseInput') {
      expect(ids.sort(), 'Categorias da criação de despesa').toEqual(Object.keys(expenseCategories).sort())
      continue
    }
    const kinds = enumItems(schema, kindEnum, schemaName + '.kind')
    expect(kinds, 'Tipo do schema ' + schemaName).toEqual([kind])
    responseCategories.push(...ids.map(id => [id, kind]))
  }
  expect(responseCategories.sort(), 'IDs e tipos nas respostas do OpenAPI').toEqual(web)

  const monthlyEnum =
    /^ {10}name: categoryId\r?\n {10}schema:\r?\n {12}type: string\r?\n {12}enum:\r?\n((?: {14}- [^\r\n]+(?:\r?\n|$))+)/m
  expect(enumItems(openapi, monthlyEnum, 'filtro mensal').sort(), 'IDs no filtro mensal do OpenAPI').toEqual(webIds)
})
