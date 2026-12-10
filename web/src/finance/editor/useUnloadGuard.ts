import { useEffect } from 'react'

// Pede confirmação do navegador antes de sair da página enquanto houver dados não salvos.
export function useUnloadGuard(active: boolean) {
  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => {
      // preventDefault é o pedido padrão de confirmação; returnValue está obsoleto.
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}
