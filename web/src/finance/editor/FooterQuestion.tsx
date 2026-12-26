import { useEffect, useRef } from 'react'
import { destructive, secondary } from '../../ui/classes'

// Pergunta no rodapé, no lugar da ação. O foco começa na opção segura; Escape volta (SheetDialog).
export function FooterQuestion({
  question,
  keep,
  act,
  onKeep,
  onAct,
}: {
  question: string
  keep: string
  act: string
  onKeep: () => void
  onAct: () => void
}) {
  const safe = useRef<HTMLButtonElement>(null)
  useEffect(() => safe.current?.focus({ preventScroll: true }), [])
  // Texto curto divide a linha com os botões; o da importação, mais longo, fica acima deles.
  const wide = question.length > 40
  return (
    <div
      role="group"
      aria-labelledby="footer-question"
      className="footer-turn flex flex-wrap items-center justify-end gap-x-3 gap-y-2"
    >
      <p id="footer-question" className={`type-ui font-semibold ${wide ? 'basis-full' : 'flex-1 basis-28'}`}>
        {question}
      </p>
      <div className="flex gap-2">
        <button type="button" ref={safe} className={secondary} onClick={onKeep}>
          {keep}
        </button>
        <button type="button" className={destructive} onClick={onAct}>
          {act}
        </button>
      </div>
    </div>
  )
}
