// @vitest-environment node
// Migrado de tests/unit/categories-consistency.test.mjs: o catálogo da web, o OpenAPI e a
// migration SQL precisam listar as mesmas categorias, com o mesmo tipo. O OpenAPI é lido
// como YAML de verdade (não por regex de indentação), e os schemas valibot da web são
// conferidos contra os exemplos e as restrições do contrato.
import { readFile } from 'node:fs/promises'
import * as v from 'valibot'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { parse } from 'yaml'
import { ItemSchema, MonthlySchema, ReceiptSchema } from '../../src/finance/apiSchemas'
import { categories, expenseCategories, incomeCategories } from '../../src/finance/model/categories'
import type { Item, Monthly } from '../../src/finance/model/transaction'

const [openapi, migration] = await Promise.all([
  readFile(new URL('../../../contracts/openapi.yaml', import.meta.url), 'utf8').then(text => parse(text) as unknown),
  readFile(new URL('../../../supabase/migrations/20261007000100_financial_foundation.sql', import.meta.url), 'utf8'),
])

// Desce no documento pelo caminho dado; caminho ausente é erro do teste, não `undefined`.
function at(...path: string[]): unknown {
  return path.reduce<unknown>((node, key) => {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, key)) {
      throw new Error('Caminho ausente no OpenAPI: ' + path.join(' > '))
    }
    return (node as Record<string, unknown>)[key]
  }, openapi)
}

const StringList = v.array(v.string())
const enumAt = (...path: string[]) => v.parse(StringList, at(...path, 'enum'))
const schema = (name: string) => ['components', 'schemas', name]
const json = ['content', 'application/json']

const web = [
  ...Object.keys(expenseCategories).map(id => [id, 'expense']),
  ...Object.keys(incomeCategories).map(id => [id, 'income']),
]
const webIds = web.map(([id]) => id).sort()

it('categorias e tipos coincidem na web, no OpenAPI e na migration SQL', () => {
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
  expect(sql.sort(), 'IDs e tipos no SQL').toEqual([...web].sort())

  const expenseInput = enumAt(...schema('ExpenseInput'), 'properties', 'categoryId')
  expect(expenseInput.sort(), 'Categorias da criação de despesa').toEqual(Object.keys(expenseCategories).sort())

  const responseCategories: string[][] = []
  for (const [name, kind] of [
    ['Expense', 'expense'],
    ['Income', 'income'],
  ] as const) {
    expect(enumAt(...schema(name), 'properties', 'kind'), 'Tipo do schema ' + name).toEqual([kind])
    const ids = enumAt(...schema(name), 'properties', 'categoryId')
    responseCategories.push(...ids.map(id => [id, kind]))
  }
  expect(responseCategories.sort(), 'IDs e tipos nas respostas do OpenAPI').toEqual([...web].sort())

  const parameters = v.parse(
    v.array(v.object({ name: v.string(), schema: v.optional(v.object({ enum: v.optional(StringList) })) })),
    at('paths', '/v1/monthly', 'get', 'parameters'),
  )
  const monthly = parameters.find(parameter => parameter.name === 'categoryId')?.schema?.enum
  if (!monthly) throw new Error('Enum ausente no OpenAPI: filtro mensal')
  expect(monthly.sort(), 'IDs no filtro mensal do OpenAPI').toEqual(webIds)
})

describe('schemas valibot espelham o OpenAPI', () => {
  const expense = at('paths', '/v1/expenses', 'post', 'responses', '201', ...json, 'example')
  const income = at('components', 'responses', 'Income', ...json, 'example')
  const month = at('paths', '/v1/monthly', 'get', 'responses', '200', ...json, 'example')
  const receipt = at('components', 'responses', 'Receipt', ...json, 'example')
  const deleted = at(
    'paths',
    '/v1/transactions/{id}',
    'get',
    'responses',
    '200',
    ...json,
    'examples',
    'deleted',
    'value',
  )
  const record = (value: unknown) => v.parse(v.record(v.string(), v.unknown()), value)

  it('o contrato recusa campos extras e exige UUID nos comprovantes', () => {
    for (const path of [schema('Expense'), schema('Income'), schema('Month'), schema('OperationReceipt')]) {
      expect(at(...path, 'additionalProperties'), path.join(' > ')).toBe(false)
    }
    expect(at(...schema('Month'), 'properties', 'totals', 'additionalProperties')).toBe(false)
    expect(at(...schema('OperationReceipt'), 'properties', 'operationId', 'format')).toBe('uuid')
    expect(at(...schema('OperationReceipt'), 'properties', 'id', 'format')).toBe('uuid')
  })

  it.each([
    ['despesa', ItemSchema, expense],
    ['receita', ItemSchema, income],
    ['mês', MonthlySchema, month],
    ['comprovante PUT', ReceiptSchema, receipt],
    ['comprovante DELETE', ReceiptSchema, deleted],
  ])('aceita o exemplo de %s do contrato', (_case, valibotSchema: v.GenericSchema, example) => {
    expect(v.safeParse(valibotSchema, example).issues).toBeUndefined()
  })

  it.each([
    ['despesa', ItemSchema, () => ({ ...record(expense), ownerId: 'u' })],
    ['receita', ItemSchema, () => ({ ...record(income), note: 'x' })],
    ['mês', MonthlySchema, () => ({ ...record(month), page: 1 })],
    ['totais do mês', MonthlySchema, () => ({ ...record(month), totals: { ...record(record(month).totals), x: 0 } })],
    ['comprovante', ReceiptSchema, () => ({ ...record(receipt), status: 'ok' })],
  ])('recusa campo extra em %s', (_case, valibotSchema: v.GenericSchema, payload) => {
    expect(v.safeParse(valibotSchema, payload()).success).toBe(false)
  })

  it.each([
    ['operationId', { ...record(receipt), operationId: 'op-1' }],
    ['id', { ...record(receipt), id: '41992281-26da-4400-89cc' }],
  ])('recusa comprovante com %s que não é UUID', (_field, payload) => {
    expect(v.safeParse(ReceiptSchema, payload).success).toBe(false)
  })

  // Checado pelo tsc (npm run typecheck): o modelo e os schemas têm os mesmos campos e valores.
  it('o tipo validado pelos schemas é o tipo do modelo', () => {
    type ItemOutput = v.InferOutput<typeof ItemSchema>
    type MonthlyOutput = v.InferOutput<typeof MonthlySchema>
    expectTypeOf<ItemOutput>().toExtend<Item>()
    expectTypeOf<MonthlyOutput>().toExtend<Monthly>()
    expectTypeOf<keyof ItemOutput>().toEqualTypeOf<keyof Item>()
    expectTypeOf<ItemOutput['kind']>().toEqualTypeOf<Item['kind']>()
    expectTypeOf<ItemOutput['categoryId']>().toEqualTypeOf<Item['categoryId']>()
    expectTypeOf<keyof MonthlyOutput>().toEqualTypeOf<keyof Monthly>()
    expectTypeOf<keyof MonthlyOutput['totals']>().toEqualTypeOf<keyof Monthly['totals']>()
  })
})
