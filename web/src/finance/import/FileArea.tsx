import type { Ref } from 'react'
import { hero } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { FileInput } from './FileInput'
import { shortFileName } from './importText'

type Props = {
  /** Arquivo em conferência; sem ele, a área espera a escolha. */
  reading: string | null
  error: string | null
  inputRef: Ref<HTMLInputElement>
  choose: (file: File) => void
}

// Área lilás do arquivo. A altura é fixa e a última linha reserva só uma linha de texto: um erro mais longo desce
// pelo espaço livre, sem mover o ícone nem o título.
export function FileArea({ reading, error, inputRef, choose }: Props) {
  const waiting = reading === null
  return (
    // O respiro de cima deixa o anel de foco inteiro: o painel recorta o que passa do meio.
    <div className="pt-2">
      <div
        className={`relative grid h-57.5 content-center justify-items-center px-6 text-center outline-offset-3 outline-(--border-selected) has-focus-visible:outline-3 max-[22.5rem]:px-4 min-[22.5rem]:max-sm:h-50 ${hero}`}
      >
        <span
          aria-hidden="true"
          className="absolute inset-2 rounded-lg border-2 border-dashed border-(--border-control)"
        />
        <span className="mb-3 grid size-14 place-items-center rounded-lg bg-(--surface-raised) text-(--icon-accent)">
          <Icon name="file" className="size-7" />
        </span>
        <div role={waiting ? undefined : 'status'} className="w-full">
          <p className="type-section [overflow-wrap:anywhere]">
            {waiting ? 'Escolha o arquivo do extrato' : shortFileName(reading)}
          </p>
          <p id="statement-file-help" className="mt-1 h-[1lh] type-ui text-(--text-hero-muted)">
            {!waiting ? (
              'Conferindo o que você já importou…'
            ) : error ? (
              <span role="alert" className="font-semibold text-(--text-hero-danger)">
                {error}
              </span>
            ) : (
              'Formato OFX'
            )}
          </p>
        </div>
        {waiting ? (
          <FileInput
            label="Escolha o arquivo do extrato"
            invalid={Boolean(error)}
            describedBy="statement-file-help statement-file-tip"
            inputRef={inputRef}
            choose={choose}
          />
        ) : null}
      </div>
      {waiting ? (
        <p id="statement-file-tip" className="mt-3 type-ui text-(--text-muted)">
          No app ou site do seu banco, procure por “exportar extrato” e escolha OFX.
        </p>
      ) : null}
    </div>
  )
}
