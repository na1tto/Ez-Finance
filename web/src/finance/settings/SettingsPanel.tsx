import { eyebrow, panel, subtitle } from '../../ui/classes'

export function SettingsPanel({ email }: { email?: string }) {
  return (
    <section className={`min-w-0 p-5 ${panel}`}>
      <p className={eyebrow}>Preferências</p>
      <h2 className={subtitle}>Minha conta</h2>
      <p className="mt-3 text-sm [overflow-wrap:anywhere]">{email}</p>
      <p className="mt-2 text-sm text-(--muted)">Mais opções de configuração em breve.</p>
      <div className="mt-4 bg-(--canvas) px-3">
        <a className="inline-flex min-h-11 items-center text-sm font-bold text-(--link)" href="/diagnostico">
          Diagnóstico local
        </a>
      </div>
    </section>
  )
}
