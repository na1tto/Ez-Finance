import { monthName, pickedDayLabel } from '../model/dates'
import { blockedLabel } from '../model/statementImport'
import type { PreviewRow } from './importRun'

/** Linha que o extrato traz, mas que não pode ser importada. */
export const isLeftOut = (row: PreviewRow) => row.existing || row.repeated || Boolean(row.blocked)

export const entriesLabel = (count: number) => `${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`

/** Por que a linha fica de fora ou o que aconteceu com ela no envio. */
export function situation(row: PreviewRow) {
  if (row.existing) return 'já importado'
  if (row.repeated) return 'repetido no extrato'
  if (row.blocked) return blockedLabel[row.blocked].toLowerCase()
  if (row.outcome === 'failed') return 'não importado'
  return row.outcome === 'created' ? 'importado' : ''
}

/** Período das linhas: "de 11 a 30 de dezembro". Data inválida não entra, porque não dá para formatar. */
export function period(rows: PreviewRow[], now: string) {
  const days = rows
    .filter(row => row.blocked !== 'date')
    .map(row => row.occurredOn)
    .sort()
  const first = days.at(0)
  const last = days.at(-1)
  if (!first || !last) return ''
  if (first === last) return pickedDayLabel(first, now)
  if (first.slice(0, 7) !== last.slice(0, 7)) return `de ${pickedDayLabel(first, now)} a ${pickedDayLabel(last, now)}`
  const year = first.slice(0, 4)
  const month = monthName(first.slice(0, 7))
  return `de ${Number(first.slice(8))} a ${Number(last.slice(8))} de ${month}${year === now.slice(0, 4) ? '' : ` de ${year}`}`
}

const longestName = 40
/** Nome do arquivo para um lugar de altura fixa: o meio de um nome longo vira reticências. */
export const shortFileName = (name: string) =>
  name.length <= longestName ? name : `${name.slice(0, 26)}…${name.slice(-12)}`
