import { money, type Monthly } from './finance'
import { FinanceIcon } from './FinanceShell'
import { eyebrow, panel, subtitle } from './finance-style'

export function MonthlyChart({ data, wallet }: { data: Monthly; wallet: boolean }) {
  const firstDay = new Date(`${data.month}-01T00:00:00Z`)
  firstDay.setUTCMonth(firstDay.getUTCMonth() + 1, 0)
  const lastDay = firstDay.getUTCDate()
  const weeks = Array.from({ length: Math.ceil(lastDay / 7) }, () => ({ income: 0, expense: 0 }))
  for (const item of data.items) {
    const day = Number(item.occurredOn.slice(-2))
    const week = weeks[Math.floor((day - 1) / 7)]
    if (week) week[item.kind] += item.amountCents
  }
  const max = Math.max(1, ...weeks.flatMap(week => [week.income, week.expense]))
  return <section className={`min-w-0 p-4 ${wallet ? 'sm:px-5' : 'sm:p-6'} ${panel}`} aria-labelledby="cashflow-title">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>{!wallet ? <p className={eyebrow}>Estatísticas</p> : null}<h2 id="cashflow-title" className={subtitle}>Fluxo de caixa</h2></div>
      <div className={`flex flex-wrap gap-x-4 gap-y-1 text-xs text-(--muted) ${wallet ? 'font-medium' : 'font-bold'}`}>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full bg-(--flow-income)" />Receitas</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`size-2.5 ${wallet ? 'border-2 border-dashed border-(--flow-expense)' : 'rounded-full bg-(--flow-expense)'}`} />Despesas</span>
      </div>
    </div>
    {data.items.length ? <div className={wallet ? 'mt-3' : 'mt-4'}>
      {wallet ? <p className="flex flex-wrap justify-between gap-x-3 text-xs font-medium text-(--muted)">
        <span>Dias do mês</span><span className="tabular-nums">Escala até {money(max)}</span>
      </p> : <p className="text-xs font-bold text-(--muted)">Maior total semanal: {money(max)}</p>}
      <ul className={`mt-2 flex ${wallet ? 'gap-2 tabular-nums' : 'gap-1.5'}`} role="list" aria-label="Movimentação por faixa de dias">
        {weeks.map(({ income, expense }, index) => {
          const range = `${index * 7 + 1}–${Math.min(lastDay, (index + 1) * 7)}`
          return <li key={range} className={`min-w-0 flex-1 text-center text-xs text-(--muted) ${wallet ? 'font-medium' : 'font-bold'}`}>
            <span className="sr-only">Dias {range}: receitas {money(income)}; despesas {money(expense)}.</span>
            <div aria-hidden="true" className={`flex h-24 items-end justify-center gap-1 border-b border-(--line) sm:gap-2 ${wallet ? 'border-t border-dashed' : 'rounded-t-lg bg-(--canvas) sm:h-32'}`}>
              <span style={{ height: `${income / max * 100}%` }} className="w-1/4 max-w-7 rounded-t-sm bg-(--flow-income)" />
              {/* Clip the decorative stroke to the proportional height, even below 1 px. */}
              <span style={{ height: `${expense / max * 100}%` }} className={`w-1/4 max-w-7 ${wallet ? 'relative overflow-hidden' : 'rounded-t-sm bg-(--flow-expense)'}`}>
                {wallet && expense > 0 ? <span className="absolute inset-0 border-2 border-dashed border-(--flow-expense)" /> : null}
              </span>
            </div>
            <span aria-hidden="true" className="mt-2 block">{range}</span>
          </li>
        })}
      </ul>
    </div> : <p className="mt-4 rounded-lg bg-(--canvas) p-4 text-sm text-(--muted)">Sem movimentação para montar o gráfico deste recorte.</p>}
  </section>
}

function CardPreview() {
  return <section className={`min-w-0 p-4 sm:p-6 ${panel}`} aria-labelledby="card-preview-title">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><p className={eyebrow}>Minha carteira</p><h2 id="card-preview-title" className={subtitle}>Meus cartões</h2></div>
      <span className="rounded-full bg-(--wash) px-2.5 py-1 text-xs font-bold text-(--action)">Em breve</span>
    </div>
    <div className="relative mt-4 overflow-hidden rounded-xl bg-(--rail) p-4 text-(--rail-ink)">
      <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-14 size-44 rounded-full border-[20px] border-(--rail-hover)" />
      <div className="relative grid gap-5">
        <div className="flex items-center justify-between gap-2"><b className="tracking-tight text-(--rail-accent)">EZ$</b><FinanceIcon name="cards" /></div>
        <div><p className="text-sm font-bold">Cartão Ez Finance</p><p className="text-xs text-(--rail-muted)">Prévia visual · nenhum cartão conectado</p></div>
      </div>
    </div>
    <dl className="mt-5 divide-y divide-(--line) border-y border-(--line) text-sm">
      {[['Cartão principal', 'Não configurado'], ['Vencimento', 'Não disponível'], ['Limite', 'Não disponível']].map(([term, value]) =>
        <div key={term} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3"><dt className="font-bold">{term}</dt><dd className="text-(--muted)">{value}</dd></div>)}
    </dl>
  </section>
}

export function CardsWorkspace({ openAnalytics }: { openAnalytics: () => void }) {
  return <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
    <CardPreview />
    <section className={`min-w-0 p-4 sm:p-6 ${panel}`} aria-labelledby="card-help-title">
      <p className={eyebrow}>Orientação</p>
      <h2 id="card-help-title" className={subtitle}>Ajuda com cartões</h2>
      <ul role="list" className="mt-4 divide-y divide-(--line) border-y border-(--line) text-sm">
        <li><button type="button" onClick={openAnalytics} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md border-s-2 border-(--action) px-3 text-left font-bold hover:bg-(--wash)">Ver fluxo de caixa<FinanceIcon name="chevron" className="size-4" /></button></li>
        {['Definir cartão principal', 'Acompanhar faturas', 'Consultar limites'].map(item => <li key={item} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3"><span>{item}</span><span className="text-xs font-bold text-(--muted)">Em breve</span></li>)}
      </ul>
    </section>
  </div>
}
