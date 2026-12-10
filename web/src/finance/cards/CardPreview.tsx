import { panel, subtitle } from '../../ui/classes'
import { Icon } from '../../ui/Icon'

export function CardPreview() {
  return (
    <section className={`min-w-0 p-4 sm:p-6 ${panel}`} aria-labelledby="card-preview-title">
      <h2 id="card-preview-title" className={subtitle}>
        Meus cartões
      </h2>
      <p className="mt-2 text-sm text-(--body-ink)">Prévia visual</p>
      <div className="balance-surface relative mt-3 flex aspect-[1.6] max-w-[22.5rem] flex-col justify-between gap-3 overflow-hidden rounded-lg p-4 text-(--balance-ink) sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-1/2 -right-[14%] aspect-square w-3/4 rounded-full border-[20px] border-(--hover) opacity-10"
        />
        <div className="relative flex items-center justify-between gap-2">
          <b className="font-(family-name:--display) text-2xl tracking-tight text-(--balance-accent)">EZ$</b>
          <Icon name="cards" />
        </div>
        <div className="relative">
          <p className="font-bold">Cartão Ez Finance</p>
          <p className="text-sm">Nenhum cartão conectado</p>
        </div>
      </div>
    </section>
  )
}
