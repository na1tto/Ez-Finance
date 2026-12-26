import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { isSignupRequested, pushAccess } from '../routes'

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
    flushSync(() => setSignup(next))
    const title = document.getElementById('access-title')
    // A tela nova nasce com a classe que anima a troca (styles/motion.css); na primeira visita nada se move.
    title?.closest('section')?.classList.add('auth-switched')
    title?.focus()
  }

  return {
    signup,
    switchTo: (next: boolean) => {
      pushAccess(next)
      show(next)
    },
  }
}
