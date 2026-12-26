import type { ReactNode } from 'react'

// Rótulo à esquerda e erro à direita, na mesma linha. A altura vem de quem usa: é ela que reserva o espaço do erro.
export function LabelLine({
  label,
  error,
  errorId,
  className = 'min-h-[1lh]',
  tone = 'text-(--text-danger)',
}: {
  label: ReactNode
  error?: string | undefined
  errorId: string
  className?: string
  tone?: string
}) {
  return (
    <div className={`flex items-end justify-between gap-3 type-ui ${className}`}>
      {label}
      {error ? (
        <p id={errorId} className={`min-w-0 text-right [overflow-wrap:anywhere] ${tone}`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
