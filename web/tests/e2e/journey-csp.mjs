// Jornada curta de CSP: acesso, cadastro e callback num servidor já no ar, sem stack nem contas.
import assert from 'node:assert/strict'

const json = (route, status, body) =>
  route.fulfill({ status, json: body, headers: { 'access-control-allow-origin': '*' } })

/** Reprova qualquer `securitypolicyviolation`. O build servido precisa ter URL e chave pública do Supabase. */
export async function browseCspJourney(browser, origin) {
  const context = await browser.newContext()
  const violations = []
  const authCalls = []
  try {
    await context.exposeFunction('reportViolation', violation => violations.push(violation))
    await context.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event =>
        window.reportViolation(`${event.effectiveDirective} ${event.blockedURI || 'inline'}`),
      )
    })
    // O Auth é interceptado: nada chega a um projeto real, e a CSP continua valendo antes da interceptação.
    await context.route('**/auth/v1/**', route => {
      const request = route.request()
      if (request.method() === 'OPTIONS') return route.fallback()
      authCalls.push(new URL(request.url()).pathname)
      return json(route, 400, { error_code: 'invalid_credentials', msg: 'Fixture' })
    })
    const page = await context.newPage()
    const open = async (path, heading) => {
      const response = await page.goto(`${origin}${path}`)
      const policy = response?.headers()['content-security-policy'] ?? ''
      assert.match(policy, /default-src 'self'/, `${path} foi servido sem a CSP.`)
      await page.getByRole('heading', { level: 1, name: heading }).waitFor()
      await page.evaluate(() => document.fonts.ready)
    }

    await open('/', 'Entre na sua conta')
    await page.getByLabel('Email', { exact: true }).fill('csp@example.test')
    await page.getByLabel('Senha', { exact: true }).fill('TestPass9!')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.getByRole('alert').waitFor()
    await page.getByRole('link', { name: 'Criar conta', exact: true }).click()
    await page.getByRole('heading', { level: 1, name: 'Crie sua conta' }).waitFor()
    await page.getByLabel('Senha', { exact: true }).fill('TestPass9!')

    await open('/auth/callback#token_hash=fixture&type=email', 'Confirme seu e-mail')
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click()
    await page.getByRole('alert').waitFor()

    assert.deepEqual(violations, [], 'A CSP bloqueou recursos.')
    assert(authCalls.includes('/auth/v1/token') && authCalls.includes('/auth/v1/verify'), 'O Auth não foi chamado.')
  } catch (error) {
    // A violação costuma ser a causa de um elemento que não aparece.
    if (violations.length) throw new Error(`A CSP bloqueou recursos: ${violations.join('; ')}`, { cause: error })
    throw error
  } finally {
    await context.close()
  }
}
