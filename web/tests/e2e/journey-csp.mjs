// Jornadas de CSP num servidor já no ar, sem stack nem contas: Auth e /v1 são interceptados.
import assert from 'node:assert/strict'
import { amountField, chooseCategory, selectors } from './selectors.mjs'

const json = (route, status, body) =>
  route.fulfill({ status, json: body, headers: { 'access-control-allow-origin': '*' } })

/** Roda `journey` num contexto limpo e reprova qualquer `securitypolicyviolation`. */
async function withoutViolations(browser, origin, journey) {
  const context = await browser.newContext()
  const violations = []
  try {
    await context.exposeFunction('reportViolation', violation => violations.push(violation))
    await context.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event =>
        window.reportViolation(`${event.effectiveDirective} ${event.blockedURI || 'inline'}`),
      )
    })
    const page = await context.newPage()
    const open = async (path, heading) => {
      const response = await page.goto(`${origin}${path}`)
      const policy = response?.headers()['content-security-policy'] ?? ''
      assert.match(policy, /default-src 'self'/, `${path} foi servido sem a CSP.`)
      await heading.waitFor()
      await page.evaluate(() => document.fonts.ready.then(() => null))
    }
    await journey({ context, page, open })
    assert.deepEqual(violations, [], 'A CSP bloqueou recursos.')
  } catch (error) {
    // A violação costuma ser a causa de um elemento que não aparece.
    if (violations.length) throw new Error(`A CSP bloqueou recursos: ${violations.join('; ')}`, { cause: error })
    throw error
  } finally {
    await context.close()
  }
}

/** Acesso, cadastro e callback. O build servido precisa ter URL e chave pública do Supabase. */
export function browseCspJourney(browser, origin) {
  return withoutViolations(browser, origin, async ({ context, page, open }) => {
    const authCalls = []
    // Nada chega a um projeto real, e a CSP continua valendo antes da interceptação.
    await context.route('**/auth/v1/**', route => {
      const request = route.request()
      if (request.method() === 'OPTIONS') return route.fallback()
      authCalls.push(new URL(request.url()).pathname)
      return json(route, 400, { error_code: 'invalid_credentials', msg: 'Fixture' })
    })
    const title = name => page.getByRole('heading', { level: 1, name })

    await open('/', title('Bom te ver de novo'))
    await page.getByLabel('E-mail', { exact: true }).fill('csp@example.test')
    await page.getByLabel('Senha', { exact: true }).fill('TestPass9!')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.getByRole('alert').waitFor()
    await page.getByRole('link', { name: 'Criar conta', exact: true }).click()
    await title('Vamos começar').waitFor()
    await page.getByLabel('Senha', { exact: true }).fill('TestPass9!')

    await open('/auth/callback#token_hash=fixture&type=email', title('Confirme seu e-mail'))
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click()
    await page.getByRole('alert').waitFor()
    assert(authCalls.includes('/auth/v1/token') && authCalls.includes('/auth/v1/verify'), 'O Auth não foi chamado.')
  })
}

const userId = '11111111-1111-4111-8111-111111111111'
const user = {
  id: userId,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'csp@example.test',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
}

