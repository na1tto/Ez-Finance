import { categories, dayLabel, expenseCategories, incomeCategories, money, monthLabel, moveMonth, today, type Category } from './finance'
import { eyebrow, feedback, field, label, notice, panel, secondary, subtitle, textAction, title } from './finance-style'
import type { useMonthly } from './use-monthly'

const tile = 'rounded-2xl border border-[--line] bg-[--paper] px-4 py-3.5 [overflow-wrap:anywhere]'
const metricLabel = 'text-sm font-bold text-[--muted]'
const monthButton = `${secondary} min-w-11 text-xl leading-none`

export function MonthlySummary({ monthly, open, locked, formTitle }: {
  monthly: ReturnType<typeof useMonthly>; open: (id: string) => void; locked: boolean; formTitle: string
}) {
  const { query, display } = monthly
  const data = display?.data
  return <section aria-labelledby="monthly-title" className="min-w-0">
    <p className={eyebrow}>Finanças pessoais</p>
    <h1 id="monthly-title" tabIndex={-1} className={title}>Resumo mensal</h1>
    <a className="mt-1 inline-flex min-h-11 items-center text-sm font-bold [@media(min-width:55rem)]:hidden" href="#expense-title">Ir para {formTitle.toLocaleLowerCase('pt-BR')}</a>
    <div className="my-5 grid gap-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Mês da consulta">
        <button type="button" className={monthButton} aria-label="Mês anterior" disabled={query.month === '0001-01'} onClick={() => monthly.selectMonth(moveMonth(query.month, -1))}>‹</button>
        <span className="min-w-[min(9rem,100%)] text-center font-bold" aria-live="polite">{monthLabel(query.month)}</span>
        <button type="button" className={monthButton} aria-label="Próximo mês" disabled={query.month === '9999-12'} onClick={() => monthly.selectMonth(moveMonth(query.month, 1))}>›</button>
        <button type="button" className={textAction} onClick={() => monthly.selectMonth(today().slice(0, 7))}>Mês atual</button>
      </div>
      <div className="[@media(min-width:55rem)]:max-w-xs">
        <label className={label} htmlFor="summary-category">Categoria do resumo</label>
        <select className={field} id="summary-category" value={query.category} onChange={event => monthly.selectCategory(event.target.value as Category | '')}>
          <option value="">Todas as categorias</option>
          <optgroup label="Despesas">{Object.entries(expenseCategories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
          <optgroup label="Receitas">{Object.entries(incomeCategories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
        </select>
      </div>
    </div>
    <div role="status">{monthly.loading ? <p className={`state-box mb-3 ${notice}`}>Carregando resumo…</p> : null}</div>
    {monthly.failed ? <div className={`state-box mb-3 ${feedback}`}>
      <p role="alert">Não foi possível carregar o resumo.</p>
      <button type="button" className={`mt-2 ${secondary}`} onClick={monthly.reload}>Tentar novamente</button>
    </div> : null}
    {data && display ? <div className="report">
      {monthly.failed ? <p className={`state-box mb-3 ${notice}`}>Exibindo dados anteriores: {monthLabel(data.month)} · {display.query.category ? categories[display.query.category] : 'Todas as categorias'}.</p> : null}
      <dl className="totals mb-4 grid grid-cols-2 gap-3 tabular-nums">
        <div className="col-span-full rounded-2xl border border-[--line] bg-[--wash] p-5 [overflow-wrap:anywhere]">
          <dt className={metricLabel}>Saldo do período</dt><dd className="text-[clamp(1.875rem,1.5rem+1.3vw,2.75rem)] font-bold leading-tight tracking-[-.035em]">{money(data.totals.balanceCents)}</dd>
        </div>
        <div className={tile}><dt className={metricLabel}>Receitas</dt><dd className="text-lg font-bold">{money(data.totals.incomeCents)}</dd></div>
        <div className={tile}><dt className={metricLabel}>Despesas</dt><dd className="text-lg font-bold">{money(data.totals.expenseCents)}</dd></div>
      </dl>
      <div className={`ledger p-5 ${panel}`}>
        <h2 className={subtitle}>Lançamentos</h2>
        {data.items.length ? <ul className="mt-3" role="list">{data.items.map(item => <li key={item.id} className="border-t border-[--line] [&:nth-child(n+25)]:[content-visibility:auto] [&:nth-child(n+25)]:[contain-intrinsic-block-size:auto_4.75rem]">
          <button type="button" aria-labelledby={`entry-${item.id}`} aria-describedby={`entry-details-${item.id}`} disabled={locked} onClick={() => open(item.id)}
            className="flex min-h-11 w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg px-2 py-3 text-left [overflow-wrap:anywhere] enabled:hover:bg-[--wash] enabled:active:bg-[--hover] disabled:cursor-not-allowed disabled:opacity-[.68]">
            <span className="min-w-0">
              <strong id={`entry-${item.id}`} className="underline decoration-[--control-line] underline-offset-4">{item.description}</strong>
              <span id={`entry-details-${item.id}`} className={`block text-sm ${item.kind === 'income' ? 'text-[--muted]' : ''}`}>
                {item.kind === 'expense' ? 'Despesa' : 'Receita'} · {categories[item.categoryId]} · <time dateTime={item.occurredOn}>{dayLabel(item.occurredOn)}</time>
              </span>
            </span>
            <span className="min-w-0 font-bold tabular-nums">{money(item.kind === 'expense' ? -item.amountCents : item.amountCents)}</span>
          </button>
        </li>)}</ul> : <p className="mt-3.5 text-sm text-[--muted]">{display.query.category ? 'Nenhum lançamento para este filtro.' : 'Nenhum lançamento neste mês.'}</p>}
      </div>
    </div> : null}
  </section>
}
