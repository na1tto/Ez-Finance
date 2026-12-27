import '../styles/motion.css'

const motionAllowed = '(prefers-reduced-motion: no-preference)'

export function playOnce(node: HTMLElement, className: string, animationName: string) {
  if (!matchMedia(motionAllowed).matches) return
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

const target = 'go-to-target'
// Espera máxima pela rolagem suave: nem todo navegador avisa que ela terminou (`scrollend`).
const longestScroll = 900
// Destino alto conta como visível quando o começo dele, até esta altura, está na tela.
const enoughToSee = 260

let stopHighlight = () => {}

// Leva a atenção a outro ponto da mesma tela: rola só se ele não estiver visível e o destaca (styles/motion.css).
// Não mexe no foco: quem chama decide, com `focus({ preventScroll: true })` para não interromper a rolagem.
export function goTo(node: HTMLElement) {
  stopHighlight()
  const { top, height } = node.getBoundingClientRect()
  // No painel de três partes só o meio rola, e na página a barra fixa do celular cobre o fim (`scroll-padding`):
  // o que está atrás do cabeçalho, do rodapé ou da barra não conta como visível.
  const area = node.closest('[data-sheet-body]') ?? node.closest('dialog')
  const end = innerHeight - (Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0)
  const frame = area?.getBoundingClientRect() ?? { top: 0, bottom: end, height: end }
  const visible = top >= frame.top && top + Math.min(height, enoughToSee) <= frame.bottom
  const smooth = !visible && matchMedia(motionAllowed).matches

  const listening = new AbortController()
  const { signal } = listening
  let timer = 0
  const show = () => node.classList.add(target)
  const stop = () => {
    listening.abort()
    window.clearTimeout(timer)
    node.classList.remove(target)
  }
  stopHighlight = stop
  node.addEventListener(
    'animationend',
    event => {
      if (event.target === node && event.animationName.startsWith('highlight-')) stop()
    },
    { signal },
  )

  if (!visible) {
    node.scrollIntoView({ block: height > frame.height ? 'start' : 'center', behavior: smooth ? 'smooth' : 'instant' })
  }
  if (smooth) {
    // Na captura, porque o `scrollend` de um elemento que rola por dentro não sobe até o documento.
    document.addEventListener('scrollend', show, { capture: true, once: true, signal })
    timer = window.setTimeout(show, longestScroll)
  } else show()
  return stop
}
