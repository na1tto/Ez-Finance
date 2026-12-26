import { getBudget, removeBudgetLimit, setBudgetLimit } from '../api'
import { failureStatus, isAborted } from '../editor/mutation'
import type { ExpenseCategory } from '../model/categories'
import { money } from '../model/money'

type Access = Parameters<typeof getBudget>[0]
/** `limitCents` nulo é categoria sem limite: gravar nulo remove. */
export type LimitState = { month: string; categoryId: ExpenseCategory; limitCents: number | null }
export type LimitOutcome =
  | { saved: true }
  | {
      saved: false
      message: string
      /** O que está na tela pode não valer mais: ao fechar, é preciso reler. */
      outdated: boolean
      /** Limite lido do servidor depois de um resultado incerto. */
      stored?: number | null
    }

const refuse = (message: string, outdated = false, stored?: number | null): LimitOutcome => ({
  saved: false,
  message,
  outdated,
  stored,
})

// Grava ou remove o limite e, se a resposta não comprova o resultado, relê o orçamento para saber o que vale.
// `unsettled`: uma tentativa anterior ficou sem confirmação, e a recusa desta não prova que aquela não valeu.
// Devolve `null` quando o sinal encerrou a operação.
export async function writeLimit(
  access: Access,
  { month, categoryId, limitCents }: LimitState,
  unsettled: boolean,
  unauthorized: () => void,
): Promise<LimitOutcome | null> {
  try {
    await (limitCents === null
      ? removeBudgetLimit(access, { month, categoryId })
      : setBudgetLimit(access, { month, categoryId, limitCents }))
    return isAborted(access.signal) ? null : { saved: true }
  } catch (reason) {
    const status = failureStatus(reason, access.signal, unauthorized)
    if (status === null) return null
    if (status === 401) return refuse('A sessão mudou. Tente novamente.')
    if (status === 409) return refuse('O mês mudou. Feche e abra o orçamento do mês atual.', true)
    if (!unsettled && (status === 400 || status === 429))
      return refuse('Não foi possível salvar o limite. O valor anterior continua valendo.')
  }
  try {
    const { limits } = await getBudget(access, month)
    if (isAborted(access.signal)) return null
    const stored = limits.find(limit => limit.categoryId === categoryId)?.limitCents ?? null
    if (stored === limitCents) return { saved: true }
    const now = stored === null ? 'Esta categoria está sem limite agora.' : `O limite salvo agora é ${money(stored)}.`
    return refuse(`Não foi possível confirmar. ${now}`, true, stored)
  } catch (reason) {
    if (failureStatus(reason, access.signal, unauthorized) === null) return null
    return refuse(
      'Não foi possível confirmar se o limite foi salvo. Você pode tentar de novo: repetir não duplica.',
      true,
    )
  }
}
