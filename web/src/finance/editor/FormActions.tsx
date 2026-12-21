import { destructiveOutline, notice, primary, secondary } from '../../ui/classes'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  controller: ReturnType<typeof useTransactionEditor>
}

// Barra de ações do formulário: cancelar, salvar/verificar e excluir.
export function FormActions({ controller }: Props) {
  const { editor, draft, busy, pendingAction, choose } = controller
  const { submitButton, verifyButton } = controller.focus
  const editing = editor.mode === 'edit'
  const savingLabel =
    pendingAction === 'create'
      ? 'Tentar salvar novamente'
      : editing
        ? 'Salvar alterações'
        : draft.kind === 'expense'
          ? 'Salvar despesa'
          : 'Salvar receita'

  return (
    <>
      {pendingAction && (
        <p className="type-ui text-(--text-muted)">Resolva a operação pendente para fechar o formulário.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {!pendingAction && (
          <button
            type="button"
            className={`border-(--border-accent)! ${secondary}`}
            disabled={Boolean(busy)}
            onClick={() => choose({ action: 'reset' })}
          >
            Cancelar
          </button>
        )}
        {pendingAction && pendingAction !== 'create' ? (
          <button
            type="button"
            ref={verifyButton}
            className={`${primary} flex-1`}
            disabled={Boolean(busy)}
            onClick={controller.verify}
          >
            {' '}
            {busy || 'Verificar operação'}
          </button>
        ) : busy && busy !== 'Salvando…' ? (
          <p className={notice} role="status">
            {busy}
          </p>
        ) : (
          <button className={`${primary} flex-1`} type="submit" ref={submitButton} disabled={Boolean(busy)}>
            {busy || savingLabel}
          </button>
        )}
      </div>
      {editing && !pendingAction ? (
        <button
          type="button"
          className={`${destructiveOutline} justify-self-start`}
          disabled={Boolean(busy)}
          onClick={() => choose({ action: 'delete' })}
        >
          Excluir lançamento
        </button>
      ) : null}
    </>
  )
}
