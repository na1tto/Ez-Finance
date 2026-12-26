// Volta ao recorte de Análises de onde a pessoa veio.
export function AnalyticsReturn({ busy, pending, back }: { busy: boolean; pending: boolean; back: () => void }) {
  return (
    <div>
      <button
        type="button"
        className="min-h-11 font-bold text-(--text-accent) underline disabled:opacity-60"
        disabled={busy || pending}
        onClick={back}
      >
        Voltar a Análises
      </button>
      {pending ? <p className="type-ui text-(--text-muted)">Resolva a operação antes de voltar a Análises.</p> : null}
    </div>
  )
}
