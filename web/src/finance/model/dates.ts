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
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
export const monthLabel = (month: string) => monthFormatter.format(new Date(`${month}-01T00:00:00Z`))
/** Só o nome do mês, sem o ano. */
export const monthName = (month: string) => monthLabel(month).split(' ')[0] ?? ''
/** Quantos dias o mês tem: o dia 0 do seguinte é o último deste. */
export const daysInMonth = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
/** O nome do mês no começo de uma frase. */
export const monthNameCapital = (month: string) => capital(monthName(month))
const shortMonthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' })
export const shortMonthLabel = (month: string) =>
  shortMonthFormatter.format(new Date(`${month}-01T00:00:00Z`)).replace('. de ', ' ')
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

const longDayFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})
/** Cabeçalho de um dia na lista: "Hoje", "Ontem" ou o dia por extenso. */
export function dayHeading(day: string, now = today()) {
  if (day === now) return 'Hoje'
  if (day === dayBefore(now)) return 'Ontem'
  return capital(longDayFormatter.format(new Date(`${day}T00:00:00Z`)))
}

/** Último dia do mês: 28, 29, 30 ou 31. */
export const lastDayOf = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()

export function moveMonth(month: string, offset: -1 | 1) {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + offset
  if (index < 12 || index >= 120000) return month
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`
}
