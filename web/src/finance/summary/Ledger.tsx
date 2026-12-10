import type { Category } from '../model/categories'
import type { Item } from '../model/transaction'
import { panel, subtitle } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { ReceiptArt } from '../../ui/ReceiptArt'
import { EntryRow } from './EntryRow'

const formLink = 'inline-flex min-h-11 items-center rounded-xs text-sm font-bold text-(--action-hover)'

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
    <div className={`ledger mt-5 p-4 sm:p-6 ${panel}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ledger-title" tabIndex={-1} className={subtitle}>
            {wallet ? 'Lançamentos do período' : 'Histórico do período'}
          </h2>
          <p className="mt-1 text-sm text-(--muted)">Selecione um lançamento para ver ou editar.</p>
        </div>
        {!wallet ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) px-3 py-2 text-xs font-bold text-(--muted)">
            <Icon name="export" className="size-4" /> Exportação em breve
          </span>
        ) : null}
      </div>
      {items.length ? (
        <>
          <div
            aria-hidden="true"
            className={`mt-4 hidden grid-cols-[minmax(0,1fr)_7rem_9rem] gap-4 px-2 py-3 text-(--muted) lg:grid ${wallet ? 'border-b border-(--line) text-sm font-medium' : 'rounded-lg bg-(--canvas) text-xs font-bold uppercase tracking-wide'}`}
          >
            <span>Descrição</span>
            <span>Data</span>
            <span className="text-right">Valor</span>
          </div>
          <ul className="mt-3 divide-y divide-(--line) border-t border-(--line) lg:mt-0 lg:border-t-0" role="list">
            {items.map(item => (
              <EntryRow key={item.id} item={item} open={open} locked={locked} wallet={wallet} />
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-(--wash) p-4">
          {!category && <ReceiptArt className="h-20 w-26 text-(--action-hover)" />}
          <div>
            <p className="text-sm font-bold">
              {category ? 'Nenhum lançamento para este filtro.' : 'Nenhum lançamento neste mês.'}
            </p>
            {!failed && !category && (
              <>
                <p className="mt-1 text-sm text-(--body-ink)">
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
