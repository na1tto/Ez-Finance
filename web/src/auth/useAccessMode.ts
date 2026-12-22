import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { isSignupRequested, pushAccess } from '../routes'
import { transitionView } from '../ui/motion'

// Entrar ou criar conta sem recarregar a página: a URL continua mandando, e Voltar funciona.
export function useAccessMode() {
  const [signup, setSignup] = useState(isSignupRequested)

  useEffect(() => {
    const follow = () => show(isSignupRequested())
    window.addEventListener('popstate', follow)
    return () => window.removeEventListener('popstate', follow)
  }, [])

  function show(next: boolean) {
    // Fora da tela de acesso não há o que animar nem título para focar.
    if (!document.getElementById('access-title')) return setSignup(next)
    transitionView(() => {
      flushSync(() => setSignup(next))
      document.getElementById('access-title')?.focus()
    })
  }

  return {
    signup,
    switchTo: (next: boolean) => {
      pushAccess(next)
      show(next)
    },
  }
}
