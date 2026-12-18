export const panelEdge = 'border border-(--frame)'
export const panel = `rounded-lg bg-(--paper) ${panelEdge}`
export const heading = 'text-balance font-(family-name:--display) font-bold tracking-[-.04em] text-(--ink)'
export const title = `${heading} text-[clamp(1.625rem,1.2rem+1.25vw,2.25rem)] leading-[1.15]`
export const subtitle = `${heading} text-xl/[1.3]`
export const eyebrow = 'mb-1.5 text-xs font-bold uppercase tracking-[.04em] text-(--muted)'
export const fields = 'grid min-w-0 gap-3.5'
export const label = 'block text-sm font-bold'
export const field =
  'mt-1.5 block min-h-11 w-full min-w-0 rounded-xs border border-(--control-line) bg-(--paper) px-3 py-2 text-base font-normal text-(--ink) placeholder:text-(--muted) aria-[invalid=true]:border-(--error-text) disabled:cursor-not-allowed disabled:opacity-[.68]'
const button = 'min-h-11 rounded-xs px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-[.68]'
export const primary = `${button} control-motion bg-(--action) text-(--paper) enabled:hover:bg-(--action-hover) enabled:active:bg-(--action-hover)`
export const secondary = `${button} control-motion border border-(--control-line) bg-(--canvas) text-(--action-hover) enabled:hover:bg-(--hover) enabled:active:bg-(--hover)`
export const destructive = `${button} control-motion destructive-motion bg-(--error-text) text-(--paper) enabled:hover:bg-(--error-hover) enabled:active:bg-(--error-hover)`
export const destructiveOutline = `${button} control-motion destructive-motion border border-(--error-text) bg-(--error-paper) text-(--error-text) enabled:hover:bg-(--error-text) enabled:hover:text-(--paper) enabled:active:bg-(--error-text) enabled:active:text-(--paper)`
export const textAction = `${button} control-motion underline underline-offset-4 enabled:hover:bg-(--hover) enabled:active:bg-(--hover)`
const message = 'rounded-xl p-3 text-sm [overflow-wrap:anywhere]'
export const feedback = `${message} border-s-4 border-(--error-text) bg-(--error-paper) text-(--error-text)`
export const notice = `${message} bg-(--wash) text-(--ink)`
export const summaryAction = `${textAction} text-sm text-(--action-hover)`
export const dialogActions = 'mt-3 flex flex-wrap gap-2'
export const segmentOption =
  'grid min-h-11 cursor-pointer place-items-center rounded-xs border border-(--action-hover) px-2 text-sm font-bold text-(--action-hover) peer-checked:border-(--action) peer-checked:bg-(--action) peer-checked:text-(--paper) peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-(--focus) peer-disabled:cursor-not-allowed peer-disabled:opacity-[.68]'
export const authTitle =
  'font-(family-name:--display) text-2xl leading-tight font-bold tracking-[-.04em] text-(--balance) sm:text-[1.875rem]'
