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

  it('troca de senha exige reautenticação recente', () => {
    expect(read('config.toml')).toMatch(/^secure_password_change = true\s*$/m)
  })

  it('não libera redirect para uma rota que a web não tem', () => {
    expect(read('config.toml')).not.toContain('/auth/reset-password')
  })
})
