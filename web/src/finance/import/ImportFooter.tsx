import { useEffect, useRef } from 'react'
import { entriesLabel } from './importText'
import type { useStatementImport } from './useStatementImport'

type Props = {
  importer: ReturnType<typeof useStatementImport>
  /** Aparência da ação do rodapé (EditorFooter). */
  action: string
}

function actionLabel({ phase, saving, progress, error, selectedCount }: Props['importer']) {
  if (phase === 'review') return 'Concluir'
  if (saving) return `Importando ${progress.done} de ${progress.total}`
  if (selectedCount === 0) return 'Marque ao menos um'
  return error ? 'Tentar de novo' : `Importar ${entriesLabel(selectedCount)}`
}

// Ação da importação no rodapé do painel. O botão enche conforme os lançamentos entram; parada ou linha recusada
// é explicada ao lado dele.
export function ImportFooter({ importer, action }: Props) {
  const { phase, rows, saving, progress, error, selectedCount } = importer
  const review = phase === 'review'
  const failed = rows.filter(row => row.outcome === 'failed').length
  const message = review
    ? `${entriesLabel(failed)} ${failed === 1 ? 'não foi importado' : 'não foram importados'}.`
    : error
  const button = useRef<HTMLButtonElement>(null)
  const sending = useRef(saving)
  // O envio parou com algo a resolver: o foco vai para a próxima ação.
  useEffect(() => {
    if (sending.current && !saving) button.current?.focus({ preventScroll: true })
    sending.current = saving
  }, [saving])

  return (
    <div className="flex items-center gap-3">
      {message ? (
        <p role="alert" className="footer-turn min-w-0 flex-1 type-ui font-semibold text-(--text-danger)">
          {message}
        </p>
      ) : null}
      <button
        type="button"
        ref={button}
        className={`${action} relative isolate overflow-hidden ${message ? 'flex-none! px-6!' : ''} ${saving ? 'disabled:cursor-progress disabled:opacity-100!' : ''}`}
        disabled={!review && (saving || selectedCount === 0)}
        onClick={() => (review ? importer.finish() : void importer.confirm())}
      >
        {saving ? (
          <span
            aria-hidden="true"
            data-import-progress
            style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }}
            className="import-progress absolute inset-y-0 start-0 -z-1 bg-(--surface-accent-hover)"
          />
        ) : null}
        {actionLabel(importer)}
      </button>
    </div>
  )
}
