import { useEffect, useRef, useState, type Ref } from 'react'
import { categories, dayLabel, expenseCategories, incomeCategories, money, monthLabel, moveMonth, today, type Category, type Item } from './finance'
import { FinanceIcon } from './FinanceShell'
import { MonthlyChart } from './FinanceOverview'
import { feedback, field, label, notice, panel, panelEdge, ReceiptArt, secondary, subtitle, textAction } from './finance-style'
import type { useMonthly } from './use-monthly'

const metric = `min-w-0 rounded-xl p-4 [overflow-wrap:anywhere] sm:p-5 ${panelEdge}`
const monthButton = `${secondary} min-w-11 text-xl leading-none`
const formLink = 'inline-flex min-h-11 items-center rounded-xs text-sm font-bold text-(--action-hover)'
const summaryAction = `${textAction} text-sm text-(--action-hover)`

export function MonthlySummary({ monthly, open, locked, view, openCards, openCategory, register, report, balanceVisual }: {
  monthly: ReturnType<typeof useMonthly>; open: (id: string) => void; locked: boolean
  view: 'wallet' | 'analytics' | 'transactions'; openCards: () => void
  openCategory: (category: Category) => void
  register: (trigger: HTMLButtonElement) => void
  report: Ref<HTMLDivElement>
  balanceVisual: Ref<HTMLSpanElement>
}) {
  const { query, display } = monthly
  const data = display?.data
  const wallet = view === 'wallet'
  const category = useRef<HTMLSelectElement>(null)
  const scope = useRef<HTMLDivElement>(null)
  const [balanceHelpOpen, setBalanceHelpOpen] = useState(false)
  const retryButton = useRef<HTMLButtonElement>(null)
  const retryFocus = useRef<{ query: typeof query; listener: AbortController } | null>(null)

  useEffect(() => () => {
    retryFocus.current?.listener.abort()
    retryFocus.current = null
  }, [view])

  useEffect(() => {
    const attempt = retryFocus.current
    if (!attempt) return
    const matches = query.month === attempt.query.month && query.category === attempt.query.category && query.revision === attempt.query.revision
    if (matches && monthly.loading && !attempt.listener.signal.aborted) return
    retryFocus.current = null
    const restore = matches && !attempt.listener.signal.aborted
    attempt.listener.abort()
    if (restore) (monthly.failed ? retryButton.current : scope.current)?.focus()
  }, [query, monthly.loading, monthly.failed])

  function retry(trigger: HTMLButtonElement) {
    retryFocus.current?.listener.abort()
    const listener = new AbortController()
    retryFocus.current = { query: { ...query, revision: query.revision + 1 }, listener }
    // A removed button leaves focus on body; moving to another control cancels the handoff.
    document.addEventListener('focusin', event => {
      if (event.target !== trigger && event.target !== document.body) listener.abort()
    }, { signal: listener.signal })
    monthly.reload()
  }
  return <section aria-labelledby="monthly-title" className="min-w-0">
    <div className={`bg-(--wash)! ${wallet
      ? `mb-4 grid items-end gap-x-6 gap-y-2 px-3 pb-3 sm:grid-cols-[minmax(0,19rem)_minmax(0,15rem)] sm:px-4 ${panel}`
      : `mb-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] items-start gap-4 p-4 ${panel}`}`}>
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
    {query.outsideWrite && <p id="outside-write-notice" className="mb-3 rounded-lg border-s-3 border-(--link) bg-(--info-paper) p-3 text-sm text-(--link) [overflow-wrap:anywhere]">{query.outsideWrite}</p>}
    <div role="status">{monthly.loading ? <p className={`state-box mb-3 ${notice}`}>Carregando resumo…</p> : null}</div>
    {monthly.loading ? <div aria-hidden="true" className={`grid gap-3 p-5 ${panel}`}>
      <span className="h-3 w-24 rounded-full bg-(--wash)" />
      <span className="h-8 w-32 rounded-lg bg-(--wash)" />
    </div> : null}
    {monthly.failed ? <div className={`state-box mb-3 ${feedback}`}>
      <p role="alert">{query.afterWrite ? `${query.afterWrite.message} Não foi possível atualizar o resumo.` : 'Não foi possível carregar o resumo.'}</p>
      {query.afterWrite && <p id="refresh-help" className="mt-1">Tentar novamente só atualiza o resumo; não é preciso salvar de novo.</p>}
      <button ref={retryButton} type="button" aria-describedby={query.afterWrite ? 'refresh-help' : undefined} className={`mt-2 text-inherit! ${secondary}`} onClick={event => retry(event.currentTarget)}>Tentar novamente</button>
    </div> : null}
    {data && display ? <div ref={report} className="report">
      <div ref={scope} id="confirmed-scope" tabIndex={-1} className={`state-box mb-3 flex w-fit max-w-full flex-wrap items-center gap-x-3 border-s-3 px-3 py-1.5 text-sm [overflow-wrap:anywhere] ${monthly.failed
        ? 'border-(--error-text) bg-(--error-paper) text-(--error-text)' : 'border-(--action) bg-(--hover)'}`}>
        <p>{monthly.failed ? 'Exibindo dados anteriores:' : 'Recorte exibido:'}{' '}
          <strong>{monthLabel(data.month)} · {display.query.category ? categories[display.query.category] : 'Todas as categorias'}</strong>.</p>
        {!monthly.failed && display.query.category && <button type="button" className={summaryAction} onClick={() => {
          category.current?.focus()
          monthly.selectCategory('')
        }}>Limpar categoria</button>}
      </div>
      {view !== 'transactions' ? <div className={wallet ? 'grid min-w-0 gap-4 md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]' : 'contents'}>
        <div className={wallet ? `min-w-0 p-3 sm:p-4 ${panel}` : 'min-w-0'}>
        <dl className={wallet
          ? 'totals grid min-w-0 grid-cols-2 content-start gap-x-3 gap-y-1 tabular-nums sm:gap-x-4'
          : 'totals grid gap-3 tabular-nums sm:grid-cols-2 lg:grid-cols-[minmax(0,1.35fr)_repeat(2,minmax(0,1fr))]'}>
          <Balance cents={data.totals.balanceCents} wallet={wallet} visual={balanceVisual} />
          <Metric name="Receitas" cents={data.totals.incomeCents} wallet={wallet} />
          <Metric name="Despesas" cents={data.totals.expenseCents} wallet={wallet} />
        </dl>
            <details open={balanceHelpOpen} onToggle={event => setBalanceHelpOpen(event.currentTarget.open)} className="balance-help mt-2 border-t border-(--line) text-sm">
              <summary className="control-motion flex min-h-11 cursor-pointer items-center justify-between gap-2 py-3 font-bold text-(--action-hover) [&::-webkit-details-marker]:hidden"
                onClick={event => {
                  const details = event.currentTarget.closest('details')
                  if (details) details.classList.toggle('user-open', !details.open && matchMedia('(prefers-reduced-motion: no-preference)').matches)
                }}>Como o saldo é calculado?<FinanceIcon name="chevronDown" className="balance-chevron size-4" /></summary>
              <p className="pb-3 text-(--body-ink)" onAnimationEnd={event => {
                if (event.animationName === 'editorial-explanation') event.currentTarget.parentElement?.classList.remove('user-open')
              }}>O saldo é o total de receitas menos o total de despesas do mês e da categoria exibidos. Ao filtrar, só entram os lançamentos desse recorte.</p>
            </details>
        </div>
        <div className={wallet ? 'contents' : 'mt-5 grid items-start gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'}>
          <MonthlyChart data={data} wallet={wallet} />
          {!wallet && <CategoryReading items={data.items} category={display.query.category} openCategory={monthly.failed ? undefined : openCategory} />}
        </div>
      </div> : null}
      {view !== 'analytics' ? <div className={`ledger mt-5 p-4 sm:p-6 ${panel}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 id="ledger-title" tabIndex={-1} className={subtitle}>{wallet ? 'Lançamentos do período' : 'Histórico do período'}</h2><p className="mt-1 text-sm text-(--muted)">Selecione um lançamento para ver ou editar.</p></div>
          {!wallet ? <span className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) px-3 py-2 text-xs font-bold text-(--muted)"><FinanceIcon name="export" className="size-4" /> Exportação em breve</span> : null}
        </div>
        {data.items.length ? <>
          <div aria-hidden="true" className={`mt-4 hidden grid-cols-[minmax(0,1fr)_7rem_9rem] gap-4 px-2 py-3 text-(--muted) lg:grid ${wallet ? 'border-b border-(--line) text-sm font-medium' : 'rounded-lg bg-(--canvas) text-xs font-bold uppercase tracking-wide'}`}>
            <span>Descrição</span><span>Data</span><span className="text-right">Valor</span>
          </div>
          <ul className="mt-3 divide-y divide-(--line) border-t border-(--line) lg:mt-0 lg:border-t-0" role="list">
            {data.items.map(item => <EntryRow key={item.id} item={item} open={open} locked={locked} wallet={wallet} />)}
          </ul>
        </> : <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-(--wash) p-4">
          {!display.query.category && <ReceiptArt className="h-20 w-26 text-(--action-hover)" />}
          <div>
            <p className="text-sm font-bold">{display.query.category ? 'Nenhum lançamento para este filtro.' : 'Nenhum lançamento neste mês.'}</p>
            {!monthly.failed && !display.query.category && <>
              <p className="mt-1 text-sm text-(--body-ink)">Registre uma receita ou despesa para começar o extrato.</p>
              <button type="button" aria-haspopup="dialog" className={formLink} onClick={event => register(event.currentTarget)}>Ir para o formulário</button>
            </>}
          </div>
        </div>}
      </div> : null}
      {wallet ? <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-sm">
        <p className="text-(--muted)">Cartões · Em breve</p>
        <button type="button" className={summaryAction} onClick={openCards}>Ver cartões</button>
      </div> : null}
    </div> : null}
  </section>
}

function CategoryReading({ items, category, openCategory }: { items: Item[]; category: Category | ''; openCategory?: (category: Category) => void }) {
  const totals = new Map<Category, number>()
  for (const item of items) if (category ? item.categoryId === category : item.kind === 'expense') totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + item.amountCents)
  const ranked = [...totals].sort(([a, amountA], [b, amountB]) => amountB - amountA || categories[a].localeCompare(categories[b], 'pt-BR'))
  const featured = ranked.filter(([, total]) => total === ranked[0][1])
  const description = category ? 'Total da categoria neste recorte.' : featured.length > 1 ? 'Há um empate no maior total de despesas.' : 'Maior total de despesas deste recorte.'
  return <section className="min-w-0 rounded-lg border-s-3 border-(--action-hover) bg-(--success-paper) p-4 sm:p-5" aria-labelledby="period-reading-title">
    <h2 id="period-reading-title" tabIndex={-1} className={subtitle}>Leitura do período</h2>
    <p className="mt-1 text-sm text-(--body-ink)">{featured.length ? description : category ? 'Nenhum lançamento para este filtro.' : 'Nenhuma despesa neste recorte.'}</p>
    {featured.length ? <ul className="mt-3 grid gap-2" role="list">{featured.map(([category, total]) => <li key={category} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-(--paper) px-3 py-2">
      <div className="min-w-0"><strong className="block">{categories[category]}</strong><span className="font-bold tabular-nums text-(--action-hover) [overflow-wrap:anywhere]">{money(total)}</span></div>
      {openCategory ? <button id={`category-${category}`} type="button" onClick={() => openCategory(category)} className={summaryAction}>Ver lançamentos de {categories[category]}</button> : null}
    </li>)}</ul> : null}
  </section>
}

function Balance({ cents, wallet, visual }: { cents: number; wallet: boolean; visual: Ref<HTMLSpanElement> }) {
  const sign = cents > 0 ? 'positive' : cents < 0 ? 'negative' : 'zero'
  return <div data-balance={sign} className={`balance-surface grid min-w-0 gap-2 overflow-hidden rounded-lg p-4 text-(--balance-ink) ${wallet ? 'col-span-2 lg:grid-cols-[1fr_auto]' : 'sm:col-span-full lg:col-span-1'}`}>
    <dt className="text-sm font-medium text-(--balance-label)">Saldo do período</dt>
    <dd className={`min-w-0 font-(family-name:--display) text-[clamp(1.8rem,1.375rem+2.4vw,3.25rem)] leading-[1.2] font-bold tracking-[-.048em] [overflow-wrap:anywhere] ${wallet ? 'lg:col-span-2 lg:row-start-2' : ''}`}>
      <span className="sr-only" data-balance-final>{money(cents)}</span>
      <span key={cents} ref={visual} aria-hidden="true">{money(cents)}</span>
    </dd>
    <dd data-balance-sign className={`flex items-center gap-1 text-xs font-semibold text-(--balance-label) ${wallet ? 'lg:col-start-2 lg:row-start-1 lg:justify-self-end' : ''}`}>
      {cents !== 0 && <FinanceIcon name={cents > 0 ? 'arrowUp' : 'arrowDown'} className="size-3.5" />}
      {sign === 'positive' ? 'Positivo' : sign === 'negative' ? 'Negativo' : 'Zerado'}
    </dd>
  </div>
}

function Metric({ name, cents, wallet }: { name: string; cents: number; wallet: boolean }) {
  const amount = money(cents)
  const decimal = amount.lastIndexOf(',')
  const currencyEnd = amount.indexOf('\u00a0')
  if (wallet) return <div className="min-w-0 px-1 py-2 [overflow-wrap:anywhere]">
    <dt className="flex items-center gap-1 text-sm font-medium text-(--muted)">
      <FinanceIcon name={name === 'Receitas' ? 'arrowUp' : 'arrowDown'} className="size-4" />{name}
    </dt>
    <dd className="mt-2 text-base font-bold lg:text-lg/7">
      <span className="whitespace-nowrap">{amount.slice(0, currencyEnd)}</span>{amount[currencyEnd]}<wbr />{amount.slice(currencyEnd + 1, decimal - 1)}<span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
    </dd>
  </div>
  return <div className={`${metric} bg-(--paper)`}>
    <dt className="flex items-center gap-2.5 text-sm font-bold text-(--muted)">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-(--wash) text-(--action)">
        <FinanceIcon name={name === 'Receitas' ? 'arrowUp' : 'arrowDown'} className="size-4" />
      </span>{name}
    </dt>
    <dd className="mt-3 text-2xl font-bold leading-tight">
      {amount.slice(0, decimal - 1)}<span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
    </dd>
  </div>
}

function EntryRow({ item, open, locked, wallet }: { item: Item; open: (id: string) => void; locked: boolean; wallet: boolean }) {
  const expense = item.kind === 'expense'
  return <li className="[&:nth-child(n+25)]:[content-visibility:auto] [&:nth-child(n+25)]:[contain-intrinsic-block-size:auto_4.75rem]">
    <button type="button" aria-labelledby={`entry-${item.id}`} aria-describedby={`entry-details-${item.id} entry-amount-${item.id}`}
      disabled={locked} onClick={() => open(item.id)}
      className="flex min-h-11 w-full flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xs px-2 py-3 text-left enabled:hover:bg-(--wash) enabled:active:bg-(--hover) disabled:cursor-not-allowed disabled:opacity-[.68] lg:grid lg:grid-cols-[minmax(0,1fr)_7rem_9rem]">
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
