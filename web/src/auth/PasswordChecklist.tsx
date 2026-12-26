import { passwordChecklist } from './passwordPolicy'

// Requisitos marcados enquanto a pessoa digita. O desenho e o texto oculto dizem o estado, não só a cor.
export function PasswordChecklist({
  id,
  password,
  confirmation,
  attempted,
  className,
  hidden,
}: {
  id: string
  password: string
  confirmation: string
  /** Depois de um envio barrado, o que falta fica em vermelho. */
  attempted: boolean
  className: string
  /** Invisível, mas ainda ocupando o espaço. */
  hidden: boolean
}) {
  const items = passwordChecklist(password, confirmation)
  const met = items.filter(item => item.met).length
  const pending = attempted ? 'text-(--text-danger)' : 'text-(--text-muted)'
  return (
    <div className={`${className} ${hidden ? 'invisible' : ''}`} aria-hidden={hidden || undefined}>
      <ul id={id} aria-label="Requisitos da senha" className="flex flex-wrap gap-x-2 gap-y-1 type-micro sm:gap-x-3">
        {items.map(item => (
          <li
            key={item.label}
            data-met={item.met || undefined}
            className={`auth-requirement flex items-center gap-1 ${item.met ? 'text-(--text-accent)' : pending}`}
          >
            <svg
              aria-hidden="true"
              className="size-3 shrink-0 min-[22.5rem]:size-3.5"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
            >
              <circle cx="8" cy="8" r="6.7" strokeWidth="1.6" />
              <path d="m5 8.2 2.1 2.1L11.2 6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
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
