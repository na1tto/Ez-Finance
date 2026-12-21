import { Icon } from '../../ui/Icon'

// Explicação expansível do cálculo do saldo. O estado aberto fica com quem renderiza,
// para sobreviver às trocas de recorte que remontam o painel.
export function BalanceHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <details
      open={open}
      onToggle={event => onOpenChange(event.currentTarget.open)}
      className="balance-help mt-2 border-t border-(--border-subtle) type-ui"
    >
      <summary
        className="control-motion flex min-h-11 cursor-pointer items-center justify-between gap-2 py-3 font-bold text-(--text-accent) [&::-webkit-details-marker]:hidden"
        onClick={event => {
          const details = event.currentTarget.closest('details')
          if (details)
            details.classList.toggle(
              'user-open',
              !details.open && matchMedia('(prefers-reduced-motion: no-preference)').matches,
            )
        }}
      >
        Como o saldo é calculado?
        <Icon name="chevronDown" className="balance-chevron size-4" />
      </summary>
      <p
        className="pb-3 text-(--text-body)"
        onAnimationEnd={event => {
          if (event.animationName === 'editorial-explanation')
            event.currentTarget.parentElement?.classList.remove('user-open')
        }}
      >
        O saldo é o total de receitas menos o total de despesas do mês e da categoria exibidos. Ao filtrar, só entram os
        lançamentos desse recorte.
      </p>
    </details>
  )
}
