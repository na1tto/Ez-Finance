import { Icon } from '../ui/Icon'
import { passwordChecklist } from './passwordPolicy'

// Requisitos da senha marcados enquanto a pessoa digita. O ícone e o texto oculto dizem o estado, não só a cor.
export function PasswordChecklist({ id, password }: { id: string; password: string }) {
  const items = passwordChecklist(password)
  const met = items.filter(item => item.met).length
  return (
    <div>
      <ul id={id} aria-label="Requisitos da senha" className="grid gap-x-3 gap-y-1 type-micro min-[22rem]:grid-cols-2">
        {items.map(item => (
          <li
            key={item.label}
            className={`flex items-center gap-2 ${item.met ? 'font-semibold text-(--text-accent)' : 'text-(--text-muted)'}`}
          >
            <Icon name={item.met ? 'check' : 'pending'} className="size-4" />
            <span>
              {item.label}
              <span className="sr-only">{item.met ? ': atendido' : ': pendente'}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {password && `${String(met)} de ${String(items.length)} requisitos da senha atendidos.`}
      </p>
    </div>
  )
}
