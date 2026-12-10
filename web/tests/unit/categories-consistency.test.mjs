import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { categories, expenseCategories, incomeCategories } from '../../src/finance/model/categories.ts'

function enumItems(block, pattern, label) {
  const items = block?.match(pattern)?.[1].trim()
  assert.ok(items, 'Enum ausente no OpenAPI: ' + label)
  return items.split(/\r?\n/).map(line => {
    const item = /^\s*-\s+([a-z][a-z0-9-]*)\s*$/.exec(line)
    assert.ok(item, 'Item inválido no enum de ' + label + ': ' + line)
    return item[1]
  })
}

test('categorias e tipos coincidem na web, no OpenAPI e na migration SQL', async () => {
  const [openapi, migration] = await Promise.all([
    readFile(new URL('../../../contracts/openapi.yaml', import.meta.url), 'utf8'),
    readFile(new URL('../../../supabase/migrations/20261007000100_financial_foundation.sql', import.meta.url), 'utf8'),
  ])
  const web = [
    ...Object.keys(expenseCategories).map(id => [id, 'expense']),
    ...Object.keys(incomeCategories).map(id => [id, 'income']),
  ]
  const webIds = web.map(([id]) => id).sort()
  assert.deepEqual(webIds, Object.keys(categories).sort(), 'Catálogo web por tipo')

  const insert = /insert into public\.categories \(id, kind, name\) values\s+([\s\S]+?);/i.exec(migration)
  assert.ok(insert, 'INSERT de categorias ausente na migration')
  const sql = insert[1]
    .trim()
    .split(/\r?\n/)
    .map(line => {
      const row = /^\s*\('([^']+)',\s*'([^']+)',\s*'(?:[^']|'')*'\)\s*,?\s*$/.exec(line)
      assert.ok(row, 'Categoria inválida no INSERT: ' + line)
      return [row[1], row[2]]
    })
  assert.deepEqual(sql.sort(), web.sort(), 'IDs e tipos no SQL')

  const schemas = openapi.split(/^  schemas:\s*$/m)[1]
  const responseCategories = []
  const categoryEnum = /^ {8}categoryId:\r?\n {10}type: string\r?\n {10}enum:\r?\n((?: {12}- [^\r\n]+(?:\r?\n|$))+)/m
  const kindEnum = /^ {8}kind:\r?\n {10}type: string\r?\n {10}enum:\r?\n((?: {12}- [^\r\n]+(?:\r?\n|$))+)/m
  for (const [schemaName, kind] of [
    ['ExpenseInput', 'expense'],
    ['Expense', 'expense'],
    ['Income', 'income'],
  ]) {
    const schema = schemas?.match(
      new RegExp('^ {4}' + schemaName + ':\\r?\\n((?:^ {6}[^\\r\\n]*(?:\\r?\\n|$))+)', 'm'),
    )?.[1]
    const ids = enumItems(schema, categoryEnum, schemaName + '.categoryId')
    if (schemaName === 'ExpenseInput') {
      assert.deepEqual(ids.sort(), Object.keys(expenseCategories).sort(), 'Categorias da criação de despesa')
      continue
    }
    const kinds = enumItems(schema, kindEnum, schemaName + '.kind')
    assert.deepEqual(kinds, [kind], 'Tipo do schema ' + schemaName)
    responseCategories.push(...ids.map(id => [id, kinds[0]]))
  }
  assert.deepEqual(responseCategories.sort(), web, 'IDs e tipos nas respostas do OpenAPI')

  const monthlyEnum =
    /^ {10}name: categoryId\r?\n {10}schema:\r?\n {12}type: string\r?\n {12}enum:\r?\n((?: {14}- [^\r\n]+(?:\r?\n|$))+)/m
  assert.deepEqual(enumItems(openapi, monthlyEnum, 'filtro mensal').sort(), webIds, 'IDs no filtro mensal do OpenAPI')
})
