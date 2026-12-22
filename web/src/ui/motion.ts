export function playOnce(node: HTMLElement, className: string, animationName: string) {
  if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return
  const stop = () => {
    node.classList.remove(className)
    node.removeEventListener('animationend', finish)
    node.removeEventListener('animationcancel', finish)
  }
  function finish(event: AnimationEvent) {
    if (event.target === node && event.animationName === animationName) stop()
  }
  node.addEventListener('animationend', finish)
  node.addEventListener('animationcancel', finish)
  node.classList.add(className)
  return stop
}

// Troca de conteúdo com View Transitions. Sem suporte ou com movimento reduzido, a troca é direta.
export function transitionView(update: () => void) {
  if (!('startViewTransition' in document) || !matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    update()
    return
  }
  // Uma segunda troca interrompe a primeira e rejeita `ready`; o conteúdo já foi atualizado.
  document.startViewTransition(update).ready.catch(() => undefined)
}
