import { panel, secondary, subtitle } from '../../ui/classes'
import { CardPreview } from './CardPreview'

export function CardsWorkspace({ openAnalytics }: { openAnalytics: () => void }) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <CardPreview />
      <section className={`min-w-0 p-4 sm:p-6 ${panel}`} aria-labelledby="card-status-title">
        <h2 id="card-status-title" className={subtitle}>
          Situação
        </h2>
        <div className="mt-3 rounded-lg border border-(--border-subtle) p-4">
          <dl className="grid gap-2 type-ui text-(--text-body)">
            {[
              ['Cartão principal', 'Não configurado'],
              ['Vencimento', 'Não disponível'],
              ['Limite', 'Não disponível'],
            ].map(([term, value]) => (
              <div key={term} className="flex flex-wrap justify-between gap-x-2 gap-y-1 py-1 [overflow-wrap:anywhere]">
                <dt>{term}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="mt-3 type-ui text-(--text-body)">Enquanto isso, acompanhe as receitas e despesas em Análises.</p>
        <button type="button" onClick={openAnalytics} className={`mt-3 border-(--border-accent)! ${secondary}`}>
          Ver fluxo de caixa
        </button>
      </section>
    </div>
  )
}
