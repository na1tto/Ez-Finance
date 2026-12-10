import { useEffect, useState } from 'react'
import { panel, primary, title } from '../ui/classes'
import '../styles/fonts.css'
import '../styles/theme.css'

type Probe = 'loading' | 'online' | 'offline' | 'unavailable' | 'unknown'
const labels: Record<Probe, string> = {
  loading: 'Verificando…',
  online: 'Disponível',
  offline: 'Falha de conexão',
  unavailable: 'Indisponível',
  unknown: 'Estado desconhecido',
}

async function probe(endpoint: 'health' | 'ready', signal: AbortSignal): Promise<Probe> {
  const readiness = endpoint === 'ready'
  try {
    const response = await fetch(`/v1/${endpoint}`, { signal, cache: 'no-store' })
    const body = await response.json()
    if (response.status === 200 && body.status === (readiness ? 'ready' : 'ok')) return 'online'
    if (readiness && response.status === 503 && body.status === 'unavailable') return 'unavailable'
  } catch {
    /* O proxy também pode falhar antes de receber JSON. */
  }
  return readiness ? 'unknown' : 'offline'
}

export function DiagnosticsPage() {
  const [attempt, retry] = useState(0)
  const [states, setStates] = useState<[Probe, Probe]>(['loading', 'loading'])
  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6000)])
    Promise.all([probe('health', signal), probe('ready', signal)]).then(result => {
      if (!controller.signal.aborted) setStates(result)
    })
    return () => controller.abort()
  }, [attempt])
  return (
    <main className="stage min-h-screen bg-(--canvas) text-(--ink)">
      <div className="mx-auto max-w-xl px-5 py-16">
        <div className="flex flex-wrap justify-between gap-2">
          <p className="font-(family-name:--display) font-bold text-(--action-hover)">Ez Finance</p>
          <a className="font-bold text-(--link)" href="/">
            Voltar para Ez Finance
          </a>
        </div>
        <h1 className={`mt-2 ${title}`}>Conexão local</h1>
        <dl aria-live="polite" className={`my-6 px-5 [&>div+div]:border-t [&>div+div]:border-(--line) ${panel}`}>
          {['API', 'Banco de dados'].map((name, i) => (
            <div key={name} className="flex flex-wrap justify-between gap-2 py-4">
              <dt>{name}</dt>
              <dd className="font-medium">{labels[states[i]]}</dd>
            </div>
          ))}
        </dl>
        <button
          className={primary}
          disabled={states[0] === 'loading'}
          onClick={() => {
            setStates(['loading', 'loading'])
            retry(n => n + 1)
          }}
        >
          Verificar novamente
        </button>
      </div>
    </main>
  )
}
