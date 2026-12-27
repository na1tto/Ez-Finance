import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import * as statementImport from '../../../../src/finance/model/statementImport'
import { useStatementImport } from '../../../../src/finance/import/useStatementImport'
import { importNamespace, uuidV5 } from '../../../../src/finance/model/uuid'
import { expense, monthly } from '../../support/fixtures'
import type { Wait } from '../../../../src/finance/import/importRun'
import { json, limited, lost, serveFetch, type Call } from '../../support/http'
import { ofxFile, uploadOf } from '../../support/ofx'

vi.mock('../../../../src/finance/model/statementImport', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../../src/finance/model/statementImport')>()
  return { ...actual, buildImportRows: vi.fn(actual.buildImportRows) }
})

type Transactions = Parameters<typeof ofxFile>[0]['transactions']

const fileOf = (transactions: Transactions) => uploadOf(ofxFile({ format: 'sgml', transactions }))
const idOf = (fitId: string) => uuidV5(importNamespace, `ofx:user-1:0033:01002345-6:${fitId}`)
const three: Transactions = [
  { fitId: 'A', memo: 'Padaria', amount: '-10.00', postedOn: '2026-12-01' },
  { fitId: 'B', memo: 'Mercado', amount: '-20.00', postedOn: '2026-12-02' },
  { fitId: 'C', memo: 'Farmácia', amount: '-30.00', postedOn: '2026-12-03' },
]

const isPost = (call: Call) => call.method === 'POST'
const saved = (call: Call) =>
  json(201, call.path.endsWith('/expenses') ? { ...(call.body as object), kind: 'expense' } : call.body)
const readMonth = (call: Call) =>
  json(200, monthly([], new URLSearchParams(call.path.split('?')[1]).get('month') ?? ''))

function setup(
  handler: (call: Call) => Response | Error = call => (isPost(call) ? saved(call) : readMonth(call)),
  wait = vi.fn<Wait>(() => Promise.resolve()),
) {
  const server = serveFetch(handler)
  const expire = vi.fn()
  const onImported = vi.fn()
  const onFinished = vi.fn()
  const lifetime = new AbortController()
  const hook = renderHook(() =>
    useStatementImport({
      token: 'token-a',
      lifetime: lifetime.signal,
      expire,
      userId: 'user-1',
      onImported,
      onFinished,
      wait,
    }),
  )
  const state = () => hook.result.current
  const load = async (transactions: Transactions = three) => {
    await act(() => state().chooseFile(fileOf(transactions)))
  }
  const confirm = () => act(() => state().confirm())
  return {
    ...server,
    expire,
    wait,
    onImported,
    onFinished,
    state,
    load,
    confirm,
    posts: () => server.calls.filter(isPost),
  }
}

