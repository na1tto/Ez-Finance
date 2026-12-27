import { useEffect, useRef, type MouseEvent, type ReactNode, type Ref, type RefObject } from 'react'
import type { Saved } from '../editor/mutation'
import { monthName, moveMonth } from '../model/dates'
import { money } from '../model/money'
import type { Comparison } from '../useComparison'
import type { useMonthly } from '../useMonthly'
import { useRetryFocus } from '../useRetryFocus'
import { heroAction, info, primary } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { ReceiptArt } from '../../ui/ReceiptArt'
import { CloudArt } from './CloudArt'
import { HeroMessage } from './HeroMessage'
import { MonthLoading } from './MonthLoading'
import { StaleNotice } from './StaleNotice'

export type OpenForm = (trigger: HTMLButtonElement) => void
type Display = NonNullable<ReturnType<typeof useMonthly>['display']>

/** O que a Carteira e Lançamentos recebem de FinanceScreen para mostrar um mês. */
export type MonthScreen = {
  monthly: ReturnType<typeof useMonthly>
  open: (id: string) => void
  locked: boolean
  comparison: Comparison | null | undefined
  /** Último lançamento gravado, para levar o foco à linha dele. */
  saved: Saved | null
  register: OpenForm
  importStatement: OpenForm
  report: Ref<HTMLDivElement>
}

const onlyReads = 'Tentar de novo só atualiza a tela; não é preciso salvar outra vez.'

// O botão "Limpar" some ao limpar: o foco passa antes para o filtro.
export function clearCategory(monthly: MonthScreen['monthly']) {
  document.getElementById('wallet-category')?.focus({ preventScroll: true })
  monthly.selectCategory('')
}

// As situações de um mês: carregando, vazio, falha e dado anterior. Com lançamentos, quem desenha é a tela.
export function MonthReport({
  view,
  monthly,
  comparison,
  saved,
  register,
  importStatement,
  report,
  lowHero = false,
  children,
}: Omit<MonthScreen, 'open' | 'locked'> & {
  view: 'wallet' | 'transactions'
  /** O bloco lilás da tela é uma faixa baixa: o de carregar também. */
  lowHero?: boolean
  children: (parts: {
    display: Display
    /** Recebe o foco depois de tentar de novo. */
    scope: RefObject<HTMLElement | null>
    /** Aviso de lançamento salvo fora do recorte, para dentro da lista. */
    notice: ReactNode
    /** Abre um formulário a partir de um botão que some na releitura. */
    openFrom: (openForm: OpenForm) => (event: MouseEvent<HTMLButtonElement>) => void
  }) => ReactNode
}) {
  const { query, display, loading, failed } = monthly
  const scope = useRef<HTMLElement>(null)
  const retryButton = useRef<HTMLButtonElement>(null)
  const retry = useRetryFocus({ reading: monthly, view, retryButton, scope })
  const month = monthName(query.month)
  const wrote = query.afterWrite?.message
  const empty = display?.whole.items.length === 0
  const outside = query.outsideWrite ? (
    <p id="outside-write-notice" className={`my-2 ${info}`}>
      {query.outsideWrite}
    </p>
  ) : null

  // Os botões do relatório somem na releitura que vem depois de salvar. Quem abriu o formulário por eles segue para
  // a linha nova ou, sem ela, para o título da lista, a menos que já tenha ido para outro lugar.
  const reportTrigger = useRef<HTMLButtonElement>(null)
  const openFrom = (openForm: OpenForm) => (event: MouseEvent<HTMLButtonElement>) => {
    reportTrigger.current = event.currentTarget
    openForm(event.currentTarget)
  }
  useEffect(() => {
    if (loading || !reportTrigger.current || reportTrigger.current.isConnected) return
    reportTrigger.current = null
    // Sem o botão de origem, o formulário devolve o foco ao título da página.
    const active = document.activeElement
    if (active !== document.body && active?.id !== 'monthly-title') return
    const row = saved?.highlightId && document.getElementById(`entry-${saved.highlightId}`)?.closest('button')
    if (failed) retryButton.current?.focus()
    else if (row) row.focus({ preventScroll: true })
    else (document.getElementById('ledger-title') ?? scope.current)?.focus()
  }, [loading, failed, display, saved])

  return (
    <section aria-labelledby="monthly-title" className="min-w-0">
      <p role="status" className="sr-only">
        {loading ? `Carregando ${month}…` : ''}
      </p>
      {display && !empty ? null : outside}
      {loading ? <MonthLoading month={month} low={lowHero} /> : null}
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
                      onClick={openFrom(register)}
                    >
                      <Icon name="plus" className="size-4" />
                      Registrar lançamento
                    </button>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      className={heroAction}
                      onClick={openFrom(importStatement)}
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
            children({ display, scope, notice: outside, openFrom })
          )}
        </div>
      ) : null}
    </section>
  )
}
