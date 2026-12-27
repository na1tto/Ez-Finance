import { useEffect, useRef, type RefObject } from 'react'
import { goTo, playOnce } from '../ui/motion'
import type { Saved } from './editor/mutation'
import type { Monthly as MonthData } from './model/transaction'
import type { useMonthly } from './useMonthly'

type Monthly = ReturnType<typeof useMonthly>

// Movimentos do relatório confirmado: revela um recorte novo, a menos que o saldo
// já esteja contando para ele, e leva à linha recém-salva quando ela está no recorte.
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
  countedResult: RefObject<MonthData | undefined>
}) {
  const report = useRef<HTMLDivElement>(null)
  const revealed = useRef(new WeakSet<MonthData>())
  const animatedSave = useRef<Saved | null>(null)

  // Só Análises muda inteira com a categoria; nas outras telas, escolher uma não revela o relatório de novo.
  const shown = view === 'analytics' ? monthly.display?.data : monthly.display?.whole

  useEffect(() => {
    if (!shown || monthly.failed || revealed.current.has(shown)) return
    revealed.current.add(shown)
    const node = report.current
    if (node && countedResult.current !== shown) return playOnce(node, 'confirmed-report', 'editorial-reveal')
    return undefined
  }, [shown, monthly.failed, countedResult])

  useEffect(() => {
    if (monthly.loading || monthly.failed || !saved?.highlightId || animatedSave.current === saved) return
    animatedSave.current = saved
    const row = showEditor && document.getElementById(`entry-${saved.highlightId}`)?.closest('button')
    if (!row || !report.current?.contains(row)) return
    return goTo(row)
  }, [view, showEditor, monthly.loading, monthly.failed, monthly.display, saved])

  return report
}
