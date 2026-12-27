import { useEffect, useRef } from 'react'
import { destructive, dialogActions, panel, secondary, subtitle } from '../../ui/classes'

const sessionWarning = 'A operação pode já ter sido gravada. Confira o resumo antes de repetir.'

// Aviso ao sair da conta ou trocar de tela com algo pendente. Descartar e excluir perguntam no rodapé do painel.
export function ConfirmDialog({
  exiting,
  uncertain,
  notice = 'Os dados não salvos do formulário serão descartados.',
  close,
  confirm,
}: {
  exiting: boolean
  uncertain: boolean
  /** Texto do descarte; o padrão fala do formulário manual. */
  notice?: string | undefined
  close: () => void
  confirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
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
      className={`m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-md overscroll-contain p-6 text-(--text-strong) shadow-lg backdrop:bg-(--surface-backdrop) ${panel}`}
      onCancel={event => {
        event.preventDefault()
        ref.current?.close()
        close()
      }}
      aria-labelledby="confirmation-title"
      aria-describedby="confirmation-help"
    >
      <h2 className={subtitle} id="confirmation-title">
        {exiting ? 'Sair da conta?' : 'Descartar alterações?'}
      </h2>
      <p className="mt-3 [overflow-wrap:anywhere]" id="confirmation-help">
        {uncertain ? sessionWarning : notice}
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
          Continuar editando
        </button>
        <button
          type="button"
          className={destructive}
          onClick={() => {
            ref.current?.close()
            confirm()
          }}
        >
          {exiting ? 'Sair mesmo assim' : 'Descartar alterações'}
        </button>
      </div>
    </dialog>
  )
}
