// Regra única da chave que pode ir para o navegador: usada pelo cliente do Auth e pelo `vite build`.
import * as v from 'valibot'

const JwtSchema = v.looseObject({ role: v.optional(v.unknown()) })

/** `privileged` dá acesso além do de visitante; `unreadable` não é chave publishable nem JWT. */
export type KeyKind = 'public' | 'privileged' | 'unreadable'

export function keyKind(key: string): KeyKind {
  if (key.startsWith('sb_publishable_')) return 'public'
  if (key.startsWith('sb_secret_')) return 'privileged'
  try {
    const payload: unknown = JSON.parse(atob((key.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/')))
    if (!v.is(JwtSchema, payload)) return 'unreadable'
    return payload.role === 'anon' ? 'public' : 'privileged'
  } catch {
    return 'unreadable'
  }
}
