import { ApiError } from '../api'
import type { Category } from '../model/categories'
import type { ImportRow } from '../model/statementImport'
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

export type RunEnd = 'done' | 'unauthorized' | 'stopped' | 'aborted'

export const isPending = (row: PreviewRow) =>
  row.selected && !row.existing && !row.repeated && !row.blocked && row.outcome !== 'created'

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
// chegado ao servidor, e o mesmo id torna o reenvio idempotente).
export async function runImport(
  rows: PreviewRow[],
  send: (item: Item) => Promise<unknown>,
  mark: (id: string, outcome: 'created' | 'failed') => void,
  signal: AbortSignal,
): Promise<RunEnd> {
  for (const row of rows.filter(isPending)) {
    if (isAborted(signal)) return 'aborted'
    try {
      await send(toItem(row))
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
