import type { Ref } from 'react'
import { field } from '../../ui/classes'
import { overlay } from './overlay'

// A entrada de arquivo do navegador, estendida sobre a peça que a contém.
export function FileInput({
  label,
  invalid = false,
  describedBy,
  inputRef,
  choose,
}: {
  label: string
  invalid?: boolean
  describedBy?: string
  inputRef?: Ref<HTMLInputElement>
  choose: (file: File) => void
}) {
  return (
    <input
      ref={inputRef}
      id="statement-file"
      className={`${field} ${overlay} file:cursor-pointer`}
      type="file"
      accept=".ofx"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onChange={event => {
        const file = event.target.files?.[0]
        if (file) choose(file)
        event.target.value = ''
      }}
    />
  )
}
