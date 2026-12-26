import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import '../styles/motion.css'
import { panel } from './classes'

const controls =
  'button:enabled, input:enabled:not([type="radio"]), input[type="radio"]:enabled:checked, select:enabled'

function wrapTab(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return
  const found = [...event.currentTarget.querySelectorAll<HTMLElement>(controls)]
  const first = found[0]
  const last = found.at(-1)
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

// Painel de formulário: encostado à direita a partir de 640 px, ancorado na base no celular. Tab não sai dele
// e clicar fora não fecha; Escape só pede o fechamento, e quem usa decide.
// Com `header`, vira um painel de altura fixa em três partes: cabeçalho e rodapé parados, e só o meio rola.
export function SheetDialog({
  id,
  open,
  labelledBy,
  dismiss,
  locked = false,
  className = '',
  header,
  footer,
  children,
}: {
  id?: string
  open: boolean
  labelledBy: string
  dismiss: () => void
  /** Durante um envio: Escape não faz nada. */
  locked?: boolean
  /** Classes próprias de quem usa. Para passar dos 460 px, peça uma largura mínima (`sm:min-w-…`). */
  className?: string
  header?: ReactNode
  /** Só com `header`. */
  footer?: ReactNode
  children: ReactNode
}) {
  const modal = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = modal.current
    if (open) node?.showModal()
    return () => node?.close()
  }, [open])

  // Depois de alguns Escapes seguidos, o Chromium fecha o diálogo à força, sem `cancel`, e o rascunho se perde.
  // A tecla para antes disso e vira um pedido, menos quando há outro diálogo aberto por cima: o último do documento.
  useEffect(() => {
    if (!open) return
    const hold = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      if ([...document.querySelectorAll('dialog[open]')].at(-1) !== modal.current) return
      event.preventDefault()
      if (!locked && !event.repeat) dismiss()
    }
    document.addEventListener('keydown', hold)
    return () => document.removeEventListener('keydown', hold)
  }, [open, locked, dismiss])

  const shape = header
    ? 'h-[min(95dvh,45.625rem)] max-h-none flex-col overflow-hidden p-0 open:flex'
    : 'max-h-[88dvh] overscroll-contain p-4 sm:p-6'
  return (
    <dialog
      ref={modal}
      id={id}
      aria-labelledby={labelledBy}
      onKeyDown={wrapTab}
      onCancel={event => {
        // Pedido sem tecla, como o gesto de voltar. O `cancel` de um seletor de arquivo também sobe até aqui.
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        if (!locked) dismiss()
      }}
      className={`sheet inset-x-0 top-auto bottom-0 w-full max-w-none rounded-b-none shadow-lg backdrop:bg-(--surface-backdrop) sm:start-auto sm:top-0 sm:h-dvh sm:max-h-none sm:w-[28.75rem] sm:rounded-tr-none sm:rounded-bl-lg ${shape} ${className} ${panel}`}
    >
      {header ? (
        <>
          {header}
          <div
            data-sheet-body
            className="relative min-h-0 flex-1 scroll-py-4 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-6"
          >
            {children}
          </div>
          {footer}
        </>
      ) : (
        children
      )}
    </dialog>
  )
}
