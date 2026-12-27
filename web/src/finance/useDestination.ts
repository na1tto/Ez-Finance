import { useEffect, useState } from 'react'

type Destination = 'ledger-title' | 'analytics-entries'

// Ao trocar de tela por um atalho, leva o foco ao destino quando a leitura termina.
export function useDestination(loading: boolean) {
  const [destination, setDestination] = useState<Destination | null>(null)

  useEffect(() => {
    if (loading || !destination) return
    const target = document.getElementById(destination) ?? document.getElementById('monthly-title')
    target?.focus()
    setDestination(null)
  }, [loading, destination])

  return setDestination
}
