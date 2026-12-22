import type { Category } from '../model/categories'
import type { Item } from '../model/transaction'
import { ledgerColumns, panel, subtitle } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { ReceiptArt } from '../../ui/ReceiptArt'
import { EntryRow } from './EntryRow'

const formLink = 'inline-flex min-h-11 items-center rounded-xs type-ui font-bold text-(--text-accent)'

export function Ledger({
  items,
  category,
  wallet,
  failed,
  open,
  locked,
  register,
}: {
  items: Item[]
  category: Category | ''
  wallet: boolean
  failed: boolean
  open: (id: string) => void
  locked: boolean
  register: (trigger: HTMLButtonElement) => void
}) {
  return (
    <div className={`ledger min-w-0 p-4 ${panel}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 id="ledger-title" tabIndex={-1} className={subtitle}>
            {wallet ? 'Lançamentos do período' : 'Histórico do período'}
          </h2>
          {items.length ? (
            <p className="type-ui text-(--text-muted)">
              {items.length === 1 ? '1 lançamento' : `${items.length} lançamentos`}
            </p>
          ) : null}
        </div>
        {!wallet ? (
          <span className="inline-flex items-center gap-2 rounded-lg border border-(--border-subtle) px-3 py-2 type-micro font-bold text-(--text-muted)">
            <Icon name="export" className="size-4" /> Exportação em breve
          </span>
        ) : null}
      </div>
      {items.length ? (
        <>
          <div
            aria-hidden="true"
            className={`mt-2 hidden gap-x-3 border-b border-(--border-panel) px-2 py-2 type-micro font-semibold text-(--text-muted) lg:grid ${ledgerColumns}`}
          >
            <span>Data</span>
            <span>Descrição</span>
            <span>Categoria</span>
            <span className="text-right">Valor</span>
          </div>
          <ul
            className="mt-3 divide-y divide-(--border-subtle) border-t border-(--border-subtle) lg:mt-0 lg:border-t-0"
            role="list"
          >
            {items.map(item => (
              <EntryRow key={item.id} item={item} open={open} locked={locked} />
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-(--surface-tint) p-4">
          {!category && <ReceiptArt className="h-20 w-26 text-(--text-accent)" />}
          <div>
            <p className="type-ui font-bold">
              {category ? 'Nenhum lançamento para este filtro.' : 'Nenhum lançamento neste mês.'}
            </p>
            {!failed && !category && (
              <>
                <p className="mt-1 type-ui text-(--text-body)">
                  Registre uma receita ou despesa para começar o extrato.
                </p>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className={formLink}
                  onClick={event => register(event.currentTarget)}
                >
                  Ir para o formulário
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
