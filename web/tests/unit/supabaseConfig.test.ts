// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(`../../../supabase/${path}`, import.meta.url), 'utf8')

describe('configuração do Supabase', () => {
  // O fragmento não é enviado ao servidor, então o token não entra em log de requisição.
  it('o e-mail de confirmação leva o token no fragmento', () => {
    expect(read('templates/confirmation.html')).toContain(
      'href="{{ .SiteURL }}/auth/callback#token_hash={{ .TokenHash }}&type=email"',
    )
  })
})