describe('useStatementImport', () => {
  it('marca já importados e bloqueados na prévia', async () => {
    const existingId = await idOf('A')
    const { state, load } = setup(call =>
      json(200, monthly(call.path.includes('2026-12') ? [{ ...expense, id: existingId }] : [], '2026-12')),
    )
    await load([...three.slice(0, 2), { fitId: 'F', memo: 'Futuro', amount: '-1.00', postedOn: '2099-01-01' }])
    expect(state().phase).toBe('preview')
    expect(state().account).toEqual({ bankId: '0033', accountId: '01002345-6' })
    const byMemo = Object.fromEntries(state().rows.map(row => [row.description, row]))
    expect(byMemo.Padaria).toMatchObject({ existing: true, selected: false })
    expect(byMemo.Mercado).toMatchObject({ existing: false, selected: true, categoryId: 'expense-other' })
    expect(byMemo.Futuro).toMatchObject({ blocked: 'future', selected: false })
    expect(state().selectedCount).toBe(1)
  })

  it('marca FITID repetido no arquivo como repetida, sem enviar nem contar como já importada', async () => {
    const { state, load, confirm, posts } = setup()
    await load([
      { fitId: 'A', memo: 'Primeira', amount: '-10.00', postedOn: '2026-12-01' },
      { fitId: 'A', memo: 'Repetida', amount: '-10.00', postedOn: '2026-12-02' },
    ])
    expect(state().rows.map(row => [row.description, row.existing, row.repeated, row.selected])).toEqual([
      ['Primeira', false, false, true],
      ['Repetida', false, true, false],
    ])
    const shared = state().rows[0]?.id ?? ''
    act(() => state().toggle(shared))
    act(() => state().toggle(shared))
    act(() => state().setCategory(shared, 'expense-food'))
    expect(state().rows.map(row => [row.selected, row.categoryId])).toEqual([
      [true, 'expense-food'],
      [false, 'expense-other'],
    ])
    expect(state().selectedCount).toBe(1)
    await confirm()
    expect(posts()).toHaveLength(1)
  })

  it('rejeita arquivo grande, não OFX, vazio e longo demais', async () => {
    const { state, calls } = setup()
    const reject = async (file: File, message: string) => {
      await act(() => state().chooseFile(file))
      expect(state()).toMatchObject({ phase: 'idle', error: message })
    }
    await reject(uploadOf(new Uint8Array(2_097_153), 'grande.ofx'), 'O arquivo passa de 2 MB.')
    await reject(uploadOf('isto é um texto qualquer', 'nota.txt'), 'Este arquivo não parece um extrato OFX.')
    await reject(fileOf([]), 'Nenhuma transação encontrada no arquivo.')
    await reject(
      fileOf([
        { fitId: 'A', postedOn: '2025-01-10' },
        { fitId: 'B', postedOn: '2026-12-01' },
      ]),
      'Escolha um extrato de até 12 meses.',
    )
    expect(calls).toHaveLength(0)
  })

  it('grava as selecionadas com a categoria escolhida', async () => {
    const { state, load, confirm, posts, onImported } = setup()
    await load()
    const [first = '', second, third = ''] = state().rows.map(row => row.id)
    act(() => state().setCategory(first, 'expense-food'))
    act(() => state().toggle(third))
    expect(state().selectedCount).toBe(2)
    await confirm()
    expect(posts().map(call => call.body)).toEqual([
      expect.objectContaining({ id: first, categoryId: 'expense-food', description: 'Padaria', amountCents: 1000 }),
      expect.objectContaining({ id: second, categoryId: 'expense-other', description: 'Mercado' }),
    ])
    expect(onImported).toHaveBeenCalledExactlyOnceWith(2)
    expect(state()).toMatchObject({ phase: 'idle', mode: 'manual', rows: [] })
  })

  it('não grava sem linhas selecionadas', async () => {
    const { state, load, confirm, calls } = setup()
    await load()
    for (const row of state().rows) act(() => state().toggle(row.id))
    expect(state().selectedCount).toBe(0)
    const before = calls.length
    await confirm()
    expect(calls).toHaveLength(before)
    expect(state().phase).toBe('preview')
  })

  it('para e expira a sessão no 401', async () => {
    let posts = 0
    const {
      state,
      load,
      confirm,
      expire,
      onImported,
      posts: sent,
    } = setup(call => {
      if (!isPost(call)) return readMonth(call)
      return ++posts === 2 ? json(401, {}) : saved(call)
    })
    await load()
    await confirm()
    expect(sent()).toHaveLength(2)
    expect(expire).toHaveBeenCalledExactlyOnceWith('token-a')
    expect(onImported).not.toHaveBeenCalled()
    expect(state().phase).toBe('preview')
  })

  it('para no 503 e retoma só o que falta com os mesmos ids', async () => {
    let posts = 0
    const {
      state,
      load,
      confirm,
      onImported,
      posts: sent,
    } = setup(call => {
      if (!isPost(call)) return readMonth(call)
      return ++posts === 2 ? json(503, {}) : saved(call)
    })
    await load()
    await confirm()
    expect(state()).toMatchObject({
      phase: 'preview',
      error: '1 entrou, 2 não. Tente de novo: não duplica.',
    })
    expect(state().selectedCount).toBe(2)
    expect(state().progress).toEqual({ done: 1, total: 3 })
    await confirm()
    const ids = sent().map(call => (call.body as { id: string }).id)
    expect(ids).toHaveLength(4)
    expect(ids[1]).toBe(ids[2])
    expect(new Set(ids).size).toBe(3)
    expect(onImported).toHaveBeenCalledExactlyOnceWith(3)
  })

  it('para na falha de rede sem marcar a linha como falha', async () => {
    const { state, load, confirm } = setup(call => (isPost(call) ? lost() : readMonth(call)))
    await load()
    await confirm()
    expect(state().phase).toBe('preview')
    expect(state().error).toMatch(/^Nenhum entrou\. Tente de novo/)
    expect(state().rows.every(row => row.outcome === undefined)).toBe(true)
  })

  it('409 e 400 marcam a linha e seguem', async () => {
    let posts = 0
    const {
      state,
      load,
      confirm,
      onImported,
      posts: sent,
    } = setup(call => {
      if (!isPost(call)) return readMonth(call)
      const n = ++posts
      return n === 1 ? json(409, {}) : n === 2 ? json(400, {}) : saved(call)
    })
    await load()
    await confirm()
    expect(sent()).toHaveLength(3)
    expect(state().phase).toBe('review')
    expect(state().rows.map(row => row.outcome)).toEqual(['failed', 'failed', 'created'])
    expect(onImported).not.toHaveBeenCalled()
  })

  it('finish informa os criados e volta ao estado inicial', async () => {
    let posts = 0
    const { state, load, confirm, onImported, onFinished } = setup(call => {
      if (!isPost(call)) return readMonth(call)
      return ++posts === 1 ? json(409, {}) : saved(call)
    })
    await load()
    await confirm()
    expect(state().phase).toBe('review')
    act(() => state().finish())
    expect(onImported).toHaveBeenCalledExactlyOnceWith(2)
    expect(onFinished).toHaveBeenCalledOnce()
    expect(state()).toMatchObject({ phase: 'idle', mode: 'manual', rows: [], guarded: false })
  })

  it('discard anuncia os já criados uma vez e zera o estado', async () => {
    let posts = 0
    const { state, load, confirm, onImported, onFinished } = setup(call => {
      if (!isPost(call)) return readMonth(call)
      return ++posts === 2 ? json(503, {}) : saved(call)
    })
    await load()
    await confirm()
    expect(state().created).toBe(1)
    act(() => state().discard())
    expect(onImported).toHaveBeenCalledExactlyOnceWith(1)
    expect(onFinished).not.toHaveBeenCalled()
    expect(state()).toMatchObject({ phase: 'idle', mode: 'manual', rows: [], guarded: false, created: 0 })
    act(() => state().discard())
    expect(onImported).toHaveBeenCalledOnce()
  })

  it('discard sem nada criado não anuncia', async () => {
    const { state, load, onImported } = setup()
    await load()
    act(() => state().discard())
    expect(onImported).not.toHaveBeenCalled()
    expect(state().guarded).toBe(false)
  })

  it('escolher outro arquivo depois de uma parada anuncia os já criados', async () => {
    let posts = 0
    const { state, load, confirm, onImported } = setup(call => {
      if (!isPost(call)) return readMonth(call)
      return ++posts === 2 ? json(503, {}) : saved(call)
    })
    await load()
    await confirm()
    await load()
    expect(onImported).toHaveBeenCalledExactlyOnceWith(1)
    act(() => state().discard())
    expect(onImported).toHaveBeenCalledOnce()
  })

  it('falha ao conferir meses', async () => {
    const { state, load, expire } = setup(() => json(503, {}))
    await load()
    expect(state()).toMatchObject({
      phase: 'idle',
      error: 'Não foi possível conferir o que já foi importado. Tente escolher o arquivo de novo.',
    })
    expect(expire).not.toHaveBeenCalled()
  })

  it('401 ao conferir meses expira a sessão', async () => {
    const { load, expire } = setup(() => json(401, {}))
    await load()
    expect(expire).toHaveBeenCalledExactlyOnceWith('token-a')
  })

  it('só protege a prévia enquanto houver linha ajustada', async () => {
    const { state, load } = setup()
    expect(state()).toMatchObject({ guarded: false, saving: false, mode: 'manual' })
    act(() => state().setMode('import'))
    expect(state().mode).toBe('import')
    await load()
    expect(state()).toMatchObject({ guarded: false, saving: false, progress: { done: 0, total: 3 } })
    const [first] = state().rows
    if (!first) throw new Error('a prévia veio vazia')
    const { id, categoryId } = first
    act(() => state().toggle(id))
    expect(state().guarded).toBe(true)
    act(() => state().toggle(id))
    expect(state().guarded).toBe(false)
    act(() => state().setCategory(id, 'expense-health'))
    expect(state().guarded).toBe(true)
    act(() => state().setCategory(id, categoryId))
    expect(state().guarded).toBe(false)
    act(() => state().toggle(id))
    act(() => state().reset())
    expect(state()).toMatchObject({ phase: 'idle', mode: 'manual', rows: [], guarded: false })
  })

  it('ignora a leitura superada por reset enquanto as linhas são montadas', async () => {
    const { state, calls } = setup()
    const actual = await vi.importActual<typeof statementImport>('../../../../src/finance/model/statementImport')
    let release: () => void = () => undefined
    const gate = new Promise<void>(resolve => (release = resolve))
    vi.mocked(statementImport.buildImportRows).mockImplementationOnce(async (...args) => {
      await gate
      return actual.buildImportRows(...args)
    })
    let reading: Promise<void> = Promise.resolve()
    act(() => {
      reading = state().chooseFile(fileOf(three))
    })
    await waitFor(() => expect(statementImport.buildImportRows).toHaveBeenCalled())
    act(() => state().reset())
    release()
    await act(() => reading)
    expect(state()).toMatchObject({ phase: 'idle', guarded: false, rows: [], error: null })
    expect(calls).toHaveLength(0)
  })

  describe('429 da API', () => {
    const waited = (wait: ReturnType<typeof vi.fn<Wait>>) => wait.mock.calls.map(([milliseconds]) => milliseconds)

    it('na gravação, espera o Retry-After e reenvia a mesma linha com o mesmo id', async () => {
      let posts = 0
      const {
        state,
        load,
        confirm,
        wait,
        onImported,
        onFinished,
        posts: sent,
      } = setup(call => {
        if (!isPost(call)) return readMonth(call)
        return ++posts === 2 ? limited('3') : saved(call)
      })
      await load()
      await confirm()
      const ids = sent().map(call => (call.body as { id: string }).id)
      expect(ids).toHaveLength(4)
      expect(ids[1]).toBe(ids[2])
      expect(new Set(ids).size).toBe(3)
      expect(waited(wait)).toEqual([3000])
      expect(onImported).toHaveBeenCalledExactlyOnceWith(3)
      expect(onFinished).toHaveBeenCalledOnce()
      expect(state().error).toBeNull()
    })

    it('na prévia, espera e relê o mesmo mês', async () => {
      let reads = 0
      const { state, load, wait, calls } = setup(call => (++reads === 1 ? limited('120') : readMonth(call)))
      await load()
      expect(state()).toMatchObject({ phase: 'preview', error: null })
      expect(calls.map(call => call.path)).toEqual(['/v1/monthly?month=2026-12', '/v1/monthly?month=2026-12'])
      expect(waited(wait)).toEqual([30_000])
    })

    it('sem Retry-After espera 1 s', async () => {
      let posts = 0
      const { load, confirm, wait } = setup(call => {
        if (!isPost(call)) return readMonth(call)
        return ++posts === 1 ? limited() : saved(call)
      })
      await load()
      await confirm()
      expect(waited(wait)).toEqual([1000])
    })

    it('esgotadas as esperas na gravação, para e permite tentar de novo', async () => {
      const { state, load, confirm, wait, posts: sent } = setup(call => (isPost(call) ? limited('1') : readMonth(call)))
      await load()
      await confirm()
      expect(sent()).toHaveLength(6)
      expect(wait).toHaveBeenCalledTimes(5)
      expect(state()).toMatchObject({ phase: 'preview', selectedCount: 3 })
      expect(state().error).toMatch(/^Nenhum entrou\. Tente de novo/)
    })

    it('esgotadas as esperas na prévia, mostra a falha de leitura', async () => {
      const { state, load, calls, expire } = setup(() => limited('2'))
      await load()
      expect(calls).toHaveLength(6)
      expect(state()).toMatchObject({
        phase: 'idle',
        error: 'Não foi possível conferir o que já foi importado. Tente escolher o arquivo de novo.',
      })
      expect(expire).not.toHaveBeenCalled()
    })

    it.each(['discard', 'reset'] as const)(
      '%s durante a espera da gravação encerra sem nova requisição',
      async action => {
        let posts = 0
        const hook: { state?: () => ReturnType<typeof useStatementImport> } = {}
        const wait = vi.fn<Wait>(() => {
          act(() => hook.state?.()[action]())
          return Promise.resolve()
        })
        const {
          state,
          load,
          confirm,
          onImported,
          posts: sent,
        } = setup(call => {
          if (!isPost(call)) return readMonth(call)
          return ++posts === 2 ? limited('5') : saved(call)
        }, wait)
        hook.state = state
        await load()
        await confirm()
        expect(sent()).toHaveLength(2)
        expect(state()).toMatchObject({ phase: 'idle', rows: [], error: null, guarded: false })
        expect(onImported).toHaveBeenCalledTimes(action === 'discard' ? 1 : 0)
      },
    )

    it('reset durante a espera da prévia encerra sem reler', async () => {
      const hook: { state?: () => ReturnType<typeof useStatementImport> } = {}
      const wait = vi.fn<Wait>(() => {
        act(() => hook.state?.().reset())
        return Promise.resolve()
      })
      const { state, load, calls } = setup(() => limited('5'), wait)
      hook.state = state
      await load()
      expect(calls).toHaveLength(1)
      expect(state()).toMatchObject({ phase: 'idle', rows: [], error: null })
    })
  })
})

