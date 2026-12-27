import { CategoryIcon } from '../../ui/CategoryIcon'
import { panel, secondary, subtitle } from '../../ui/classes'
import { categories } from '../model/categories'

const categoryList = Object.entries(categories)

export function SettingsPanel({ email, busy, signOut }: { email?: string; busy: boolean; signOut: () => void }) {
  return (
    <div className="grid min-w-0 gap-4 lg:gap-6">
      <section aria-labelledby="settings-categories-title" className={`min-w-0 p-4 lg:p-6 ${panel}`}>
        <h2 id="settings-categories-title" className={subtitle}>
          Categorias
        </h2>
        <h3 id="settings-default-categories" className="mt-3 type-ui font-semibold text-(--text-muted)">
          Do Ez Finance
        </h3>
        <ul
          role="list"
          aria-labelledby="settings-default-categories"
          className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 lg:gap-3"
        >
          {categoryList.map(([id, name]) => (
            <li key={id} className="flex min-w-0 items-center gap-3 rounded-xs bg-(--surface-tint) p-3">
              <CategoryIcon category={id} raised />
              <span className="min-w-0 type-body font-semibold text-(--text-strong) [overflow-wrap:anywhere]">
                {name}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="settings-account-title" className={`min-w-0 p-4 lg:p-6 ${panel}`}>
        <h2 id="settings-account-title" className={subtitle}>
          Conta
        </h2>
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="min-w-0 flex-1 type-body font-semibold text-(--text-strong) [overflow-wrap:anywhere]">
            {email}
          </p>
          <button type="button" className={`shrink-0 ${secondary}`} disabled={busy} onClick={signOut}>
            Sair
          </button>
        </div>
        <div className="mt-2 -mb-2">
          <a
            className="inline-flex min-h-11 items-center type-micro text-(--text-muted) hover:text-(--text-strong)"
            href="/diagnostico"
          >
            Diagnóstico local
          </a>
        </div>
      </section>
    </div>
  )
}
