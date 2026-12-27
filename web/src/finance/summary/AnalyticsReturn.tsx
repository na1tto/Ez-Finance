import { Icon } from '../../ui/Icon'

// Volta ao recorte de Análises de onde a pessoa veio. O aviso de operação pendente fica ao lado, na altura do botão.
export function AnalyticsReturn({ busy, pending, back }: { busy: boolean; pending: boolean; back: () => void }) {
  return (
    <div className="mb-1 flex min-h-11 items-center gap-2">
      <button
        type="button"
        aria-describedby={pending ? 'analytics-return-help' : undefined}
        className="control-motion inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full ps-2 pe-4 type-ui font-bold text-(--text-accent) enabled:hover:bg-(--surface-raised) disabled:opacity-60 lg:-ms-2"
        disabled={busy || pending}
        onClick={back}
      >
        <Icon name="chevronLeft" className="size-4" />
        Voltar para Análises
      </button>
      {pending ? (
        <p id="analytics-return-help" className="type-micro text-(--text-muted)">
          Resolva a operação primeiro.
        </p>
      ) : null}
    </div>
  )
}