describe('limites do extrato', () => {
  const many: Transactions = Array.from({ length: 2001 }, (_, i) => ({ fitId: `F${String(i)}` }))

  it('recusa mais de 2.000 transações sem gerar linhas nem chamar a API', async () => {
    const { state, load, calls } = setup()
    vi.mocked(statementImport.buildImportRows).mockClear()
    await load(many)
    expect(state()).toMatchObject({ phase: 'idle', rows: [], error: 'O arquivo passa de 2.000 transações.' })
    expect(statementImport.buildImportRows).not.toHaveBeenCalled()
    expect(calls).toHaveLength(0)
  })

  it('recusa arquivo com mais de uma conta', async () => {
    const { state, calls } = setup()
    const text = ['1', '2'].map(accountId => ofxFile({ format: 'sgml', accountId, transactions: three })).join('\n')
    await act(() => state().chooseFile(uploadOf(text)))
    expect(state()).toMatchObject({
      phase: 'idle',
      rows: [],
      error: 'O arquivo tem mais de uma conta. Exporte um extrato de cada conta.',
    })
    expect(calls).toHaveLength(0)
  })

  it('bloqueia na prévia a descrição acima de 500 caracteres', async () => {
    const { state, load } = setup()
    await load([{ fitId: 'L', memo: 'x'.repeat(501), postedOn: '2026-12-01' }, ...three])
    const long = state().rows.find(row => row.description.length > 500)
    expect(long).toMatchObject({ blocked: 'description', selected: false })
    expect(state().selectedCount).toBe(3)
  })
})
