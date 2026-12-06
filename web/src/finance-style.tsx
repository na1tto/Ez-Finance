export const panelEdge = 'border border-(--frame)'
export const panel = `rounded-lg bg-(--paper) ${panelEdge}`
export const heading = 'text-balance font-(family-name:--display) font-bold tracking-[-.04em] text-(--ink)'
export const title = `${heading} text-[clamp(1.625rem,1.2rem+1.25vw,2.25rem)] leading-[1.15]`
export const subtitle = `${heading} text-xl/[1.3]`
export const eyebrow = 'mb-1.5 text-xs font-bold uppercase tracking-[.04em] text-(--muted)'
export const fields = 'grid min-w-0 gap-3.5'
export const label = 'block text-sm font-bold'
export const field = 'mt-1.5 block min-h-11 w-full min-w-0 rounded-xs border border-(--control-line) bg-(--paper) px-3 py-2 text-base font-normal text-(--ink) placeholder:text-(--muted) aria-[invalid=true]:border-(--error-text) disabled:cursor-not-allowed disabled:opacity-[.68]'
const button = 'min-h-11 rounded-xs px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-[.68]'
export const primary = `${button} control-motion bg-(--action) text-(--paper) enabled:hover:bg-(--action-hover) enabled:active:bg-(--action-hover)`
export const secondary = `${button} control-motion border border-(--control-line) bg-(--canvas) text-(--action-hover) enabled:hover:bg-(--hover) enabled:active:bg-(--hover)`
export const destructive = `${button} control-motion destructive-motion bg-(--error-text) text-white enabled:hover:bg-(--error-hover) enabled:active:bg-(--error-hover)`
export const destructiveOutline = `${button} control-motion destructive-motion border border-(--error-text) bg-(--error-paper) text-(--error-text) enabled:hover:bg-(--error-text) enabled:hover:text-(--paper) enabled:active:bg-(--error-text) enabled:active:text-(--paper)`
export const textAction = `${button} control-motion underline underline-offset-4 enabled:hover:bg-(--hover) enabled:active:bg-(--hover)`
const message = 'rounded-xl p-3 text-sm [overflow-wrap:anywhere]'
export const feedback = `${message} border-s-4 border-(--error-text) bg-(--error-paper) text-(--error-text)`
export const notice = `${message} bg-(--wash) text-(--ink)`
export const dialogActions = 'mt-3 flex flex-wrap gap-2'

export function Brand() {
  return <div className="flex items-center gap-2.5 whitespace-nowrap font-(family-name:--display) font-bold text-(--balance)"><b className="rounded-sm bg-(--balance) px-2 py-1 text-base text-(--logo)">EZ$</b><span>Ez Finance</span></div>
}

export function ReceiptArt({ className }: { className: string }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 104 80" className={className}>
    <circle cx="52" cy="40" r="35" fill="var(--hover)" />
    <path d="M33 14h38v51l-5-4-5 4-5-4-5 4-5-4-5 4-4-4-4 4z" fill="var(--paper)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    <path d="M41 30h22M41 38h22M41 49h12m5 0h5M22 53v10m-5-5h10m50-35h10m-5-5v10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
}
