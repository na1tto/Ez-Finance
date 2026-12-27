import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { goTo } from '../../../src/ui/motion'
import { media } from '../setup'

const highlighted = () => [...document.querySelectorAll('.go-to-target')].map(node => node.id)
const scroll = vi.fn()

// O jsdom não calcula posição nem rola: cada alvo declara onde está na tela de 768 px.
function place(id: string, top: number, height = 40) {
  const node = document.body.appendChild(document.createElement('button'))
  node.id = id
  node.getBoundingClientRect = () => new DOMRect(0, top, 300, height)
  return node
}
const animationEnd = (name: string) =>
  Object.assign(new Event('animationend', { bubbles: true }), { animationName: name })

const motions = [
  ['movimento normal', '(prefers-reduced-motion: no-preference)'],
  ['movimento reduzido', '(prefers-reduced-motion: reduce)'],
] as const

beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scroll })
})
afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  document.body.replaceChildren()
})

describe.each(motions)('goTo com %s', (_, preference) => {
  beforeEach(() => void (media.matches = new Set([preference])))

  it('destaca na hora o que já está visível, sem rolar nem mexer no foco, e limpa no fim', () => {
    const [other, node] = [place('outro', 0), place('alvo', 300)]
    other.focus()
    goTo(node)
    expect(highlighted()).toEqual(['alvo'])
    expect(scroll).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(other)
    node.dispatchEvent(animationEnd('highlight-ring'))
    expect(highlighted()).toEqual([])
  })

  it('chamado de novo, reinicia no mesmo alvo e troca de alvo sem deixar classe para trás', () => {
    const [first, second] = [place('primeiro', 100), place('segundo', 200)]
    // Ler o layout sem a classe é o que faz o navegador recomeçar a animação.
    const seen: string[][] = []
    const rect = first.getBoundingClientRect()
    first.getBoundingClientRect = () => {
      seen.push(highlighted())
      return rect
    }
    goTo(first)
    goTo(first)
    expect(seen).toEqual([[], []])
    expect(highlighted()).toEqual(['primeiro'])
    goTo(second)
    expect(highlighted()).toEqual(['segundo'])
    first.dispatchEvent(animationEnd('highlight-ring'))
    expect(highlighted()).toEqual(['segundo'])
    second.dispatchEvent(animationEnd('highlight-ring'))
    expect(highlighted()).toEqual([])
  })

  it('só o fim do próprio destaque o encerra, e quem chama pode encerrá-lo antes', () => {
    const node = place('alvo', 100)
    const child = node.appendChild(document.createElement('span'))
    const stop = goTo(node)
    child.dispatchEvent(animationEnd('highlight-ring'))
    node.dispatchEvent(animationEnd('editorial-reveal'))
    expect(highlighted()).toEqual(['alvo'])
    stop()
    expect(highlighted()).toEqual([])
  })
})

describe('rolagem do goTo', () => {
  it('suave, com o destaque só depois que ela termina', () => {
    media.matches = new Set([motions[0][1]])
    goTo(place('alvo', 2000))
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'center', behavior: 'smooth' })
    expect(highlighted()).toEqual([])
    document.dispatchEvent(new Event('scrollend'))
    expect(highlighted()).toEqual(['alvo'])
  })

  it('sem aviso do navegador, o destaque aparece mesmo assim', () => {
    media.matches = new Set([motions[0][1]])
    goTo(place('alvo', -500))
    vi.advanceTimersByTime(1000)
    expect(highlighted()).toEqual(['alvo'])
  })

  it('interrompida por outra chamada ou por quem chamou, não destaca o alvo abandonado', () => {
    media.matches = new Set([motions[0][1]])
    goTo(place('abandonado', 2000))
    const stop = goTo(place('outro', 3000))
    stop()
    document.dispatchEvent(new Event('scrollend'))
    vi.advanceTimersByTime(1000)
    expect(highlighted()).toEqual([])
  })

  it('direta com movimento reduzido, com o destaque na hora', () => {
    goTo(place('alvo', 2000))
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'center', behavior: 'instant' })
    expect(highlighted()).toEqual(['alvo'])
  })

  it.each([
    ['começa na tela e passa dela', 400, 3000, 0],
    ['mal aparece na base', 700, 3000, 1],
  ])('cartão alto que %s', (_, top, height, scrolls) => {
    goTo(place('alvo', top, height))
    expect(scroll).toHaveBeenCalledTimes(scrolls)
    if (scrolls) expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' })
  })

  it('dentro de um painel, o que conta é a área dele', () => {
    const dialog = document.body.appendChild(document.createElement('dialog'))
    dialog.getBoundingClientRect = () => new DOMRect(0, 300, 300, 468)
    const node = place('alvo', 200)
    dialog.append(node)
    goTo(node)
    expect(scroll).toHaveBeenCalledOnce()
  })

  it('desconta o scroll-padding inferior para o destino não ficar atrás da barra fixa', () => {
    document.documentElement.style.scrollPaddingBottom = '104px'
    try {
      goTo(place('alvo', 680, 40))
      expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'center', behavior: 'instant' })
    } finally {
      document.documentElement.style.scrollPaddingBottom = ''
    }
  })
})
