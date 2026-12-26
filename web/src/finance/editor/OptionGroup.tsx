import type { ReactNode } from 'react'
import { label as labelStyle } from '../../ui/classes'
import { LabelLine } from '../../ui/LabelLine'

// Grupo de opções com o rótulo e o erro na mesma linha, como em ui/Field.tsx.
export function OptionGroup({
  id,
  label,
  error,
  role,
  children,
}: {
  id: string
  label: string
  error?: string | undefined
  role: 'radiogroup' | 'group'
  children: ReactNode
}) {
  return (
    <div
      role={role}
      aria-labelledby={id}
      aria-describedby={error ? `${id}-error` : undefined}
      className="@container min-w-0"
    >
      <LabelLine
        errorId={`${id}-error`}
        error={error}
        label={
          <span id={id} className={`shrink-0 ${labelStyle}`}>
            {label}
          </span>
        }
      />
      {children}
    </div>
  )
}
