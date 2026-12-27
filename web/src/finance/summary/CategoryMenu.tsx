import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { categories, expenseCategories, incomeCategories, type Category } from '../model/categories'
import { heroAction, panel, secondary } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { MenuOption } from './MenuOption'

// Espaço da barra de navegação, que fica por cima do pé da tela até 1024 px (o mesmo `scroll-padding-bottom` da casca).
const bottomBar = 104
const gap = 8
const tallest = 430
const groups = [
  { name: 'Despesas', options: Object.keys(expenseCategories) as Category[] },
  { name: 'Receitas', options: Object.keys(incomeCategories) as Category[] },
]

/** Espaço livre acima e abaixo do botão: o menu abre para baixo se couber, senão para o lado maior. */
function placeFor(button: HTMLElement, height: number) {
  const { top, bottom } = button.getBoundingClientRect()
  const covered = matchMedia('(min-width: 64rem)').matches ? 0 : bottomBar
  const below = innerHeight - covered - bottom - 2 * gap
  const above = top - 2 * gap
  const up = below < Math.min(height, tallest) && above > below
  return { up, maxHeight: Math.min(tallest, Math.max(up ? above : below, 0)) }
}

// Filtro da lista, na Carteira e em Lançamentos. O foco entra na opção marcada e volta ao botão ao escolher ou desistir.
export function CategoryMenu({
  category,
  select,
  onHero = false,
}: {
  category: Category | ''
  select: (category: Category | '') => void
  /** Sobre o bloco lilás, à esquerda; no celular ocupa a largura inteira. */
  onHero?: boolean
}) {
  const name = category ? categories[category] : 'Categorias'
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState({ up: false, maxHeight: tallest })
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return
    setPlace(placeFor(button.current, menu.current.scrollHeight))
    const list = menu.current
    const marked = list.querySelector<HTMLElement>('[aria-checked="true"]')
    marked?.focus({ preventScroll: true })
    // Só a lista de dentro anda até a opção marcada; a página fica onde está.
    if (marked) list.scrollTop = marked.offsetTop - list.clientHeight / 2
  }, [open])

  useEffect(() => {
    if (!open) return
    const listening = new AbortController()
    const { signal } = listening
    const close = () => setOpen(false)
    document.addEventListener(
      'pointerdown',
      event => {
        if (event.target instanceof Node && !root.current?.contains(event.target)) close()
      },
      { signal },
    )
    window.addEventListener('resize', close, { signal })
    return () => listening.abort()
  }, [open])

  function leave() {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }

  function choose(next: Category | '') {
    leave()
    select(next)
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      leave()
      return
    }
    // O foco volta ao botão antes de o Tab agir: a parada seguinte é a dele.
    if (event.key === 'Tab') {
      leave()
      return
    }
    const options = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
    const at = options.findIndex(option => option === document.activeElement)
    const targets: Partial<Record<string, number>> = {
      ArrowDown: (at + 1) % options.length,
      ArrowUp: (at - 1 + options.length) % options.length,
      Home: 0,
      End: options.length - 1,
    }
    const next = targets[event.key]
    if (next === undefined) return
    event.preventDefault()
    options[next]?.focus()
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        id="wallet-category"
        type="button"
        data-category={category}
        aria-label={`Filtrar lançamentos: ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          setOpen(true)
        }}
        className={`inline-flex items-center gap-2 ${onHero ? `aria-expanded:bg-(--surface-raised) max-sm:w-full max-sm:justify-between ${heroAction}` : `bg-(--surface-tint)! hover:bg-(--surface-hover)! aria-expanded:bg-(--surface-hover)! ${secondary}`}`}
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
        <Icon name="chevronDown" className="menu-chevron size-4" />
      </button>
      {open ? (
        <div
          ref={menu}
          role="menu"
          aria-label="Categoria dos lançamentos"
          tabIndex={-1}
          onKeyDown={move}
          style={{ maxHeight: place.maxHeight }}
          className={`category-menu absolute ${onHero ? 'category-menu-start start-0 text-(--text-strong)' : 'end-0'} z-10 w-[min(18rem,calc(100vw-4rem))] overflow-y-auto overscroll-contain border border-(--border-panel) p-2 ${place.up ? 'category-menu-up bottom-full mb-2' : 'top-full mt-2'} ${panel}`}
        >
          <MenuOption category="" selected={category === ''} choose={choose} />
          {groups.map(({ name, options }) => (
            <div key={name} role="group" aria-label={name}>
              {options.map(id => (
                <MenuOption key={id} category={id} selected={category === id} choose={choose} />
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
