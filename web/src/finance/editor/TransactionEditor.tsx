import { feedback, notice } from '../../ui/classes'
import { SheetDialog } from '../../ui/SheetDialog'
import { discardNotice } from '../import/discardNotice'
import { StatementImport } from '../import/StatementImport'
import type { useStatementImport } from '../import/useStatementImport'
import { ConfirmDialog } from './ConfirmDialog'
import { EditorFooter } from './EditorFooter'
import { EditorHeader } from './EditorHeader'
import { inPanel } from './editorState'
import { TransactionForm } from './TransactionForm'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  controller: ReturnType<typeof useTransactionEditor>
  importer: ReturnType<typeof useStatementImport>
}

const formId = 'transaction-form'

export function TransactionEditor({ controller, importer }: Props) {
  const { editor, dirty, busy, pendingAction, choose, confirmation, visible } = controller
  const importing = editor.mode === 'create' && importer.mode === 'import'
  const asking = inPanel(confirmation)
  const discard = importer.guarded ? discardNotice(importer.created, dirty) : undefined

  // Fechar e Escape fazem o mesmo: com uma pergunta aberta, voltam ao formulário.
  function dismiss() {
    if (asking) controller.cancelConfirmation()
    else if (!importer.saving) choose({ action: 'reset' })
  }

  return (
    <>
      <SheetDialog
        id="transaction-dialog"
        open={visible}
        labelledBy="expense-title"
        dismiss={dismiss}
        className="expense"
        header={
          <EditorHeader
            title={editor.mode !== 'create' ? 'Editar lançamento' : importing ? 'Importar extrato' : 'Novo lançamento'}
            titleRef={controller.focus.formTitle}
            mode={editor.mode === 'create' && !pendingAction ? importer.mode : undefined}
            locked={Boolean(busy || pendingAction) || importer.saving}
            asking={asking}
            switchTo={importer.setMode}
            close={dismiss}
          />
        }
        footer={
          <EditorFooter
            form={formId}
            controller={controller}
            importer={importing ? importer : undefined}
            discard={discard}
          />
        }
      >
        {/* Com uma pergunta no rodapé, o conteúdo continua à vista, mas espera a resposta. */}
        <div inert={asking}>
          {editor.mode === 'loading' ? (
            <p className={notice} role="status">
              Carregando lançamento…
            </p>
          ) : editor.mode === 'error' ? (
            <p className={feedback} role="alert">
              {editor.unavailable
                ? 'Lançamento não encontrado ou indisponível.'
                : 'Não foi possível carregar o lançamento.'}
            </p>
          ) : importing ? (
            <StatementImport importer={importer} titleRef={controller.focus.formTitle} />
          ) : (
            <TransactionForm id={formId} controller={controller} />
          )}
        </div>
      </SheetDialog>

      {confirmation && !asking ? (
        <ConfirmDialog
          exiting={confirmation.action === 'exit'}
          uncertain={Boolean(pendingAction)}
          notice={discard}
          close={controller.cancelConfirmation}
          confirm={controller.confirm}
        />
      ) : null}
    </>
  )
}
