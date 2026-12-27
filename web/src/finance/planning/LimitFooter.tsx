import { primary, secondary } from '../../ui/classes'
import type { useLimitEditor } from './useLimitEditor'

// Rodapé fixo do painel. O erro da operação cresce para cima, por cima da folga do formulário, sem mover nada.
export function LimitFooter({
  form,
  busy,
  error,
  remove,
}: {
  /** Formulário que o botão de salvar envia. */
  form: string
  busy: ReturnType<typeof useLimitEditor>['busy']
  error: string | undefined
  /** Ausente quando a categoria não tem limite salvo. */
  remove: (() => void) | undefined
}) {
  const action = 'min-h-12.5! short:min-h-11!'
  const sending = busy !== ''
  return (
    <div className="relative h-20 shrink-0 short:h-16">
      <div className="absolute inset-x-0 bottom-0 grid min-h-full content-center gap-2 border-t border-(--border-subtle) bg-(--surface-raised) px-4 py-3 short:py-2 sm:px-6">
        {error ? (
          <p className="footer-turn type-ui text-(--text-danger)" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          {remove ? (
            // A largura já conta com "Removendo…".
            <button type="button" className={`min-w-32 ${secondary} ${action}`} disabled={sending} onClick={remove}>
              {busy === 'Removendo…' ? (
                busy
              ) : (
                <>
                  Remover <span className="sr-only">limite</span>
                </>
              )}
            </button>
          ) : null}
          <button type="submit" form={form} className={`flex-1 ${primary} ${action}`} disabled={sending}>
            {busy === 'Salvando…' ? busy : 'Salvar limite'}
          </button>
        </div>
        <p role="status" className="sr-only">
          {busy}
        </p>
      </div>
    </div>
  )
}
