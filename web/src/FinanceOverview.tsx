import { money, type Monthly } from './finance'
import { FinanceIcon } from './FinanceShell'
import { eyebrow, panel, secondary, subtitle } from './finance-style'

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
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 border border-(--flow-expense-stroke) bg-(--flow-expense)" />Despesas</span>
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
              <span style={{ height: `${expense / max * 100}%` }} className="relative w-1/4 max-w-7 overflow-hidden bg-(--flow-expense)">
                {expense > 0 ? <span className="absolute inset-0 border border-(--flow-expense-stroke)" /> : null}
              </span>
            </div>
            <span aria-hidden="true" className="mt-2 block">{range}</span>
          </li>
        })}
      </ul>
      <details className="chart-values mt-2 border-t border-(--line) text-sm">
        <summary className="control-motion flex min-h-11 cursor-pointer items-center justify-between gap-2 py-3 font-bold text-(--action-hover) [&::-webkit-details-marker]:hidden"
          onClick={event => {
            const details = event.currentTarget.closest('details')
            if (details) details.classList.toggle('user-open', !details.open && matchMedia('(prefers-reduced-motion: no-preference)').matches)
          }}>Ver valores do gráfico<FinanceIcon name="chevronDown" className="chart-chevron size-4" /></summary>
        <table className="w-full table-fixed text-right tabular-nums [overflow-wrap:anywhere]" onAnimationEnd={event => {
          if (event.animationName === 'editorial-explanation') event.currentTarget.parentElement?.classList.remove('user-open')
        }}>
          <caption className="sr-only">Valores por faixa de dias</caption>
          <thead><tr className="text-(--muted)"><th className="w-1/4 text-left" scope="col">Dias</th><th scope="col">Receitas</th><th scope="col">Despesas</th></tr></thead>
          <tbody>{weeks.map(({ income, expense }, index) => {
            const first = index * 7 + 1
            return <tr key={first} className="border-b border-(--line)">
              <th className="py-2 text-left" scope="row">{first}–{Math.min(lastDay, first + 6)}</th>
              <td className="py-2 ps-1">{money(income)}</td><td className="py-2 ps-1">{money(expense ? -expense : 0)}</td>
            </tr>
          })}</tbody>
        </table>
      </details>
    </div> : <p className="mt-4 rounded-lg bg-(--wash) p-4 text-sm text-(--muted)">Sem movimentação para montar o gráfico deste recorte.</p>}
  </section>
}

function CardPreview() {
  return <section className={`min-w-0 p-4 sm:p-6 ${panel}`} aria-labelledby="card-preview-title">
    <h2 id="card-preview-title" className={subtitle}>Meus cartões</h2>
    <p className="mt-2 text-sm text-(--body-ink)">Prévia visual</p>
    <div className="balance-surface relative mt-3 flex aspect-[1.6] max-w-[22.5rem] flex-col justify-between gap-3 overflow-hidden rounded-lg p-4 text-(--balance-ink) sm:p-6">
      <div aria-hidden="true" className="pointer-events-none absolute -top-1/2 -right-[14%] aspect-square w-3/4 rounded-full border-[20px] border-(--hover) opacity-10" />
      <div className="relative flex items-center justify-between gap-2"><b className="font-(family-name:--display) text-2xl tracking-tight text-(--balance-accent)">EZ$</b><FinanceIcon name="cards" /></div>
      <div className="relative">
        <p className="font-bold">Cartão Ez Finance</p><p className="text-sm">Nenhum cartão conectado</p>
      </div>
    </div>
  </section>
}

export function CardsWorkspace({ openAnalytics }: { openAnalytics: () => void }) {
  return <div className="grid items-start gap-4 xl:grid-cols-2">
    <CardPreview />
    <section className={`min-w-0 p-4 sm:p-6 ${panel}`} aria-labelledby="card-status-title">
      <h2 id="card-status-title" className={subtitle}>Situação</h2>
      <div className="mt-3 rounded-lg border border-(--line) p-4">
        <dl className="grid gap-2 text-sm text-(--body-ink)">
          {[['Cartão principal', 'Não configurado'], ['Vencimento', 'Não disponível'], ['Limite', 'Não disponível']].map(([term, value]) =>
            <div key={term} className="flex flex-wrap justify-between gap-x-2 gap-y-1 py-1 [overflow-wrap:anywhere]"><dt>{term}</dt><dd className="font-bold">{value}</dd></div>)}
        </dl>
      </div>
      <p className="mt-3 text-sm text-(--body-ink)">Enquanto isso, acompanhe as receitas e despesas em Análises.</p>
      <button type="button" onClick={openAnalytics} className={`mt-3 border-(--action-hover)! ${secondary}`}>Ver fluxo de caixa</button>
    </section>
  </div>
}
