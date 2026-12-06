import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

type Probe = 'loading' | 'online' | 'offline' | 'unavailable' | 'unknown'
const labels: Record<Probe, string> = {
  loading: 'Verificando…', online: 'Disponível', offline: 'Falha de conexão', unavailable: 'Indisponível',
  unknown: 'Estado desconhecido',
}

async function probe(endpoint: 'health' | 'ready', signal: AbortSignal): Promise<Probe> {
  const readiness = endpoint === 'ready'
  try {
    const response = await fetch(`/v1/${endpoint}`, { signal, cache: 'no-store' })
    const body = await response.json()
    if (response.status === 200 && body.status === (readiness ? 'ready' : 'ok')) return 'online'
    if (readiness && response.status === 503 && body.status === 'unavailable') return 'unavailable'
  } catch { /* O proxy também pode falhar antes de receber JSON. */ }
  return readiness ? 'unknown' : 'offline'
}

function Diagnostics() {
  const [attempt, retry] = useState(0)
  const [states, setStates] = useState<[Probe, Probe]>(['loading', 'loading'])
  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6000)])
    Promise.all([probe('health', signal), probe('ready', signal)])
      .then(result => { if (!controller.signal.aborted) setStates(result) })
    return () => controller.abort()
  }, [attempt])
  return <main className="mx-auto max-w-xl px-5 py-16">
    <div className="flex flex-wrap justify-between gap-2">
      <p className="font-semibold text-[#065f46]">Ez Finance</p>
      <a className="underline" href="/">Voltar para Ez Finance</a>
    </div>
    <h1 className="mt-2 text-3xl font-semibold">Conexão local</h1>
    <dl aria-live="polite" className="my-6 rounded-xl border border-[#e5e7eb] bg-white px-5 [&>div+div]:border-t [&>div+div]:border-inherit">
      {['API', 'Banco de dados'].map((name, i) => <div key={name} className="flex flex-wrap justify-between gap-2 py-4">
        <dt>{name}</dt><dd className="font-medium">{labels[states[i]]}</dd>
      </div>)}
    </dl>
    <button className="rounded-lg bg-[#064e3b] px-4 py-3 font-semibold text-white focus-visible:outline-offset-4 disabled:opacity-60"
      disabled={states[0] === 'loading'} onClick={() => { setStates(['loading', 'loading']); retry(n => n + 1) }}>
      Verificar novamente
    </button>
  </main>
}

const diagnostics = window.location.pathname === '/diagnostico' || window.location.pathname === '/diagnostico/'
const root = createRoot(document.getElementById('root')!)
if (diagnostics) {
  root.render(<Diagnostics />)
} else {
  void import('./App').then(({ App }) => root.render(<App />)).catch(() => {
    root.render(<main role="alert">Não foi possível abrir o Ez Finance. Recarregue a página para tentar novamente.</main>)
  })
}
