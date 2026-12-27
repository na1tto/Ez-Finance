import { ApiError } from '../api'
import type { Category } from '../model/categories'
import { defaultCategory, type ImportRow } from '../model/statementImport'
import type { Item } from '../model/transaction'

export type PreviewRow = ImportRow & {
  categoryId: Category
  selected: boolean
  existing: boolean
  /** FITID que já apareceu antes no mesmo arquivo: não é enviado. */
  repeated: boolean
  outcome?: 'created' | 'failed'
}

// Função, não propriedade: o TypeScript estreita `signal.aborted` e esconde o que muda durante um await.
export const isAborted = (signal: AbortSignal) => signal.aborted

/** Espera cancelável; resolve cedo (sem erro) quando o sinal aborta. */
export type Wait = (milliseconds: number, signal: AbortSignal) => Promise<void>

export const sleep: Wait = (milliseconds, signal) =>
  new Promise(resolve => {
    if (isAborted(signal)) {
      resolve()
      return
    }
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, milliseconds)
    signal.addEventListener('abort', done)
  })

export const maximumRateLimitWaits = 5
// Retry-After ausente vale 1 s; o pedido do servidor fica entre 1 e 30 s.
export const rateLimitDelay = (reason: ApiError) => Math.min(30, Math.max(1, reason.retryAfterSeconds ?? 1)) * 1000

// Repete a chamada enquanto a API responder 429, até 5 esperas seguidas. O 429 é
// recusado antes de ler o corpo, então repetir a mesma requisição é seguro. Abortar
// durante a espera devolve a última falha sem enviar outra requisição.
export async function retryRateLimited<T>(attempt: () => Promise<T>, signal: AbortSignal, wait: Wait = sleep) {
  for (let waits = 0; ; waits++) {
    try {
      return await attempt()
    } catch (reason) {
      if (!(reason instanceof ApiError) || reason.status !== 429 || waits >= maximumRateLimitWaits) throw reason
      if (isAborted(signal)) throw reason
      await wait(rateLimitDelay(reason), signal)
      if (isAborted(signal)) throw reason
    }
  }
}

export type RunEnd = 'done' | 'unauthorized' | 'stopped' | 'aborted'

export const isPending = (row: PreviewRow) =>
  row.selected && !row.existing && !row.repeated && !row.blocked && row.outcome !== 'created'

/** Linha que a pessoa ajustou e que ainda não entrou: abrir o arquivo de novo não traz esse trabalho de volta. */
export const isAdjusted = (row: PreviewRow) =>
  !row.existing &&
  !row.repeated &&
  !row.blocked &&
  row.outcome !== 'created' &&
  (!row.selected || row.categoryId !== defaultCategory(row.kind))

export const toItem = ({ id, kind, description, amountCents, occurredOn, categoryId }: PreviewRow): Item => ({
  id,
  kind,
  description,
  amountCents,
  occurredOn,
  categoryId,
})

// Envia as linhas pendentes uma a uma. 400/409 marcam a linha e seguem; 401 e
// qualquer outra falha interrompem sem marcar a linha (a gravação pode ter
// chegado ao servidor, e o mesmo id torna o reenvio idempotente). 429 espera e
// reenvia a mesma linha; esgotadas as esperas, interrompe como as demais falhas.
export async function runImport(
  rows: PreviewRow[],
  send: (item: Item) => Promise<unknown>,
  mark: (id: string, outcome: 'created' | 'failed') => void,
  signal: AbortSignal,
  wait: Wait = sleep,
): Promise<RunEnd> {
  for (const row of rows.filter(isPending)) {
    if (isAborted(signal)) return 'aborted'
    try {
      await retryRateLimited(() => send(toItem(row)), signal, wait)
      if (isAborted(signal)) return 'aborted'
      mark(row.id, 'created')
    } catch (reason) {
      if (isAborted(signal)) return 'aborted'
      const status = reason instanceof ApiError ? reason.status : 0
      if (status === 400 || status === 409) mark(row.id, 'failed')
      else return status === 401 ? 'unauthorized' : 'stopped'
    }
  }
  return 'done'
}
