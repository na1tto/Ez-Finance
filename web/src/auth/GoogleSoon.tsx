// Entrada com Google: anunciada, ainda desabilitada.
export function GoogleSoon() {
  return (
    <>
      <div className="auth-or my-2 flex items-center gap-3 type-micro text-(--text-muted)" aria-hidden="true">
        <span className="h-px flex-1 bg-(--border-subtle)" />
        ou
        <span className="h-px flex-1 bg-(--border-subtle)" />
      </div>
      <button
        type="button"
        disabled
        className="flex min-h-11 w-full cursor-not-allowed flex-wrap items-center justify-center gap-x-2 rounded-full bg-(--surface-disabled) px-2 type-ui font-bold text-(--text-muted)"
      >
        <span aria-hidden="true">G</span>
        Continuar com Google
        <span className="type-micro font-normal">em breve</span>
      </button>
    </>
  )
}
