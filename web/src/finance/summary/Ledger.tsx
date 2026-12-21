import type { Category } from '../model/categories'
import type { Item } from '../model/transaction'
import { panel, subtitle } from '../../ui/classes'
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
    <div className={`ledger mt-6 p-4 sm:p-6 ${panel}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ledger-title" tabIndex={-1} className={subtitle}>
            {wallet ? 'Lançamentos do período' : 'Histórico do período'}
          </h2>
          <p className="mt-1 type-ui text-(--text-muted)">Selecione um lançamento para ver ou editar.</p>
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
            className={`mt-4 hidden grid-cols-[minmax(0,1fr)_7rem_9rem] gap-4 px-2 py-3 text-(--text-muted) lg:grid ${wallet ? 'border-b border-(--border-subtle) type-ui font-semibold' : 'rounded-lg bg-(--surface-sunken) type-caps'}`}
          >
            <span>Descrição</span>
            <span>Data</span>
            <span className="text-right">Valor</span>
          </div>
          <ul
            className="mt-3 divide-y divide-(--border-subtle) border-t border-(--border-subtle) lg:mt-0 lg:border-t-0"
            role="list"
          >
            {items.map(item => (
              <EntryRow key={item.id} item={item} open={open} locked={locked} wallet={wallet} />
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
