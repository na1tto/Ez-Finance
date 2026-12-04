import { useState } from 'react'
import { eyebrow, panel, subtitle } from './finance-style'
import { TransactionEditor } from './editor/TransactionEditor'
import { useTransactionEditor } from './editor/useTransactionEditor'
import { CardsWorkspace } from './FinanceOverview'
import { FinanceShell, type FinanceView } from './FinanceShell'
import { MonthlySummary } from './MonthlySummary'
import { useMonthly } from './use-monthly'

type Props = { email?: string; token: string; lifetime: AbortSignal; expire: (token: string) => void; signOut: () => void }

export function FinanceScreen({ email, token, lifetime, expire, signOut }: Props) {
  const monthly = useMonthly(token, lifetime, expire)
  const [view, setView] = useState<FinanceView>('wallet')
  const controller = useTransactionEditor({ token, lifetime, expire, signOut, onSaved: monthly.reload })
  const showEditor = view === 'wallet' || view === 'transactions'

  return <FinanceShell view={view} email={email} busy={Boolean(controller.busy)} select={setView} signOut={() => controller.choose({ action: 'exit' })} editor={showEditor}>
    {view === 'cards' ? <CardsWorkspace openAnalytics={() => setView('analytics')} /> : view === 'settings' ? <section className={`min-w-0 p-5 ${panel}`}>
      <p className={eyebrow}>Preferências</p>
      <h2 className={subtitle}>Minha conta</h2>
      <p className="mt-3 text-sm [overflow-wrap:anywhere]">{email}</p>
      <p className="mt-2 text-sm text-[--muted]">Mais opções de configuração em breve.</p>
      <a className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-[--action]" href="/diagnostico">Diagnóstico local</a>
    </section> : <MonthlySummary monthly={monthly} open={id => controller.choose({ action: 'open', id })} locked={Boolean(controller.busy)} view={view} openCards={() => setView('cards')} />}
    <TransactionEditor visible={showEditor} query={monthly.query} controller={controller} />
  </FinanceShell>
}
