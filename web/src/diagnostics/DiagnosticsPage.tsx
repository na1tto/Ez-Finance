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

// Campo `status` do corpo JSON de /v1/health e /v1/ready, sem confiar no formato.
function statusField(body: unknown) {
  return typeof body === 'object' && body !== null && 'status' in body ? body.status : undefined
}

async function probe(endpoint: 'health' | 'ready', signal: AbortSignal): Promise<Probe> {
  const readiness = endpoint === 'ready'
  try {
    const response = await fetch(`/v1/${endpoint}`, { signal, cache: 'no-store' })
    const status = statusField(await response.json())
    if (response.status === 200 && status === (readiness ? 'ready' : 'ok')) return 'online'
    if (readiness && response.status === 503 && status === 'unavailable') return 'unavailable'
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
    // probe() nunca rejeita: toda falha vira um estado exibido.
    void Promise.all([probe('health', signal), probe('ready', signal)]).then(result => {
      if (!controller.signal.aborted) setStates(result)
    })
    return () => controller.abort()
  }, [attempt])
  return (
    <main className="stage min-h-screen bg-(--surface-page) text-(--text-strong)">
      <div className="mx-auto max-w-xl px-6 py-8">
        <div className="flex flex-wrap justify-between gap-2">
          <p className="font-display font-bold text-(--text-accent)">Ez Finance</p>
          <a className="font-bold text-(--text-link)" href="/">
            Voltar para Ez Finance
          </a>
        </div>
        <h1 className={`mt-2 ${title}`}>Conexão local</h1>
        <dl
          aria-live="polite"
          className={`my-6 px-6 [&>div+div]:border-t [&>div+div]:border-(--border-subtle) ${panel}`}
        >
          {(
            [
              ['API', states[0]],
              ['Banco de dados', states[1]],
            ] as const
          ).map(([name, state]) => (
            <div key={name} className="flex flex-wrap justify-between gap-2 py-4">
              <dt>{name}</dt>
              <dd className="font-semibold">{labels[state]}</dd>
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
