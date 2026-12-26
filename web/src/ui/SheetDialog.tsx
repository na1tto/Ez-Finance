import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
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

// Diálogo de formulário: centralizado no desktop, ancorado na base no celular. Tab não sai dele e clicar
// fora não fecha; Escape só pede o fechamento, e quem usa decide.
export function SheetDialog({
  id,
  open,
  labelledBy,
  dismiss,
  locked = false,
  className,
  children,
}: {
  id?: string
  open: boolean
  labelledBy: string
  dismiss: () => void
  /** Durante um envio: Escape não faz nada. */
  locked?: boolean
  /** Largura no desktop e classes próprias de quem usa. */
  className: string
  children: ReactNode
}) {
  const modal = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = modal.current
    if (open) node?.showModal()
    return () => node?.close()
  }, [open])

  // O Chromium fecha o diálogo no segundo Escape seguido, mesmo com `cancel` impedido: a tecla para antes.
  useEffect(() => {
    if (!locked) return
    const hold = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') event.preventDefault()
    }
    document.addEventListener('keydown', hold)
    return () => document.removeEventListener('keydown', hold)
  }, [locked])

  return (
    <dialog
      ref={modal}
      id={id}
      aria-labelledby={labelledBy}
      onKeyDown={wrapTab}
      onCancel={event => {
        event.preventDefault()
        if (!locked) dismiss()
      }}
      className={`inset-x-0 top-auto bottom-0 mx-auto mb-0 max-h-[92dvh] w-full max-w-none overscroll-contain rounded-b-none p-4 shadow-lg backdrop:bg-(--surface-backdrop) sm:inset-0 sm:m-auto sm:w-[calc(100%-2rem)] sm:rounded-b-lg sm:p-6 ${className} ${panel}`}
    >
      {children}
    </dialog>
  )
}
