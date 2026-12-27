import { useRef, useState } from 'react'
import { ApiError, createTransaction, getMonthly } from '../api'
import { today } from '../model/dates'
import { decodeOfx, parseOfx } from '../model/ofx'
import { buildImportRows, defaultCategory, monthsCovered } from '../model/statementImport'
import type { Category } from '../model/categories'
import type { Item } from '../model/transaction'
import {
  isAborted,
  isAdjusted,
  isPending,
  retryRateLimited,
  runImport,
  sleep,
  type PreviewRow,
  type Wait,
} from './importRun'

export type { PreviewRow } from './importRun'
export type ImportPhase = 'idle' | 'reading' | 'preview' | 'saving' | 'review'
type Account = { bankId: string; accountId: string }
type Options = {
  token: string
  lifetime: AbortSignal
  expire: (token: string) => void
  userId: string
  /** Lançamentos criados que a tela precisa anunciar e reler. */
  onImported: (count: number) => void
  /** A importação terminou e o diálogo pode fechar. */
  onFinished: () => void
  /** Espera entre tentativas depois de um 429; injetável nos testes. */
  wait?: Wait
}

const maximumBytes = 2_097_152
const maximumSpan = 13
const readFailure = 'Não foi possível conferir o que já foi importado. Tente escolher o arquivo de novo.'
const refusals = {
  'too-many': 'O arquivo passa de 2.000 transações.',
  accounts: 'O arquivo tem mais de uma conta. Exporte um extrato de cada conta.',
}
const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))
// Meses civis do primeiro ao último, contando os intermediários sem lançamento.
const monthSpan = (months: string[]) =>
  months.length === 0 ? 0 : monthIndex(months.at(-1) ?? '') - monthIndex(months.at(0) ?? '') + 1

