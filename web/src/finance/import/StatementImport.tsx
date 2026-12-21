import { dayLabel } from '../model/dates'
import { dialogActions, eyebrow, feedback, field, label, notice, primary } from '../../ui/classes'
import { ImportPreviewRow } from './ImportPreviewRow'
import type { PreviewRow, useStatementImport } from './useStatementImport'

type Props = { importer: ReturnType<typeof useStatementImport> }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// Datas inválidas não entram no período: `dayLabel` não as formata.
function period(rows: PreviewRow[]) {
  const days = rows
    .filter(row => row.blocked !== 'date')
    .map(row => row.occurredOn)
    .sort()
  const first = days.at(0)
  const last = days.at(-1)
  return first && last ? `${dayLabel(first)} – ${dayLabel(last)}` : null
}

function actionLabel({ saving, progress, error, selectedCount }: Props['importer']) {
  if (saving) return `Importando… ${progress.done} de ${progress.total}`
  if (error) return 'Tentar de novo'
  return `Importar ${plural(selectedCount, 'lançamento', 'lançamentos')}`
}

// Prévia da importação de extrato OFX, exibida no diálogo do editor.
export function StatementImport({ importer }: Props) {
  const { phase, rows, account, error, saving, selectedCount } = importer
  const review = phase === 'review'
  const failed = rows.filter(row => row.outcome === 'failed').length
  const existing = rows.filter(row => row.existing).length
  const blocked = rows.filter(row => row.blocked).length
  const repeated = rows.filter(row => row.repeated).length
  const range = period(rows)
  return (
    <div className="mt-4 grid min-w-0 gap-4" aria-busy={saving || phase === 'reading'}>
      {review ? null : (
        <div>
          <label className={label} htmlFor="statement-file">
            Arquivo OFX
          </label>
          <input
            id="statement-file"
            className={field}
            type="file"
            accept=".ofx"
            disabled={phase === 'reading' || saving}
            aria-describedby="statement-file-help"
            onChange={event => {
              const file = event.target.files?.[0]
              if (file) void importer.chooseFile(file)
              event.target.value = ''
            }}
          />
          <p id="statement-file-help" className="mt-2 type-ui text-(--text-muted)">
            Baixe o extrato da conta no app ou site do banco, no formato OFX.
          </p>
        </div>
      )}
      {phase === 'reading' ? (
        <p className={notice} role="status">
          Conferindo lançamentos já importados…
        </p>
      ) : null}
      {error ? (
        <p className={feedback} role="alert">
          {error}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <>
          <div>
            {account && (account.bankId || account.accountId) ? (
              <p className={eyebrow}>{`Conta ${account.bankId} · ••••${account.accountId.slice(-4)}`}</p>
            ) : null}
            <p className="type-ui">
              {`${plural(rows.length, 'transação', 'transações')} · ${plural(existing, 'já importada', 'já importadas')} · ${plural(blocked, 'bloqueada', 'bloqueadas')}`}
              {repeated > 0 ? ` · ${plural(repeated, 'repetida', 'repetidas')}` : null}
            </p>
            {range ? <p className="mt-1 type-ui text-(--text-muted)">{range}</p> : null}
          </div>
          <ul className="divide-y divide-(--border-subtle) border-y border-(--border-subtle)" role="list">
            {rows.map((row, index) => (
              <ImportPreviewRow
                key={`${row.id}-${index}`}
                row={row}
                locked={phase !== 'preview'}
                toggle={importer.toggle}
                setCategory={importer.setCategory}
              />
            ))}
          </ul>
          {review ? (
            <div className={dialogActions}>
              <button type="button" className={primary} onClick={importer.finish}>
                Concluir
              </button>
              <p className="self-center type-ui">
                {failed === 1 ? '1 lançamento não foi importado.' : `${failed} lançamentos não foram importados.`}
              </p>
            </div>
          ) : (
            <div className={dialogActions}>
              <button
                type="button"
                className={`${primary} flex-1`}
                disabled={saving || selectedCount === 0}
                onClick={() => void importer.confirm()}
              >
                {actionLabel(importer)}
              </button>
            </div>
          )}
        </>
      ) : null}
    </div>
  )
}
