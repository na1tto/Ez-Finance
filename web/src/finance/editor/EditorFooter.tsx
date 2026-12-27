import { primary, roundButton } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { ImportFooter } from '../import/ImportFooter'
import { isLeftOut } from '../import/importText'
import type { useStatementImport } from '../import/useStatementImport'
import { inPanel } from './editorState'
import { FooterQuestion } from './FooterQuestion'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  /** Formulário que o botão de salvar envia. */
  form: string
  controller: ReturnType<typeof useTransactionEditor>
  /** Presente enquanto o painel mostra a importação de extrato. */
  importer: ReturnType<typeof useStatementImport> | undefined
  /** Aviso próprio do descarte, quando há prévia de extrato. */
  discard: string | undefined
}

// Rodapé fixo: salvar, perguntas, envio e erro trocam de lugar no mesmo espaço. O que não couber nele cresce para
// cima, por cima do formulário, sem mover nenhum campo.
export function EditorFooter({ form, controller, importer, discard }: Props) {
  const { editor, draft, busy, error, pendingAction, confirmation, choose } = controller
  const { submitButton, verifyButton, deleteButton } = controller.focus
  const editing = editor.mode === 'edit'
  const asking = inPanel(confirmation)
  // Na importação, só há o que fazer depois da leitura e se sobrar algo para importar.
  const empty = importer && (importer.phase === 'reading' || importer.rows.every(isLeftOut))
  const idle = empty || editor.mode === 'loading' || (editor.mode === 'error' && editor.unavailable)
  if (idle && !asking) return null

  const action = `${primary} min-h-12.5! flex-1 short:min-h-11!`
  const deleting = confirmation?.action === 'delete'
  const saveLabel =
    pendingAction === 'create'
      ? 'Tentar salvar novamente'
      : editing
        ? 'Salvar alterações'
        : draft.kind === 'expense'
          ? 'Salvar despesa'
          : 'Salvar receita'

  return (
    <div className={`relative shrink-0 ${idle ? '' : 'h-20 short:h-16'}`}>
      <div className="absolute inset-x-0 bottom-0 grid min-h-full content-center gap-2 border-t border-(--border-subtle) bg-(--surface-raised) px-4 py-3 short:py-2 sm:px-6">
        {asking ? (
          <FooterQuestion
            key={confirmation?.action}
            question={deleting ? 'Excluir de vez este lançamento?' : (discard ?? 'Descartar o que você mudou?')}
            keep={deleting ? 'Manter' : 'Continuar'}
            act={deleting ? 'Excluir' : 'Descartar'}
            onKeep={controller.cancelConfirmation}
            onAct={controller.confirm}
          />
        ) : importer ? (
          <ImportFooter importer={importer} action={action} />
        ) : editor.mode === 'error' ? (
          <button type="button" className={action} onClick={controller.retryRead}>
            Tentar carregar novamente
          </button>
        ) : (
          <>
            {error ? (
              <p className="footer-turn type-ui text-(--text-danger)" role="alert">
                {error.message}
              </p>
            ) : null}
            {pendingAction ? (
              <p className="type-ui text-(--text-muted)">Resolva a operação pendente para fechar o formulário.</p>
            ) : null}
            <div className="flex items-center gap-2">
              {editing && !pendingAction ? (
                <button
                  type="button"
                  ref={deleteButton}
                  aria-label="Excluir lançamento"
                  className={`${roundButton} size-12.5! text-(--text-danger) enabled:hover:bg-(--surface-danger) short:size-11!`}
                  disabled={Boolean(busy)}
                  onClick={() => choose({ action: 'delete' })}
                >
                  <Icon name="trash" />
                </button>
              ) : null}
              {pendingAction && pendingAction !== 'create' ? (
                <button
                  type="button"
                  ref={verifyButton}
                  className={action}
                  disabled={Boolean(busy)}
                  onClick={controller.verify}
                >
                  {busy || 'Verificar operação'}
                </button>
              ) : (
                <button type="submit" form={form} ref={submitButton} className={action} disabled={Boolean(busy)}>
                  {busy || saveLabel}
                </button>
              )}
            </div>
          </>
        )}
        <p role="status" className="sr-only">
          {importer?.saving ? 'Importando lançamentos…' : busy}
        </p>
      </div>
    </div>
  )
}
