import { useRef } from 'react'
import { categories, dayLabel, expenseCategories, incomeCategories, money, monthLabel, moveMonth, today, type Category, type Item } from './finance'
import { FinanceIcon } from './FinanceShell'
import { MonthlyChart } from './FinanceOverview'
import { feedback, field, label, notice, panel, panelEdge, secondary, subtitle, textAction } from './finance-style'
import type { useMonthly } from './use-monthly'

const metric = `min-w-0 rounded-xl p-4 [overflow-wrap:anywhere] sm:p-5 ${panelEdge}`
const monthButton = `${secondary} min-w-11 text-xl leading-none`
const formLink = 'inline-flex min-h-11 items-center rounded-lg text-sm font-bold text-(--action)'
const summaryAction = `${textAction} text-sm text-(--action)`

export function MonthlySummary({ monthly, open, locked, view, openCards }: {
  monthly: ReturnType<typeof useMonthly>; open: (id: string) => void; locked: boolean
  view: 'wallet' | 'analytics' | 'transactions'; openCards: () => void
}) {
  const { query, display } = monthly
  const data = display?.data
  const wallet = view === 'wallet'
  const category = useRef<HTMLSelectElement>(null)
  return <section aria-labelledby="monthly-title" className="min-w-0">
    <div className={wallet
      ? `mb-4 grid items-end gap-x-6 gap-y-2 px-3 pb-3 sm:grid-cols-[minmax(0,19rem)_minmax(0,15rem)] sm:px-4 ${panel}`
      : `mb-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] items-start gap-4 p-4 ${panel}`}>
      <div role="group" aria-labelledby="summary-month-label">
        <div className={wallet ? 'flex items-center justify-between gap-2' : 'contents'}>
          <p id="summary-month-label" className={label}>Mês da consulta</p>
          {wallet ? <button type="button" className={summaryAction} onClick={() => monthly.selectMonth(today().slice(0, 7))}>Mês atual</button> : null}
        </div>
        <div className={`grid max-w-xs grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 ${wallet ? '' : 'mt-1.5'}`}>
          <button type="button" className={monthButton} aria-label="Mês anterior" disabled={query.month === '0001-01'} onClick={() => monthly.selectMonth(moveMonth(query.month, -1))}>‹</button>
          <span className="text-center text-sm font-bold [overflow-wrap:anywhere]" aria-live="polite">{monthLabel(query.month)}</span>
          <button type="button" className={monthButton} aria-label="Próximo mês" disabled={query.month === '9999-12'} onClick={() => monthly.selectMonth(moveMonth(query.month, 1))}>›</button>
        </div>
        {!wallet ? <button type="button" className={summaryAction} onClick={() => monthly.selectMonth(today().slice(0, 7))}>Mês atual</button> : null}
      </div>
      <div>
        <div className={wallet ? 'flex flex-wrap items-center justify-between gap-x-2' : 'contents'}>
          <label className={label} htmlFor="summary-category">Categoria do resumo</label>
          {wallet ? <button type="button" className={summaryAction} onClick={openCards}>Ver cartões</button> : null}
        </div>
        <select ref={category} className={field} id="summary-category" value={query.category} onChange={event => monthly.selectCategory(event.target.value as Category | '')}>
          <option value="">Todas as categorias</option>
          <optgroup label="Despesas">{Object.entries(expenseCategories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
          <optgroup label="Receitas">{Object.entries(incomeCategories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
        </select>
      </div>
    </div>
    <div role="status">{monthly.loading ? <p className={`state-box mb-3 ${notice}`}>Carregando resumo…</p> : null}</div>
    {monthly.loading ? <div aria-hidden="true" className={`grid gap-3 p-5 ${panel}`}>
      <span className="h-3 w-24 rounded-full bg-(--wash)" />
      <span className="h-8 w-32 rounded-lg bg-(--wash)" />
    </div> : null}
    {monthly.failed ? <div className={`state-box mb-3 ${feedback}`}>
      <p role="alert">Não foi possível carregar o resumo.</p>
      <button type="button" className={`mt-2 ${secondary}`} onClick={monthly.reload}>Tentar novamente</button>
    </div> : null}
    {data && display ? <div className="report">
      {!wallet || monthly.failed ? <p className={monthly.failed ? `state-box mb-3 ${notice}` : 'mb-3 text-sm text-(--muted)'}>
        {monthly.failed ? 'Exibindo dados anteriores:' : 'Recorte exibido:'}{' '}
        <strong>{monthLabel(data.month)} · {display.query.category ? categories[display.query.category] : 'Todas as categorias'}</strong>.
      </p> : null}
      {view !== 'transactions' ? <div className={wallet ? 'grid min-w-0 gap-4 md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]' : 'contents'}>
        <dl className={wallet
          ? `totals grid min-w-0 grid-cols-2 content-start gap-x-3 gap-y-1 p-3 tabular-nums sm:gap-x-4 sm:p-4 ${panel}`
          : 'totals grid gap-3 tabular-nums sm:grid-cols-2 lg:grid-cols-[minmax(0,1.35fr)_repeat(2,minmax(0,1fr))]'}>
          <Metric name="Saldo do período" cents={data.totals.balanceCents} featured wallet={wallet} />
          <Metric name="Receitas" cents={data.totals.incomeCents} wallet={wallet} />
          <Metric name="Despesas" cents={data.totals.expenseCents} wallet={wallet} />
        </dl>
        <div className={wallet ? 'contents' : 'mt-5 grid gap-4'}><MonthlyChart data={data} wallet={wallet} /></div>
      </div> : null}
      {view !== 'analytics' ? <div className={`ledger mt-5 p-4 sm:p-6 ${panel}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className={subtitle}>{wallet ? 'Lançamentos do período' : 'Histórico do período'}</h2><p className="mt-1 text-sm text-(--muted)">Selecione um lançamento para ver ou editar.</p></div>
          {!wallet ? <span className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) px-3 py-2 text-xs font-bold text-(--muted)"><FinanceIcon name="export" className="size-4" /> Exportação em breve</span> : null}
        </div>
        {data.items.length ? <>
          <div aria-hidden="true" className={`mt-4 hidden grid-cols-[minmax(0,1fr)_7rem_9rem] gap-4 px-2 py-3 text-(--muted) lg:grid ${wallet ? 'border-b border-(--line) text-sm font-medium' : 'rounded-lg bg-(--canvas) text-xs font-bold uppercase tracking-wide'}`}>
            <span>Descrição</span><span>Data</span><span className="text-right">Valor</span>
          </div>
          <ul className="mt-3 divide-y divide-(--line) border-t border-(--line) lg:mt-0 lg:border-t-0" role="list">
            {data.items.map(item => <EntryRow key={item.id} item={item} open={open} locked={locked} wallet={wallet} />)}
          </ul>
        </> : <div className="mt-3 rounded-xl bg-(--wash) px-4 pt-3">
          <p className={`text-sm text-(--muted) ${monthly.failed ? 'pb-3' : ''}`}>
            {display.query.category ? 'Nenhum lançamento para este filtro.' : 'Nenhum lançamento neste mês.'}
          </p>
          {!monthly.failed && (display.query.category
            ? <button type="button" className={summaryAction} onClick={() => {
              category.current?.focus()
              monthly.selectCategory('')
            }}>Limpar categoria</button>
            : <a className={formLink} href="#expense-title">Ir para o formulário</a>)}
        </div>}
      </div> : null}
      {wallet ? <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-sm">
        <p className="text-(--muted)">Cartões · Em breve</p>
        <button type="button" className={summaryAction} onClick={openCards}>Ver cartões</button>
      </div> : null}
    </div> : null}
  </section>
}

function Metric({ name, cents, featured = false, wallet }: { name: string; cents: number; featured?: boolean; wallet: boolean }) {
  const amount = money(cents)
  const decimal = amount.lastIndexOf(',')
  const currencyEnd = amount.indexOf('\u00a0')
  if (wallet) return <div className={featured
    ? 'col-span-2 min-w-0 rounded-xl bg-(--balance) p-5 text-(--balance-ink) [overflow-wrap:anywhere]'
    : 'min-w-0 px-1 py-2 [overflow-wrap:anywhere]'}>
    <dt className={`flex items-center gap-1 text-sm font-medium ${featured ? 'text-(--balance-accent)' : 'text-(--muted)'}`}>
      {!featured ? <FinanceIcon name={name === 'Receitas' ? 'arrowUp' : 'arrowDown'} className="size-4" /> : null}{name}
    </dt>
    <dd className={`mt-2 font-semibold leading-tight ${featured ? 'text-[clamp(1.875rem,1.4rem+1.6vw,3rem)] tracking-tight' : 'text-base lg:text-lg/7'}`}>
      <span className="whitespace-nowrap">{amount.slice(0, currencyEnd)}</span>{amount[currencyEnd]}<wbr />{amount.slice(currencyEnd + 1, decimal - 1)}<span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
    </dd>
  </div>
  return <div className={`${metric} ${featured ? 'border-transparent bg-(--rail) text-(--rail-ink) sm:col-span-full lg:col-span-1' : 'bg-(--paper)'}`}>
    <dt className={`flex items-center gap-2.5 text-sm font-bold ${featured ? 'text-(--rail-muted)' : 'text-(--muted)'}`}>
      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${featured ? 'bg-(--rail-hover) text-(--rail-accent)' : 'bg-(--wash) text-(--action)'}`}>
        <FinanceIcon name={featured ? 'wallet' : name === 'Receitas' ? 'arrowUp' : 'arrowDown'} className="size-4" />
      </span>{name}
    </dt>
    <dd className={`mt-3 font-bold leading-tight ${featured ? 'text-[clamp(1.875rem,1.5rem+1.3vw,2.75rem)] tracking-[-.035em]' : 'text-2xl'}`}>
      {amount.slice(0, decimal - 1)}<span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
    </dd>
  </div>
}

function EntryRow({ item, open, locked, wallet }: { item: Item; open: (id: string) => void; locked: boolean; wallet: boolean }) {
  const expense = item.kind === 'expense'
  return <li className="[&:nth-child(n+25)]:[content-visibility:auto] [&:nth-child(n+25)]:[contain-intrinsic-block-size:auto_4.75rem]">
    <button type="button" aria-labelledby={`entry-${item.id}`} aria-describedby={`entry-details-${item.id} entry-amount-${item.id}`}
      disabled={locked} onClick={() => open(item.id)}
      className="flex min-h-11 w-full flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg px-2 py-3 text-left enabled:hover:bg-(--wash) enabled:active:bg-(--hover) disabled:cursor-not-allowed disabled:opacity-[.68] lg:grid lg:grid-cols-[minmax(0,1fr)_7rem_9rem]">
      <span className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
        <strong id={`entry-${item.id}`} className={`underline decoration-(--control-line) underline-offset-4 ${wallet ? 'font-semibold' : ''}`}>{item.description}</strong>
        <span id={`entry-details-${item.id}`} className="mt-1 block text-sm text-(--muted)">
          {expense ? 'Despesa' : 'Receita'} · {categories[item.categoryId]} <span className="lg:sr-only">· <time dateTime={item.occurredOn}>{dayLabel(item.occurredOn)}</time></span>
        </span>
      </span>
      <time aria-hidden="true" dateTime={item.occurredOn} className="hidden text-sm text-(--muted) lg:block">{dayLabel(item.occurredOn)}</time>
      <span id={`entry-amount-${item.id}`} className={`ms-auto whitespace-nowrap text-right tabular-nums ${wallet ? 'font-semibold' : 'font-bold'}`}>{money(expense ? -item.amountCents : item.amountCents)}</span>
    </button>
  </li>
}
