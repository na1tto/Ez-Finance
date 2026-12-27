import { useEffect, useRef, type RefObject } from 'react'
import { today } from '../model/dates'
import { FileArea } from './FileArea'
import { FileInput } from './FileInput'
import { ImportGroup } from './ImportGroup'
import { ImportPreviewRow } from './ImportPreviewRow'
import { isLeftOut, period } from './importText'
import type { useStatementImport } from './useStatementImport'

type Props = {
  importer: ReturnType<typeof useStatementImport>
  /** Título do painel: recebe o foco quando o controle usado sai da tela. */
  titleRef: RefObject<HTMLElement | null>
}

// Importação de extrato OFX, no meio do painel: escolher o arquivo, conferir e revisar. A ação fica no rodapé
// (ImportFooter).
export function StatementImport({ importer, titleRef }: Props) {
  const { phase, rows, account, fileName, error } = importer
  const choose = (file: File) => void importer.chooseFile(file)
  const input = useRef<HTMLInputElement>(null)
  const before = useRef(phase)
  useEffect(() => {
    const left = before.current
    before.current = phase
    if (left === phase) return
    if (phase === 'reading' || phase === 'saving') titleRef.current?.focus({ preventScroll: true })
    // O arquivo recusado volta para a escolha.
    if (phase === 'idle') input.current?.focus({ preventScroll: true })
  }, [phase, titleRef])

  if (phase === 'reading' || rows.length === 0) {
    return <FileArea reading={phase === 'reading' ? fileName : null} error={error} inputRef={input} choose={choose} />
  }

  const now = today()
  const review = phase === 'review'
  const all = rows.map((row, index) => ({ row, key: `${row.id}-${index}` }))
  const groups = [
    {
      id: 'import-ready',
      title: review ? 'Resultado' : 'Para importar',
      hint: review ? undefined : 'Sem escolher, gastos vão para Outros e entradas para Outras receitas.',
      items: all.filter(({ row }) => !isLeftOut(row)),
    },
    { id: 'import-out', title: 'Ficam de fora', hint: undefined, items: all.filter(({ row }) => isLeftOut(row)) },
  ]
  return (
    <div className="grid min-w-0 gap-4" aria-busy={importer.saving}>
      <div className="flex items-start gap-3 type-ui text-(--text-muted)">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p>{[fileName, period(rows, now)].filter(Boolean).join(', ')}</p>
          {account && (account.bankId || account.accountId) ? (
            <p>{`Conta ${account.bankId} · ••••${account.accountId.slice(-4)}`}</p>
          ) : null}
        </div>
        {phase === 'preview' ? (
          <span className="relative -my-3 -me-2 inline-flex min-h-11 items-center rounded-full px-2 font-bold text-(--text-accent) underline-offset-4 outline-offset-0 outline-(--focus) hover:underline has-focus-visible:outline-3">
            <span aria-hidden="true">Trocar arquivo</span>
            <FileInput label="Trocar arquivo" choose={choose} />
          </span>
        ) : null}
      </div>
      {rows.every(isLeftOut) ? (
        <p className="type-body font-semibold">
          {rows.every(row => row.existing || row.repeated)
            ? 'Tudo deste extrato já está no Ez Finance.'
            : 'Nada novo para importar neste extrato.'}
        </p>
      ) : null}
      {groups.map(({ id, title, hint, items }) =>
        items.length > 0 ? (
          <ImportGroup key={id} id={id} title={title} count={items.length} hint={hint}>
            {items.map(({ row, key }) => (
              <ImportPreviewRow
                key={key}
                row={row}
                now={now}
                locked={phase !== 'preview'}
                toggle={importer.toggle}
                setCategory={importer.setCategory}
              />
            ))}
          </ImportGroup>
        ) : null,
      )}
    </div>
  )
}
