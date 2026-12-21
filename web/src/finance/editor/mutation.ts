import { ApiError, createTransaction, mutateTransaction, verifyOperation, type Operation } from '../api'
import type { Item, TransactionFields } from '../model/transaction'

export type Mutation =
  | { action: 'create'; item: Item }
  | { action: 'update'; operation: Operation; body: TransactionFields }
  | { action: 'delete'; operation: Operation }
export type Saved = { message: string; fields?: TransactionFields; highlightId?: string; returnId?: string }
type Access = Parameters<typeof createTransaction>[0]

export function newOperation(id: string, method: Operation['method']): Operation {
  return { id, operationId: crypto.randomUUID(), method }
}

export function busyLabel(mutation: Mutation, verify: boolean) {
  return verify ? 'Verificando…' : mutation.action === 'delete' ? 'Excluindo…' : 'Salvando…'
}

// Envia a mutação (ou a verificação) e descreve o resultado salvo.
// originId é lido só depois da resposta, porque o editor pode mudar durante o envio.
export async function submitMutation(
  access: Access,
  mutation: Mutation,
  verify: boolean,
  originId: () => string | undefined,
): Promise<Saved> {
  if (mutation.action === 'create') {
    const item = await createTransaction(access, mutation.item)
    return {
      message: item.kind === 'expense' ? 'Despesa salva.' : 'Receita salva.',
      fields: item,
      highlightId: item.id,
    }
  }
  if (verify) await verifyOperation(access, mutation.operation)
  else await mutateTransaction(access, mutation.operation, mutation.action === 'update' ? mutation.body : undefined)
  const id = originId()
  return mutation.action === 'update'
    ? { message: 'Lançamento atualizado.', fields: mutation.body, highlightId: id, returnId: id }
    : { message: 'Lançamento excluído.', returnId: id }
}

// Uma rejeição definitiva descarta a tentativa. Qualquer outra falha mantém a mutação
// pendente, para repetir com os mesmos dados ou verificar o resultado.
// 429 chega antes de a API ler o corpo: nada foi gravado e a tentativa pode ser descartada.
// Com verificação ou operação pendente, a escrita anterior segue incerta e não se descarta.
export function describeFailure(mutation: Mutation, status: number, verify: boolean, hasPending: boolean) {
  if (!verify && !hasPending && status === 429) {
    return { pending: false, message: 'Muitas requisições em sequência. Aguarde alguns segundos e tente novamente.' }
  }
  if (!verify && !hasPending && (status === 400 || status === 404 || status === 401)) {
    return {
      pending: false,
      message:
        status === 404
          ? 'Lançamento não encontrado ou indisponível.'
          : status === 401
            ? 'A sessão mudou. Tente novamente.'
            : 'A API rejeitou os dados. Confira os campos antes de enviar novamente.',
    }
  }
  const kind = mutation.action === 'create' && mutation.item.kind === 'expense' ? 'a despesa' : 'a receita'
  return {
    pending: true,
    message:
      mutation.action === 'create'
        ? status === 409
          ? 'A API informou um conflito. Confira o resumo antes de lançar novamente. Esta tentativa mantém os mesmos dados.'
          : `Não foi possível confirmar a gravação. Tente novamente com os mesmos dados para não duplicar ${kind}.`
        : verify
          ? 'A operação continua sem confirmação. A consulta não comprovou a alteração.'
          : 'Não foi possível confirmar a operação. Verifique o resultado antes de tentar outra alteração.',
  }
}

// Relê o sinal: callbacks e awaits podem abortá-lo, o que a análise de fluxo do TypeScript não enxerga.
export const isAborted = (signal: AbortSignal) => signal.aborted

// Status HTTP da falha (0 sem resposta) e aviso de sessão expirada em 401.
// null quando o sinal já encerrou a operação, antes ou por causa do aviso.
export function failureStatus(reason: unknown, signal: AbortSignal, unauthorized: () => void) {
  if (signal.aborted) return null
  const status = reason instanceof ApiError ? reason.status : 0
  if (status === 401) unauthorized()
  return isAborted(signal) ? null : status
}
