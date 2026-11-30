export const panelEdge = 'border border-[--line]'
export const panel = `rounded-3xl bg-[--paper] ${panelEdge}`
export const heading = 'text-balance font-bold leading-tight tracking-[-.035em]'
export const title = `${heading} text-[clamp(1.875rem,1.45rem+1.6vw,2.75rem)]`
export const subtitle = `${heading} text-[1.375rem]`
export const eyebrow = 'mb-1.5 text-xs font-bold uppercase tracking-[.12em] text-[--muted]'
export const fields = 'grid min-w-0 gap-3.5'
export const label = 'block text-sm font-bold'
export const field = 'mt-1.5 block min-h-12 w-full min-w-0 rounded-xl border border-[--control-line] bg-[--wash] px-3 py-2 text-base font-normal text-[--ink] placeholder:text-[--muted] aria-[invalid=true]:border-[--error-text] disabled:cursor-not-allowed disabled:opacity-[.68]'
const button = 'min-h-11 rounded-xl px-3.5 py-2 font-bold disabled:cursor-not-allowed disabled:opacity-[.68]'
export const primary = `${button} bg-[--action] text-[--paper] enabled:hover:bg-[--action-hover] enabled:active:bg-[--action-hover]`
export const secondary = `${button} border border-[--control-line] bg-[--paper] enabled:hover:bg-[--hover] enabled:active:bg-[--hover]`
export const destructive = `${button} bg-[--error-text] text-white enabled:hover:bg-[--error-hover] enabled:active:bg-[--error-hover]`
export const destructiveOutline = `${button} border border-[--error-text] text-[--error-text] enabled:hover:bg-[--error-paper] enabled:active:bg-[--error-paper]`
export const textAction = `${button} underline underline-offset-4 enabled:hover:bg-[--wash] enabled:active:bg-[--wash]`
const message = 'rounded-xl p-3 text-sm [overflow-wrap:anywhere]'
export const feedback = `${message} border-s-4 border-[--error-text] bg-[--error-paper] text-[--error-text]`
export const notice = `${message} bg-[--wash] text-[--ink]`
export const dialogActions = 'mt-3 flex flex-wrap gap-2'

export function Brand() {
  return <div className="flex items-baseline gap-3 font-bold"><b className="text-[2rem] leading-tight tracking-[-.09em] text-[--logo]">EZ$</b><span>Ez Finance</span></div>
}