export function useStatementImport({ token, lifetime, expire, userId, onImported, onFinished, wait = sleep }: Options) {
  const [mode, setMode] = useState<'manual' | 'import'>('manual')
  const [phase, setPhase] = useState<ImportPhase>('idle')
  const [rows, setRows] = useState<PreviewRow[]>([])
  const [fileName, setFileName] = useState('')
  const [account, setAccount] = useState<Account | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const flight = useRef(false)
  const controller = useRef(new AbortController())
  // Criados ainda não anunciados; ref para não depender da renderização em que o fechamento foi pedido.
  const unannounced = useRef(0)
  const selectedCount = rows.filter(isPending).length

  function reject(message: string) {
    setRows([])
    setAccount(null)
    setError(message)
    setPhase('idle')
  }

  function reset() {
    controller.current.abort()
    controller.current = new AbortController()
    flight.current = false
    unannounced.current = 0
    setMode('manual')
    setPhase('idle')
    setRows([])
    setFileName('')
    setFileName('')
    setAccount(null)
    setError(null)
    setProgress({ done: 0, total: 0 })
  }

  // Anuncia (e zera) os criados que a prévia atual vai deixar de mostrar.
  function announce() {
    const count = unannounced.current
    unannounced.current = 0
    if (count > 0) onImported(count)
  }

  function discard() {
    announce()
    reset()
  }

  async function chooseFile(file: File) {
    if (flight.current || lifetime.aborted) return
    announce()
    if (file.size > maximumBytes) return reject('O arquivo passa de 2 MB.')
    flight.current = true
    const own = controller.current
    const signal = AbortSignal.any([lifetime, own.signal])
    try {
      const statement = parseOfx(decodeOfx(new Uint8Array(await file.arrayBuffer())))
      if (isAborted(signal)) return
      if (!statement) return reject('Este arquivo não parece um extrato OFX.')
      if (statement.refusal) return reject(refusals[statement.refusal])
      if (statement.transactions.length === 0) return reject('Nenhuma transação encontrada no arquivo.')
      const built = await buildImportRows(statement, userId, today())
      if (isAborted(signal)) return
      const months = monthsCovered(built)
      if (monthSpan(months) > maximumSpan) {
        return reject('Escolha um extrato de até 12 meses.')
      }
      setError(null)
      setFileName(file.name)
      setPhase('reading')
      const known = new Set<string>()
      for (const month of months) {
        const data = await retryRateLimited(() => getMonthly({ token, signal }, month, ''), signal, wait)
        for (const item of data.items) known.add(item.id)
      }
      if (isAborted(signal)) return
      const seen = new Set<string>()
      const preview = built.map((row): PreviewRow => {
        // Só a primeira ocorrência de um FITID é enviada; as outras dariam 409.
        const repeated = seen.has(row.id)
        seen.add(row.id)
        const existing = !repeated && known.has(row.id)
        const selected = !existing && !repeated && !row.blocked
        return { ...row, categoryId: defaultCategory(row.kind), selected, existing, repeated }
      })
      setAccount({ bankId: statement.bankId, accountId: statement.accountId })
      setRows(preview)
      setProgress({ done: 0, total: preview.filter(isPending).length })
      setPhase('preview')
    } catch (reason) {
      if (isAborted(signal)) return
      if (reason instanceof ApiError && reason.status === 401) expire(token)
      reject(readFailure)
    } finally {
      if (controller.current === own) flight.current = false
    }
  }

  const editable = (id: string) => {
    const row = rows.find(candidate => candidate.id === id)
    return phase === 'preview' && row && !row.blocked && !row.existing && !row.repeated && row.outcome !== 'created'
  }
  const update = (id: string, patch: Partial<PreviewRow>) =>
    setRows(current => current.map(row => (row.id === id && !row.repeated ? { ...row, ...patch } : row)))

  async function confirm() {
    if (flight.current || lifetime.aborted || phase !== 'preview' || selectedCount === 0) return
    flight.current = true
    const own = controller.current
    const signal = AbortSignal.any([lifetime, own.signal])
    const total = rows.filter(row => row.selected && !row.existing && !row.repeated && !row.blocked).length
    let current = rows
    setError(null)
    setProgress({ done: total - selectedCount, total })
    setPhase('saving')
    const mark = (id: string, outcome: 'created' | 'failed') => {
      current = current.map(row => (row.id === id ? { ...row, outcome } : row))
      setRows(current)
      unannounced.current = current.filter(row => row.outcome === 'created').length
      setProgress({ done: unannounced.current, total })
    }
    const send = (item: Item) => createTransaction({ token, signal }, item)
    const end = await runImport(current, send, mark, signal, wait)
    if (controller.current === own) flight.current = false
    if (end === 'aborted') return
    const created = current.filter(row => row.outcome === 'created').length
    if (end === 'unauthorized') expire(token)
    if (end !== 'done') {
      setPhase('preview')
      if (end === 'stopped') {
        const missing = total - created
        const entered =
          created === 0 ? 'Nenhum entrou' : `${created} ${created === 1 ? 'entrou' : 'entraram'}, ${missing} não`
        setError(`${entered}. Tente de novo: não duplica.`)
      }
    } else if (current.some(row => row.outcome === 'failed')) setPhase('review')
    else finish(created)
  }

  // Sem criados, ainda relê o mês (e a tela não anuncia nada).
  function finish(created = unannounced.current) {
    unannounced.current = 0
    onImported(created)
    reset()
    onFinished()
  }

  return {
    mode,
    setMode,
    phase,
    rows,
    fileName,
    account,
    error,
    progress,
    selectedCount,
    created: rows.filter(row => row.outcome === 'created').length,
    // Só o que se perderia ao fechar: o envio em curso ou uma linha ajustada.
    guarded: phase === 'saving' || (phase === 'preview' && rows.some(isAdjusted)),
    saving: phase === 'saving',
    chooseFile,
    toggle: (id: string) => {
      if (editable(id)) update(id, { selected: !rows.find(row => row.id === id)?.selected })
    },
    setCategory: (id: string, category: Category) => {
      if (editable(id)) update(id, { categoryId: category })
    },
    confirm,
    finish: () => finish(),
    reset,
    discard,
  }
}
