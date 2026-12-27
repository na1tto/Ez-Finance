import { Icon, type IconName } from '../../ui/Icon'
import { Amount } from './Amount'

// Total que entrou ou saiu no mês, ao pé do saldo.
export function Flow({ name, icon, cents }: { name: string; icon: IconName; cents: number }) {
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3">
      <dt className="contents type-ui text-(--text-hero-muted)">
        <span className="row-span-2 grid size-10 place-items-center rounded-full bg-(--surface-hero-raised) text-(--text-hero)">
          <Icon name={icon} />
        </span>
        <span className="self-end">{name}</span>
      </dt>
      <dd className="col-start-2 self-start type-section font-bold [overflow-wrap:anywhere]">
        <Amount cents={cents} />
      </dd>
    </div>
  )
}
