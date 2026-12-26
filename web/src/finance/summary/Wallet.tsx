import { useEffect, useRef, type MouseEvent, type Ref } from 'react'
import type { Saved } from '../editor/mutation'
import { monthName, moveMonth } from '../model/dates'
import { money } from '../model/money'
import type { Comparison } from '../useComparison'
import type { useMonthly } from '../useMonthly'
import { useRetryFocus } from '../useRetryFocus'
import { heroAction, info, primary, summaryAction } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { ReceiptArt } from '../../ui/ReceiptArt'
import { CategoryMenu } from './CategoryMenu'
import { CloudArt } from './CloudArt'
import { HeroMessage } from './HeroMessage'
import { Ledger } from './Ledger'
import { LedgerEmpty } from './LedgerEmpty'
import { StaleNotice } from './StaleNotice'
import type { Shares } from './TopExpenses'
import { WalletHero } from './WalletHero'
import { WalletLoading } from './WalletLoading'

export type OpenForm = (trigger: HTMLButtonElement) => void

const onlyReads = 'Tentar de novo só atualiza a tela; não é preciso salvar outra vez.'

export function Wallet({
  monthly,
  open,
  locked,
  comparison,
  saved,
  register,
  importStatement,
  report,
  balanceVisual,
}: {
  monthly: ReturnType<typeof useMonthly>
  open: (id: string) => void
  locked: boolean
  comparison: Comparison | null | undefined
  /** Último lançamento gravado, para levar o foco à linha dele. */
  saved: Saved | null
  register: OpenForm
  importStatement: OpenForm
  report: Ref<HTMLDivElement>
  balanceVisual: Ref<HTMLSpanElement>
}) {
  const { query, display, loading, failed } = monthly
  const scope = useRef<HTMLElement>(null)
  const retryButton = useRef<HTMLButtonElement>(null)
  const retry = useRetryFocus({ reading: monthly, view: 'wallet', retryButton, scope })
  // Vive aqui, e não no bloco lilás, para as barras crescerem do valor de antes da leitura.
  const shares = useRef<Shares>(new Map())
  const month = monthName(query.month)
  const wrote = query.afterWrite?.message
  const empty = display?.whole.items.length === 0
  const outside = query.outsideWrite ? (
    <p id="outside-write-notice" className={`my-2 ${info}`}>
      {query.outsideWrite}
    </p>
  ) : null

  // Os botões do mês vazio somem na releitura que vem depois de salvar. Quem abriu o formulário por eles segue para
  // a linha nova ou, sem ela, para o título da lista, a menos que já tenha ido para outro lugar.
  const emptyTrigger = useRef<HTMLButtonElement>(null)
  const openFromEmpty = (openForm: OpenForm) => (event: MouseEvent<HTMLButtonElement>) => {
    emptyTrigger.current = event.currentTarget
    openForm(event.currentTarget)
  }
  useEffect(() => {
    if (loading || !emptyTrigger.current || emptyTrigger.current.isConnected) return
    emptyTrigger.current = null
    // Sem o botão de origem, o formulário devolve o foco ao título da página.
    const active = document.activeElement
    if (active !== document.body && active?.id !== 'monthly-title') return
    const row = saved?.highlightId && document.getElementById(`entry-${saved.highlightId}`)?.closest('button')
    if (failed) retryButton.current?.focus()
    else if (row) row.focus({ preventScroll: true })
    else (document.getElementById('ledger-title') ?? scope.current)?.focus()
  }, [loading, failed, display, saved])

  // O botão some ao limpar: o foco passa antes para o filtro.
  function clear() {
    document.getElementById('wallet-category')?.focus({ preventScroll: true })
    monthly.selectCategory('')
  }

  return (
    <section aria-labelledby="monthly-title" className="min-w-0">
      <p role="status" className="sr-only">
        {loading ? `Carregando ${month}…` : ''}
      </p>
      {display && !empty ? null : outside}
      {loading ? <WalletLoading month={month} /> : null}
      {failed && !display ? (
        <HeroMessage
          alert
          title={wrote ? `${wrote} Não deu para atualizar a tela` : `Não deu para carregar ${month}`}
          art={<CloudArt className="w-full" />}
          actions={
            <button
              ref={retryButton}
              type="button"
              className={`px-6! ${primary}`}
              onClick={event => retry(event.currentTarget)}
            >
              Tentar de novo
            </button>
          }
        >
          <p>{wrote ? onlyReads : 'Seus lançamentos continuam salvos. Confira a internet e tente de novo.'}</p>
        </HeroMessage>
      ) : null}
      {display ? (
        <div ref={report} className="report">
          {failed ? (
            <StaleNotice
              title={
                wrote
                  ? `${wrote} Não deu para atualizar a tela`
                  : display.query.month === query.month
                    ? 'Não deu para atualizar agora'
                    : `Não deu para carregar ${month}`
              }
              detail={`${wrote ? `${onlyReads} ` : ''}Esta é a última versão de ${monthName(display.query.month)} que chegou.`}
              button={retryButton}
              retry={retry}
            />
          ) : null}
          {empty ? (
            <HeroMessage
              scope={scope}
              id="confirmed-scope"
              title={`Nada em ${monthName(display.query.month)} ainda`}
              art={<ReceiptArt className="w-full" />}
              actions={
                failed ? null : (
                  <>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      className={`inline-flex items-center justify-center gap-2 px-4! ${primary}`}
                      onClick={openFromEmpty(register)}
                    >
                      <Icon name="plus" className="size-4" />
                      Registrar lançamento
                    </button>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      className={heroAction}
                      onClick={openFromEmpty(importStatement)}
                    >
                      Importar extrato
                    </button>
                  </>
                )
              }
            >
              <p>Registre o primeiro lançamento do mês.</p>
              <p
                data-comparison={comparison === null ? undefined : comparison ? 'ready' : 'pending'}
                className="min-h-[1lh] max-[24rem]:min-h-[2lh]"
              >
                {comparison?.previousExpenseCents
                  ? `Em ${monthName(moveMonth(display.query.month, -1))}, saíram ${money(comparison.previousExpenseCents)}.`
                  : null}
              </p>
            </HeroMessage>
          ) : (
            <div className="grid gap-4">
              <WalletHero
                scope={scope}
                visual={balanceVisual}
                data={display.whole}
                comparison={comparison}
                category={display.query.category}
                select={monthly.selectCategory}
                shares={shares}
              />
              <Ledger
                title="Lançamentos"
                actions={
                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                    {display.query.category ? (
                      <button type="button" className={summaryAction} onClick={clear}>
                        Limpar
                      </button>
                    ) : null}
                    <CategoryMenu category={display.query.category} select={monthly.selectCategory} />
                  </div>
                }
                notice={outside}
                items={display.data.items}
                empty={<LedgerEmpty filtered />}
                stale={failed}
                open={open}
                locked={locked}
              />
            </div>
          )}
        </div>
      ) : null}
    </section>
  )
}
