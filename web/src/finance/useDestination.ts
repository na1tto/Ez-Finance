import { useEffect, useState } from 'react'
import type { Category } from './model/categories'

type Destination = 'ledger-title' | `category-${Category}`

// Ao trocar de tela por um atalho, leva o foco ao destino quando a leitura termina.
export function useDestination(loading: boolean) {
  const [destination, setDestination] = useState<Destination | null>(null)

  useEffect(() => {
    if (loading || !destination) return
    const target = document.getElementById(destination)
    const fallback = document.getElementById(destination === 'ledger-title' ? 'monthly-title' : 'period-reading-title')
    const focus = target ?? fallback ?? document.getElementById('monthly-title')
    focus?.focus()
    setDestination(null)
  }, [loading, destination])

  return setDestination
}
