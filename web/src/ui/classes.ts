export const panel = 'rounded-lg bg-(--surface-raised) shadow-(--shadow-card)'
// Bloco lilás do topo da tela. Sobre ele, texto de apoio é text-hero-muted e valor negativo é text-hero-danger.
export const hero = 'rounded-xl bg-(--surface-hero) text-(--text-hero)'
export const heading = 'text-balance text-(--text-strong)'
export const title = `${heading} type-title`
export const subtitle = `${heading} type-section`
export const eyebrow = 'mb-2 type-caps text-(--text-muted)'
export const fields = 'grid min-w-0 gap-4'
export const label = 'block type-ui font-bold'
export const field =
  'mt-2 block min-h-11 w-full min-w-0 rounded-xs border border-(--border-control) bg-(--surface-raised) px-3 py-2 type-field font-normal text-(--text-strong) placeholder:text-(--text-muted) aria-[invalid=true]:border-(--border-danger) disabled:cursor-not-allowed disabled:opacity-[.68]'
// Valor em destaque no bloco lilás: quem mostra o foco é o bloco (ui/Field.tsx).
export const heroField =
  'block min-h-11 w-full min-w-0 bg-transparent type-display text-(--text-hero) tabular-nums outline-none! placeholder:text-(--text-hero-muted) placeholder:opacity-80 disabled:cursor-not-allowed disabled:opacity-[.68]'
const button = 'min-h-11 rounded-full px-4 py-2 type-ui font-bold disabled:cursor-not-allowed disabled:opacity-[.68]'
export const primary = `${button} control-motion bg-(--surface-accent) text-(--text-on-fill) enabled:hover:bg-(--surface-accent-hover) enabled:active:bg-(--surface-accent-hover)`
export const secondary = `${button} control-motion bg-(--surface-control) text-(--text-strong) enabled:hover:bg-(--surface-control-hover) enabled:active:bg-(--surface-control-hover)`
export const destructive = `${button} control-motion destructive-motion bg-(--surface-danger-strong) text-(--text-on-fill) enabled:hover:bg-(--surface-danger-strong-hover) enabled:active:bg-(--surface-danger-strong-hover)`
export const destructiveOutline = `${button} control-motion destructive-motion border border-(--border-danger) bg-(--surface-danger) text-(--text-danger) enabled:hover:bg-(--surface-danger-strong) enabled:hover:text-(--text-on-fill) enabled:active:bg-(--surface-danger-strong) enabled:active:text-(--text-on-fill)`
export const textAction = `${button} control-motion underline underline-offset-4 enabled:hover:bg-(--surface-hover) enabled:active:bg-(--surface-hover)`
// Botão redondo só com ícone: precisa de nome acessível. A cor do ícone e do fundo ao passar o mouse vem de quem usa.
export const roundButton =
  'control-motion grid size-11 shrink-0 place-items-center rounded-full bg-(--surface-tint) disabled:cursor-not-allowed disabled:opacity-[.68]'
const message = 'rounded-lg p-3 type-ui [overflow-wrap:anywhere]'
export const feedback = `${message} bg-(--surface-danger) text-(--text-danger)`
export const notice = `${message} bg-(--surface-info) text-(--text-strong)`
export const info = `${message} bg-(--surface-info) text-(--text-link)`
export const summaryAction = `${textAction} type-ui text-(--text-accent)`
// Ação secundária sobre o bloco lilás.
export const heroAction = `${button} control-motion bg-(--surface-hero-control) text-(--text-hero) enabled:hover:bg-(--surface-raised) enabled:active:bg-(--surface-raised)`
export const dialogActions = 'mt-3 flex flex-wrap gap-2'
