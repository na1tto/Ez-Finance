import { getTransaction } from '../api'
import { today } from '../model/dates'
import { normalizeTransaction, type Draft, type TransactionDraft } from '../model/transaction'
import type { Confirmation, Editor } from './editorState'
import { failureStatus, newOperation, type Mutation } from './mutation'

export type Invalid = { field: keyof Draft; message: string }

/** Monta a gravação a partir do rascunho, ou aponta o primeiro campo inválido. `null`: não há o que gravar. */
export function prepareSubmission(editor: Editor, draft: TransactionDraft): Mutation | Invalid | null {
  if (editor.mode !== 'create' && editor.mode !== 'edit') return null
  const body = normalizeTransaction(draft, today())
  if ('field' in body) return body
  return editor.mode === 'edit'
    ? { action: 'update', operation: newOperation(editor.item.id, 'PUT'), body }
    : { action: 'create', item: { id: crypto.randomUUID(), ...body } }
}

export const isInvalid = (result: Mutation | Invalid): result is Invalid => 'field' in result

/** Exclusão do lançamento aberto; sem efeito se há operação pendente ou nada aberto. */
export function deletion(editor: Editor, hasPending: boolean): Mutation | null {
  if (editor.mode !== 'edit' || hasPending) return null
  return { action: 'delete', operation: newOperation(editor.item.id, 'DELETE') }
}

export type Decision = 'ignore' | 'focus-form' | 'focus-verify' | 'confirm' | 'proceed'

/** O que fazer com um pedido de ação: descartar, só focar, pedir confirmação ou executar. */
export function decide(action: Confirmation, editor: Editor, hasPending: boolean, protectedDraft: boolean): Decision {
  if ((action.action === 'leave' || action.action === 'reset') && hasPending) return 'ignore'
  if (action.action === 'open' && editor.mode === 'edit' && editor.item.id === action.id)
    return hasPending ? 'focus-verify' : 'focus-form'
  return action.action === 'delete' || protectedDraft ? 'confirm' : 'proceed'
}

/** Lê o lançamento para edição: o estado do editor (edição ou erro), ou `null` se a leitura foi abandonada. */
export async function readEditor(
  options: { token: string; expire: (token: string) => void },
  signal: AbortSignal,
  id: string,
): Promise<Editor | null> {
  try {
    const item = await getTransaction({ token: options.token, signal }, id)
    return signal.aborted ? null : { mode: 'edit', item }
  } catch (reason) {
    const status = failureStatus(reason, signal, () => options.expire(options.token))
    return status === null ? null : { mode: 'error', id, unavailable: status === 404 }
  }
}
