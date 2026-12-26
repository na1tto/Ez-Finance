import type { FinanceView } from './finance/shell/FinanceShell'

const currentPath = () => window.location.pathname
const searchParams = () => new URLSearchParams(window.location.search)

export const isDiagnosticsPath = () => currentPath() === '/diagnostico' || currentPath() === '/diagnostico/'
export const isAuthCallbackPath = () => currentPath() === '/auth/callback' || currentPath() === '/auth/callback/'
export const isSignupRequested = () => searchParams().get('acesso') === 'cadastro'

export function authLink(signup: boolean) {
  const url = new URL(window.location.href)
  if (signup) url.searchParams.set('acesso', 'cadastro')
  else url.searchParams.delete('acesso')
  url.pathname = '/'
  return url.pathname + url.search
}

export function pushAccess(signup: boolean) {
  window.history.pushState(null, '', authLink(signup))
}

// O token vem no fragmento, que não vai ao servidor. A query é aceita enquanto o template hospedado for o antigo.
export function authCallbackParams() {
  const fragment = new URLSearchParams(window.location.hash.slice(1))
  const params = fragment.get('token_hash') ? fragment : searchParams()
  return { tokenHash: params.get('token_hash') ?? '', type: params.get('type') ?? '' }
}

// Remove the single-use token from the address bar without adding a history entry.
export function clearAuthCallbackParams() {
  if (window.location.search || window.location.hash)
    window.history.replaceState(window.history.state, '', currentPath())
}

export const areaByView: Record<FinanceView, string> = {
  wallet: '',
  planning: 'planejamento',
  analytics: 'analises',
  transactions: 'lancamentos',
  settings: 'configuracoes',
}

export function viewFromUrl(): FinanceView {
  const area = searchParams().get('area')
  return (Object.keys(areaByView) as FinanceView[]).find(view => areaByView[view] === area) ?? 'wallet'
}

export function replaceArea(view: FinanceView) {
  const url = new URL(window.location.href)
  const area = areaByView[view]
  if (area) url.searchParams.set('area', area)
  else url.searchParams.delete('area')
  // Store only the destination for reloads, without creating new history entries for editor workflows.
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
}

export function clearArea() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('area')) return
  url.searchParams.delete('area')
  window.history.replaceState(window.history.state, '', url)
}
