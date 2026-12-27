import { hero, panel } from '../../ui/classes'

const block = 'block rounded-xs'
const onHero = `${block} bg-(--surface-hero-raised)`
const onCard = `${block} bg-(--surface-tint)`
const rows = ['w-3/5', 'w-2/5', 'w-4/6', 'w-1/3']

export type ReportView = 'wallet' | 'transactions' | 'analytics'

// Ocupa o lugar do bloco lilás e dos cartões da tela enquanto o mês é lido, sem nenhum valor. A leitura de tela vem do
// `role="status"` de MonthReport, que já estava na página.
export function MonthLoading({ month, view = 'wallet' }: { month: string; view?: ReportView }) {
  const analytics = view === 'analytics'
  const card = (
    <div className={`p-4 lg:p-6 ${panel}`}>
      {rows.map(width => (
        <div key={width} className="flex items-center gap-3 py-2">
          <span className={`size-10.5 shrink-0 ${onCard}`} />
          <span className="flex-1">
            <span className={`h-4 ${width} ${onCard}`} />
          </span>
          <span className={`h-4 w-20 ${onCard}`} />
        </div>
      ))}
    </div>
  )
  return (
    <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {view === 'transactions' ? (
        <div className={`entries-hero p-4 lg:px-6 ${hero}`}>
          <p className="flex min-h-11 items-center type-body text-(--text-hero-muted)">Carregando {month}…</p>
          <div className="flex gap-6">
            <span className={`h-10.5 w-28 ${onHero}`} />
            <span className={`h-10.5 w-28 ${onHero}`} />
          </div>
        </div>
      ) : (
        <div
          className={`p-4 lg:p-6 ${analytics ? 'analytics-hero grid min-h-80 grid-cols-[minmax(0,1fr)] lg:min-h-0' : 'wallet-hero wallet-hero-loading'} ${hero}`}
        >
          <div className="flex flex-col px-1 pt-1 lg:h-full lg:px-2 lg:py-2">
            <p className="type-body text-(--text-hero-muted)">Carregando {month}…</p>
            <span className={`mt-2 h-14 w-4/5 max-w-75 ${onHero}`} />
            <span className={`mt-3 h-4 w-3/5 max-w-52 ${onHero}`} />
            <div className="mt-auto flex gap-6 pt-4">
              <span className={`h-10 w-30 ${onHero}`} />
              <span className={`h-10 w-30 ${onHero}`} />
            </div>
          </div>
        </div>
      )}
      {analytics ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {card}
          {card}
        </div>
      ) : (
        card
      )}
    </div>
  )
}
