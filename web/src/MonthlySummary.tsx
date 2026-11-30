import { useRef } from 'react'
import { categories, dayLabel, expenseCategories, incomeCategories, money, monthLabel, moveMonth, today, type Category, type Item } from './finance'
import { eyebrow, feedback, field, label, notice, panel, panelEdge, secondary, subtitle, textAction, title } from './finance-style'
import type { useMonthly } from './use-monthly'

const metric = `min-w-0 rounded-2xl p-4 [overflow-wrap:anywhere] ${panelEdge}`
const monthButton = `${secondary} min-w-11 text-xl leading-none`
const formLink = 'inline-flex min-h-11 items-center rounded-lg text-sm font-bold text-[--action]'
const summaryAction = `${textAction} text-sm text-[--action]`

export function MonthlySummary({ monthly, open, locked, formTitle }: {
  monthly: ReturnType<typeof useMonthly>; open: (id: string) => void; locked: boolean; formTitle: string
}) {
  const { query, display } = monthly
  const data = display?.data
  const category = useRef<HTMLSelectElement>(null)
  return <section aria-labelledby="monthly-title" className="min-w-0">
    <header>
      <p className={eyebrow}>Finanças pessoais</p>
      <h1 id="monthly-title" tabIndex={-1} className={title}>Resumo mensal</h1>
      <a className={`mt-1 ${formLink} [@media(min-width:55rem)]:hidden`} href="#expense-title">Ir para {formTitle.toLocaleLowerCase('pt-BR')}</a>
    </header>
    <div className={`my-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] items-start gap-4 p-4 ${panel}`}>
      <div role="group" aria-labelledby="summary-month-label">
        <p id="summary-month-label" className={label}>Mês da consulta</p>
        <div className="mt-1.5 grid max-w-xs grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <button type="button" className={monthButton} aria-label="Mês anterior" disabled={query.month === '0001-01'} onClick={() => monthly.selectMonth(moveMonth(query.month, -1))}>‹</button>
          <span className="text-center text-sm font-bold [overflow-wrap:anywhere]" aria-live="polite">{monthLabel(query.month)}</span>
          <button type="button" className={monthButton} aria-label="Próximo mês" disabled={query.month === '9999-12'} onClick={() => monthly.selectMonth(moveMonth(query.month, 1))}>›</button>
        </div>
        <button type="button" className={summaryAction} onClick={() => monthly.selectMonth(today().slice(0, 7))}>Mês atual</button>
      </div>
      <div>
        <label className={label} htmlFor="summary-category">Categoria do resumo</label>
        <select ref={category} className={field} id="summary-category" value={query.category} onChange={event => monthly.selectCategory(event.target.value as Category | '')}>
          <option value="">Todas as categorias</option>
          <optgroup label="Despesas">{Object.entries(expenseCategories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
          <optgroup label="Receitas">{Object.entries(incomeCategories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
        </select>
      </div>
    </div>
    <div role="status">{monthly.loading ? <p className={`state-box mb-3 ${notice}`}>Carregando resumo…</p> : null}</div>
    {monthly.loading ? <div aria-hidden="true" className={`grid gap-3 p-5 ${panel}`}>
      <span className="h-3 w-24 rounded-full bg-[--wash]" />
      <span className="h-8 w-32 rounded-lg bg-[--wash]" />
    </div> : null}
    {monthly.failed ? <div className={`state-box mb-3 ${feedback}`}>
      <p role="alert">Não foi possível carregar o resumo.</p>
      <button type="button" className={`mt-2 ${secondary}`} onClick={monthly.reload}>Tentar novamente</button>
    </div> : null}
    {data && display ? <div className="report">
      <p className={monthly.failed ? `state-box mb-3 ${notice}` : 'mb-3 text-sm text-[--muted]'}>
        {monthly.failed ? 'Exibindo dados anteriores:' : 'Recorte exibido:'}{' '}
        <strong>{monthLabel(data.month)} · {display.query.category ? categories[display.query.category] : 'Todas as categorias'}</strong>.
      </p>
      <dl className="totals grid grid-cols-2 gap-3 tabular-nums">
        <Metric name="Saldo do período" cents={data.totals.balanceCents} featured />
        <Metric name="Receitas" cents={data.totals.incomeCents} />
        <Metric name="Despesas" cents={data.totals.expenseCents} />
      </dl>
      <div className={`ledger mt-5 p-4 ${panel}`}>
        <h2 className={`${subtitle} px-1`}>Lançamentos</h2>
        {data.items.length ? <ul className="mt-3 divide-y divide-[--line] border-t border-[--line]" role="list">
          {data.items.map(item => <EntryRow key={item.id} item={item} open={open} locked={locked} />)}
        </ul> : <div className="mt-3 rounded-xl bg-[--wash] px-4 pt-3">
          <p className={`text-sm text-[--muted] ${monthly.failed ? 'pb-3' : ''}`}>
            {display.query.category ? 'Nenhum lançamento para este filtro.' : 'Nenhum lançamento neste mês.'}
          </p>
          {!monthly.failed && (display.query.category
            ? <button type="button" className={summaryAction} onClick={() => {
              category.current?.focus()
              monthly.selectCategory('')
            }}>Limpar categoria</button>
            : <a className={formLink} href="#expense-title">Ir para o formulário</a>)}
        </div>}
      </div>
    </div> : null}
  </section>
}

function Metric({ name, cents, featured = false }: { name: string; cents: number; featured?: boolean }) {
  const amount = money(cents)
  const decimal = amount.lastIndexOf(',')
  return <div className={`${metric} ${featured ? 'col-span-full bg-[--wash] sm:p-5' : 'bg-[--paper]'}`}>
    <dt className="text-sm font-bold text-[--muted]">{name}</dt>
    <dd className={`mt-1 font-bold leading-tight ${featured ? 'text-[clamp(1.875rem,1.5rem+1.3vw,2.75rem)] tracking-[-.035em]' : 'text-lg'}`}>
      {amount.slice(0, decimal - 1)}<span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
    </dd>
  </div>
}

function EntryRow({ item, open, locked }: { item: Item; open: (id: string) => void; locked: boolean }) {
  const expense = item.kind === 'expense'
  return <li className="[&:nth-child(n+25)]:[content-visibility:auto] [&:nth-child(n+25)]:[contain-intrinsic-block-size:auto_4.75rem]">
    <button type="button" aria-labelledby={`entry-${item.id}`} aria-describedby={`entry-details-${item.id} entry-amount-${item.id}`}
      disabled={locked} onClick={() => open(item.id)}
      className="flex min-h-11 w-full flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg px-2 py-3 text-left enabled:hover:bg-[--wash] enabled:active:bg-[--hover] disabled:cursor-not-allowed disabled:opacity-[.68]">
      <span className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
        <strong id={`entry-${item.id}`} className="underline decoration-[--control-line] underline-offset-4">{item.description}</strong>
        <span id={`entry-details-${item.id}`} className="mt-1 block text-sm text-[--muted]">
          {expense ? 'Despesa' : 'Receita'} · {categories[item.categoryId]} · <time dateTime={item.occurredOn}>{dayLabel(item.occurredOn)}</time>
        </span>
      </span>
      <span id={`entry-amount-${item.id}`} className="ms-auto whitespace-nowrap text-right font-bold tabular-nums">{money(expense ? -item.amountCents : item.amountCents)}</span>
    </button>
  </li>
}
