import { ReceiptArt } from '../../ui/ReceiptArt'

// Lista vazia de Lançamentos. Filtro sem resultado é outra situação: sem ilustração e sem formulário.
export function LedgerEmpty({
  filtered,
  register,
}: {
  filtered: boolean
  /** Ausente quando o dado é de uma leitura anterior. */
  register?: (trigger: HTMLButtonElement) => void
}) {
  if (filtered) return <p className="py-4 type-body font-semibold">Nenhum lançamento para este filtro.</p>
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-(--surface-tint) p-4">
      <ReceiptArt className="h-20 w-26 text-(--text-accent)" />
      <div>
        <p className="type-ui font-bold">Nenhum lançamento neste mês.</p>
        {register ? (
          <>
            <p className="mt-1 type-ui text-(--text-body)">Registre uma receita ou despesa para começar o extrato.</p>
            <button
              type="button"
              aria-haspopup="dialog"
              className="inline-flex min-h-11 items-center rounded-xs type-ui font-bold text-(--text-accent)"
              onClick={event => register(event.currentTarget)}
            >
              Ir para o formulário
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}
