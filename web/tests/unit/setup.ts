import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'

// O jsdom não implementa <dialog> modal nem matchMedia. Estes substitutos seguem o mínimo do
// navegador: showModal/close alternam o atributo open, e matchMedia responde pela lista em `media`.
export const media = { matches: new Set<string>() }

function mediaQuery(query: string) {
  const list = { media: query, matches: media.matches.has(query), onchange: null }
  return Object.assign(new EventTarget(), list) as unknown as MediaQueryList
}

// Suítes com `@vitest-environment node` (ex.: consistência com o OpenAPI) não têm DOM.
if (typeof window !== 'undefined') installBrowserStubs()

function installBrowserStubs() {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: mediaQuery })

  // O Node 25+ tem um localStorage global próprio (indefinido sem --localstorage-file) que esconde o
  // do jsdom; o app precisa do armazenamento do navegador.
  const dom = (globalThis as unknown as { jsdom?: { window: Window } }).jsdom
  if (dom) Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: dom.window.localStorage })
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true
    },
    show(this: HTMLDialogElement) {
      this.open = true
    },
    close(this: HTMLDialogElement) {
      if (!this.open) return
      this.open = false
      this.dispatchEvent(new Event('close'))
    },
  })
}

// Por padrão, movimento reduzido: as animações não rodam e os textos finais aparecem na hora.
beforeEach(() => {
  media.matches = new Set(['(prefers-reduced-motion: reduce)'])
})

// Sem globals do Vitest, o Testing Library não desmonta sozinho entre os testes.
afterEach(() => cleanup())
