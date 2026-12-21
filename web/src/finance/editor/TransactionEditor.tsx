import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { eyebrow, feedback, notice, panel, primary, secondary, subtitle } from '../../ui/classes'
import { discardNotice } from '../import/discardNotice'
import { StatementImport } from '../import/StatementImport'
import type { useStatementImport } from '../import/useStatementImport'
import { ConfirmDialog } from './ConfirmDialog'
import { EntryModeSwitch } from './EntryModeSwitch'
import { TransactionForm } from './TransactionForm'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  controller: ReturnType<typeof useTransactionEditor>
  importer: ReturnType<typeof useStatementImport>
}

export function TransactionEditor({ controller, importer }: Props) {
  const { editor, dirty, busy, pendingAction, choose, confirmation, visible } = controller
  const { formTitle } = controller.focus
  const modal = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = modal.current
    if (visible) node?.showModal()
    else node?.close()
  }, [visible])

  function wrapTab(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const controls = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        'button:enabled, input:enabled:not([type="radio"]), input[type="radio"]:enabled:checked, select:enabled',
      ),
    ]
    const first = controls[0]
    const last = controls.at(-1)
    if (!first || !last) {
      event.preventDefault()
      return
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    }
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const noForm = editor.mode === 'loading' || editor.mode === 'error'
  const heading = editor.mode !== 'create' ? 'Editar lançamento' : 'Nova transação'
  const importing = editor.mode === 'create' && importer.mode === 'import'

  return (
    <>
      <dialog
        ref={modal}
        id="transaction-dialog"
        aria-labelledby="expense-title"
        onKeyDown={wrapTab}
        onCancel={event => {
          event.preventDefault()
          if (!importer.saving) choose({ action: 'reset' })
        }}
        className={`expense inset-x-0 top-auto bottom-0 mx-auto mb-0 max-h-[92dvh] w-full max-w-none overscroll-contain rounded-b-none p-4 shadow-lg backdrop:bg-(--surface-backdrop) sm:inset-0 sm:m-auto sm:w-[calc(100%-2rem)] ${importing ? 'sm:max-w-3xl' : 'sm:max-w-lg'} sm:rounded-b-lg sm:p-6 ${panel}`}
      >
        <div className="flex items-center justify-between gap-2">
          <p className={eyebrow}>Carteira / Lançamentos</p>
          <button
            type="button"
            className={secondary}
            disabled={Boolean(busy || pendingAction) || importer.saving}
            onClick={() => choose({ action: 'reset' })}
          >
            Fechar
          </button>
        </div>
        <h2 id="expense-title" ref={formTitle} tabIndex={-1} className={`scroll-mt-4 ${subtitle}`}>
          {heading}
        </h2>
        {editor.mode === 'create' && !pendingAction ? (
          <EntryModeSwitch mode={importer.mode} disabled={Boolean(busy) || importer.saving} change={importer.setMode} />
        ) : null}
        {editor.mode === 'edit' && (
          <p className="mt-2 type-ui text-(--text-muted) [overflow-wrap:anywhere]">{`Editando: ${editor.item.description}`}</p>
        )}
        {noForm ? (
          <div className="mt-4 grid gap-3">
            {editor.mode === 'loading' ? (
              <p className={notice} role="status">
                Carregando lançamento…
              </p>
            ) : (
              <p className={feedback} role="alert">
                {editor.unavailable
                  ? 'Lançamento não encontrado ou indisponível.'
                  : 'Não foi possível carregar o lançamento.'}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {editor.mode === 'error' && !editor.unavailable ? (
                <button type="button" className={primary} onClick={controller.retryRead}>
                  Tentar carregar novamente
                </button>
              ) : null}
              <button type="button" className={secondary} onClick={() => choose({ action: 'reset' })}>
                Cancelar
              </button>
            </div>
          </div>
        ) : importing ? (
          <StatementImport importer={importer} />
        ) : (
          <TransactionForm controller={controller} />
        )}
      </dialog>

      {confirmation ? (
        <ConfirmDialog
          confirmation={confirmation}
          title={editor.mode === 'edit' ? editor.item.description : ''}
          dirty={dirty}
          uncertain={Boolean(pendingAction)}
          overEditor={visible}
          notice={importer.guarded ? discardNotice(importer.created, dirty) : undefined}
          close={controller.cancelConfirmation}
          confirm={controller.confirm}
        />
      ) : null}
    </>
  )
}
