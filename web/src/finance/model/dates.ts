const civilClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
export const today = () => civilClock.format(new Date())

const monthFormatter = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const dayFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })
export const monthLabel = (month: string) => monthFormatter.format(new Date(`${month}-01T00:00:00Z`))
const shortMonthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' })
export const shortMonthLabel = (month: string) =>
  shortMonthFormatter.format(new Date(`${month}-01T00:00:00Z`)).replace('. de ', ' ')
// Dia e mês: o ano já está no recorte exibido.
export const shortDayLabel = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`
export function dayBefore(day: string) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}
/** Dia escolhido, curto: "12 dez". O ano só aparece quando não é o de `now`. */
export function pickedDayLabel(day: string, now: string) {
  const [month = '', year = ''] = shortMonthLabel(day.slice(0, 7)).split(' ')
  return `${Number(day.slice(8))} ${month}${day.slice(0, 4) === now.slice(0, 4) ? '' : ` ${year}`}`
}
export const dayLabel = (day: string) => dayFormatter.format(new Date(`${day}T00:00:00Z`))

export function moveMonth(month: string, offset: -1 | 1) {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + offset
  if (index < 12 || index >= 120000) return month
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`
}