// Sessão fictícia: a assinatura não vale nada, e só o Auth interceptado a aceita.
function fixtureSession() {
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const expiresAt = Math.floor(Date.now() / 1000) + 3600
  const claims = { sub: userId, exp: expiresAt, role: 'authenticated' }
  return {
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}.fixture`,
    refresh_token: 'fixture',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    user,
  }
}

function monthOf(month, created) {
  const items = [
    ['a', 'Mercado', 45000, 'expense-food', 'expense'],
    ['b', 'Ônibus', 12000, 'expense-transport', 'expense'],
    ['c', 'Salário', 500000, 'income-salary', 'income'],
  ].map(([digit, description, amountCents, categoryId, kind]) => ({
    id: `2222222${digit}-2222-4222-8222-222222222222`,
    description,
    amountCents,
    categoryId,
    kind,
    occurredOn: `${month}-01`,
  }))
  items.push(...created.filter(item => item.occurredOn.startsWith(month)))
  const sum = kind => items.filter(item => item.kind === kind).reduce((total, item) => total + item.amountCents, 0)
  const [incomeCents, expenseCents] = [sum('income'), sum('expense')]
  return { month, items, totals: { incomeCents, expenseCents, balanceCents: incomeCents - expenseCents } }
}

/** Tela financeira: barras da Carteira e das Análises, anéis do Planejamento, painel do limite, editor e Toast, com tamanho e tempo vindos de `style`. */
export function browseFinanceCspJourney(browser, origin) {
  return withoutViolations(browser, origin, async ({ context, page, open }) => {
    const created = []
    const saved = []
    const unexpected = []
    await context.addInitScript(
      session => localStorage.setItem('ez-finance-local-auth-v1', session),
      JSON.stringify(fixtureSession()),
    )
    await context.route('**/auth/v1/**', route => json(route, 200, user))
    await context.route(`${origin}/v1/**`, route => {
      const request = route.request()
      const url = new URL(request.url())
      if (request.method() === 'GET' && url.pathname === '/v1/monthly') {
        return json(route, 200, monthOf(url.searchParams.get('month'), created))
      }
      if (request.method() === 'GET' && url.pathname === '/v1/budgets') {
        const limits = [
          { categoryId: 'expense-food', limitCents: 40000 },
          { categoryId: 'expense-transport', limitCents: 30000 },
        ]
        return json(route, 200, { month: url.searchParams.get('month'), limits })
      }
      if (request.method() === 'PUT' && url.pathname === '/v1/budgets/expense-food') {
        saved.push(request.postDataJSON())
        return json(route, 200, { ...request.postDataJSON(), categoryId: 'expense-food' })
      }
      if (request.method() === 'POST' && url.pathname === '/v1/expenses') {
        const item = { ...request.postDataJSON(), kind: 'expense' }
        created.push(item)
        return json(route, 201, item)
      }
      unexpected.push(`${request.method()} ${url.pathname}`)
      return json(route, 404, { code: 'not_found' })
    })

    // Uma faixa sem movimento tem 0% de propósito; as demais precisam aparecer.
    const checkBars = async (area, minimum) => {
      // As barras da Carteira crescem ao aparecer: mede a largura final.
      await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished)))
      const bars = await page.locator('[style*="%"]').evaluateAll(nodes =>
        nodes
          // Variável, como a largura de partida da animação, não é o tamanho da barra.
          .filter(node => !/(?:^|;\s*)(?!--)[\w-]+: 0%/.test(node.getAttribute('style')))
          .map(node => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })),
      )
      assert(bars.length >= minimum, `${area}: ${bars.length} barras com valor, esperadas ao menos ${minimum}.`)
      assert(
        bars.every(bar => bar.width > 0 && bar.height > 0),
        `${area}: barra sem tamanho: ${JSON.stringify(bars)}`,
      )
    }
    const button = name => page.getByRole('button', { name, exact: true })

    await open('/?area=analises', page.getByRole('list', { name: 'Movimentação por faixa de dias' }))
    // Duas categorias e, na primeira faixa de dias, entrada e saída.
    await checkBars('Análises', 4)
    await open('/?area=planejamento', page.getByRole('heading', { name: 'Com limite', exact: true }))
    // O do total, o de Alimentação, que passou do limite, e o de Transporte. A animação parte de uma variável em `style`.
    const rings = await page.locator('[data-ring-share]').evaluateAll(nodes =>
      nodes.map(node => ({
        share: node.dataset.ringShare,
        width: node.getBoundingClientRect().width,
        from: getComputedStyle(node).getPropertyValue('--ring-from'),
      })),
    )
    assert.deepEqual(
      rings.map(ring => [ring.share, ring.from]),
      [
        ['81', '0 100'],
        ['100', '0 100'],
        ['40', '0 100'],
      ],
    )
    assert(
      rings.every(ring => ring.width > 0),
      `Planejamento: anel sem tamanho: ${JSON.stringify(rings)}`,
    )
    await page.locator('#limit-expense-food').click()
    const limit = page.getByRole('dialog', { name: 'Limite de Alimentação', exact: true })
    assert((await limit.boundingBox())?.width > 0, 'O painel do limite está sem tamanho.')
    await limit.getByLabel('Quanto por mês?', { exact: true }).fill('500,00')
    await limit.getByRole('button', { name: 'Salvar limite', exact: true }).click()
    await page.getByRole('status').filter({ hasText: 'Limite salvo.' }).waitFor()
    await limit.waitFor({ state: 'hidden' })
    assert.deepEqual(
      saved.map(item => item.limitCents),
      [50000],
    )
    await open('/', page.getByRole('heading', { name: 'Maiores gastos' }))
    await checkBars('Carteira', 2)

    await button('Registrar').click()
    const dialog = page.locator(selectors.transactionDialog)
    const [panelInk, pageInk] = await dialog.evaluate(node =>
      [node, document.querySelector('.stage')].map(element => getComputedStyle(element).color),
    )
    assert.equal(panelInk, pageInk, 'O painel não usa a cor de texto da página.')
    await dialog.getByLabel('Descrição', { exact: true }).fill('Fixture de CSP')
    await amountField(page).fill('1234')
    await chooseCategory(page, 'expense-food')
    await dialog.getByRole('button', { name: 'Salvar despesa', exact: true }).click()
    const countdown = page.locator('.toast-countdown')
    await countdown.waitFor()
    const toast = await countdown.evaluate(node => ({
      text: node.closest('[role="status"]').textContent,
      height: node.getBoundingClientRect().height,
      duration: getComputedStyle(node).animationDuration,
    }))
    assert.equal(toast.text, 'Despesa salva.')
    assert(toast.height > 0, 'O Toast está sem a barra de contagem.')
    assert.equal(toast.duration, '2s', 'A duração do Toast não foi aplicada.')
    assert.equal(created.length, 1)
    assert.deepEqual(unexpected, [], 'Chamadas inesperadas à API.')
  })
}
