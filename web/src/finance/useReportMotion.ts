import { useEffect, useRef, type RefObject } from 'react'
import { playOnce } from '../ui/motion'
import type { Saved } from './editor/mutation'
import type { useMonthly } from './useMonthly'

type Monthly = ReturnType<typeof useMonthly>

// Movimentos do relatório confirmado (docs/contexto/DESIGN.md): revela um recorte novo, a menos que o saldo
// já esteja contando para ele, e destaca a linha recém-salva quando ela está visível.
export function useReportMotion({
  monthly,
  view,
  showEditor,
  saved,
  countedResult,
}: {
  monthly: Monthly
  view: string
  showEditor: boolean
  saved: Saved | null
  countedResult: RefObject<Monthly['display']>
}) {
  const report = useRef<HTMLDivElement>(null)
  const revealed = useRef<Monthly['display']>(undefined)
  const animatedSave = useRef<Saved | null>(null)

  useEffect(() => {
    const result = monthly.display
    if (!result?.data || monthly.failed || revealed.current === result) return
    revealed.current = result
    const node = report.current
    if (node && countedResult.current !== result) return playOnce(node, 'confirmed-report', 'editorial-reveal')
    return undefined
  }, [monthly.display, monthly.failed, view, countedResult])

  useEffect(() => {
    if (monthly.loading || monthly.failed || !saved?.highlightId || animatedSave.current === saved) return
    animatedSave.current = saved
    const row = showEditor && document.getElementById(`entry-${saved.highlightId}`)?.closest('button')
    if (!row || !report.current?.contains(row)) return
    return playOnce(row, 'saved-row', 'editorial-saved')
  }, [view, showEditor, monthly.loading, monthly.failed, monthly.display, saved])

  return report
}
