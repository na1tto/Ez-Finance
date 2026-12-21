import { useEffect, useRef } from 'react'
import { destructive, dialogActions, panel, secondary, subtitle } from '../../ui/classes'
import type { Confirmation } from './editorState'

const sessionWarning = 'A operação pode já ter sido gravada. Confira o resumo antes de repetir.'

export function ConfirmDialog({
  confirmation,
  title,
  dirty,
  uncertain,
  overEditor,
  notice = 'Os dados não salvos do formulário serão descartados.',
  close,
  confirm,
}: {
  confirmation: Confirmation
  title: string
  dirty: boolean
  uncertain: boolean
  overEditor: boolean
  /** Texto do descarte; o padrão fala do formulário manual. */
  notice?: string | undefined
  close: () => void
  confirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const deleting = confirmation.action === 'delete'
  const exiting = confirmation.action === 'exit'
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    cancel.current?.focus()
    return () => {
      dialog?.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={`m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-md overscroll-contain p-6 text-(--text-strong) shadow-lg ${overEditor ? 'backdrop:bg-transparent' : 'backdrop:bg-(--surface-backdrop)'} ${panel}`}
      onCancel={event => {
        event.preventDefault()
        ref.current?.close()
        close()
      }}
      aria-labelledby="confirmation-title"
      aria-describedby="confirmation-help"
    >
      <h2 className={subtitle} id="confirmation-title">
        {deleting ? 'Excluir lançamento?' : exiting ? 'Sair da conta?' : 'Descartar alterações?'}
      </h2>
      <p className="mt-3 [overflow-wrap:anywhere]" id="confirmation-help">
        {deleting ? (
          <>
            O lançamento <strong>{title}</strong> será excluído permanentemente.
            {dirty ? ' As alterações não salvas também serão descartadas após a exclusão.' : ''}
          </>
        ) : uncertain ? (
          sessionWarning
        ) : (
          notice
        )}
      </p>
      <div className={dialogActions}>
        <button
          type="button"
          className={secondary}
          ref={cancel}
          onClick={() => {
            ref.current?.close()
            close()
          }}
        >
          {deleting ? 'Cancelar' : 'Continuar editando'}
        </button>
        <button
          type="button"
          className={destructive}
          onClick={() => {
            ref.current?.close()
            confirm()
          }}
        >
          {deleting ? 'Excluir' : exiting ? 'Sair mesmo assim' : 'Descartar alterações'}
        </button>
      </div>
    </dialog>
  )
}
