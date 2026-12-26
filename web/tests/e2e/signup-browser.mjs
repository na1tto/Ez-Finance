import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const authOrigin = process.env.EZ_WEB_TEST_AUTH_ORIGIN ?? 'http://127.0.0.1:55321'
process.env.VITE_SUPABASE_URL = authOrigin
process.env.VITE_SUPABASE_PUBLIC_KEY = process.env.EZ_WEB_TEST_PUBLIC_KEY ?? 'sb_publishable_e2e_public_key'
const root = fileURLToPath(new URL('../../', import.meta.url))
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0 } })
let browser
let context
let callbackContext
const log = { unexpected: [], calls: [] }
try {
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch()
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  const output = process.env.EZ_WEB_TEST_SCREENSHOTS
  const address = `signup-${Date.now()}@example.test`
  const callbackUrl = `${process.env.EZ_WEB_TEST_APP_ORIGIN ?? origin}/auth/callback`
  const validPassword = 'TestPass9!'
  const callbacks = []
  let verifyMode = 'success'
  let signupMode = 'success'
  let loginMode = 'failure'
  // Enquanto existir, cadastro e entrada ficam sem resposta: é o estado "enviando".
  let pending = null
  const hold = () => {
    let release
    pending = new Promise(resolve => (release = resolve))
    return () => {
      pending = null
      release()
    }
  }
  const accountATokenHash = 'fixture-account-a-token-hash'
  const accountAToken = 'fixture-account-a-access-token'
  const accountAId = 'fixture-account-a-id'
  const accountBToken = 'fixture-account-b-token'
  const accountBId = 'fixture-account-b-id'
  const userByAuthorization = new Map([
    [`Bearer ${accountAToken}`, accountAId],
    [`Bearer ${accountBToken}`, accountBId],
    ['Bearer fixture-signup-session', 'unexpected-signup-user'],
  ])

  async function routeAuth(route, phase) {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin && !url.pathname.startsWith('/v1/')) return route.continue()
    if (url.origin === authOrigin && request.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': origin,
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
        },
      })
    const key = `${request.method()} ${url.pathname}`
    const loggedCall = {
      phase,
      endpoint: key,
      page: request.frame()?.url()?.split('?')[0] ?? 'unknown',
      requestOrigin: url.origin,
    }
    if (url.origin === origin && key === 'GET /v1/monthly') {
      const authorization = await request.headerValue('authorization')
      const identity =
        authorization === `Bearer ${accountBToken}`
          ? accountBId
          : authorization === `Bearer ${accountAToken}`
            ? accountAId
            : authorization === 'Bearer fixture-signup-session'
              ? 'unexpected-signup-user'
              : 'not-account-b'
      Object.assign(loggedCall, { identity, authorized: Boolean(authorization) })
    }
    log.calls.push(loggedCall)
    if (url.origin === authOrigin && key === 'POST /auth/v1/signup') {
      const payload = request.postDataJSON()
      assert.equal(payload.email, address)
      assert.equal(payload.password, validPassword)
      assert.equal(new URL(request.url()).searchParams.get('redirect_to'), callbackUrl)
      callbacks.push(new URL(request.url()).searchParams.get('redirect_to'))
      await pending
      if (signupMode === 'network') return route.abort('connectionreset')
      if (signupMode === 'auth-error')
        return route.fulfill({ status: 422, json: { code: 422, error_code: 'weak_password', msg: 'Weak password' } })
      if (signupMode === 'delayed') await new Promise(resolve => setTimeout(resolve, 250))
      if (signupMode === 'repeat')
        return route.fulfill({ json: { user: { id: 'existing-user', email: address, identities: [] }, session: null } })
      if (signupMode === 'unexpected-session')
        return route.fulfill({
          json: {
            user: { id: 'unexpected-signup-user', email: address },
            access_token: 'fixture-signup-session',
            refresh_token: 'fixture-signup-refresh',
            token_type: 'bearer',
            expires_in: 3600,
          },
        })
      return route.fulfill({ json: { user: { id: 'test-user', email: address }, session: null } })
    }
    if (url.origin === authOrigin && key === 'POST /auth/v1/verify') {
      if (verifyMode === 'network') return route.abort('connectionreset')
      if (verifyMode === 'invalid' || verifyMode === 'reused')
        return route.fulfill({
          status: 403,
          json: {
            code: 403,
            error_code: verifyMode === 'reused' ? 'otp_already_used' : 'otp_expired',
            msg: 'Token expired or already used',
          },
        })
      const payload = request.postDataJSON()
      assert.equal(payload.type, 'email')
      assert.equal(payload.token_hash, accountATokenHash)
      return route.fulfill({
        json: {
          user: { id: accountAId, email: address },
          access_token: accountAToken,
          refresh_token: 'fixture-account-a-refresh',
          token_type: 'bearer',
          expires_in: 3600,
        },
      })
    }
    if (url.origin === authOrigin && key === 'POST /auth/v1/logout') return route.fulfill({ status: 204 })
    if (
      url.origin === authOrigin &&
      key === 'POST /auth/v1/token' &&
      url.searchParams.get('grant_type') === 'password'
    ) {
      await pending
      if (loginMode === 'account-a')
        return route.fulfill({
          json: {
            access_token: accountAToken,
            refresh_token: 'fixture-account-a-refresh',
            token_type: 'bearer',
            expires_in: 3600,
            user: { id: accountAId, email: address },
          },
        })
      if (loginMode === 'account-b')
        return route.fulfill({
          json: {
            access_token: accountBToken,
            refresh_token: 'fixture-account-b-refresh',
            token_type: 'bearer',
            expires_in: 3600,
            user: { id: accountBId, email: 'account-b@example.test' },
          },
        })
      return route.fulfill({
        status: 400,
        json: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
      })
    }
    if (url.origin === authOrigin && key === 'GET /auth/v1/user') {
      const authorization = await request.headerValue('authorization')
      const userId = userByAuthorization.get(authorization)
      if (!userId) {
        log.calls.push({ phase, endpoint: 'IDENTITY_REJECTED' })
        return route.fulfill({ status: 401, json: { code: 401, error_code: 'invalid_token', msg: 'Invalid token' } })
      }
      log.calls.push({ phase, endpoint: 'IDENTITY_CHECK', identity: userId })
      return route.fulfill({ json: { id: userId, email: userId === accountBId ? 'account-b@example.test' : address } })
    }
    if (url.origin === origin && key === 'GET /v1/monthly') {
      return route.fulfill({ status: 503, json: {} })
    }
    log.unexpected.push(key)
    return route.abort()
  }
  await context.route('**/*', route => routeAuth(route, 'signup'))

  const heading = name => page.getByRole('heading', { level: 1, name })
  const email = page.getByLabel('E-mail', { exact: true })
  const password = page.getByLabel('Senha', { exact: true })
  const repeat = page.getByLabel('Confirme a senha', { exact: true })
  const signup = page.getByRole('button', { name: 'Criar conta', exact: true })
  const outputShot = async name => {
    if (!output) return
    await mkdir(output, { recursive: true })
    await page.screenshot({ path: join(output, `${name}.png`), fullPage: true })
  }

  const layout = async pageToCheck => {
    for (const [width, height] of [
      [320, 740],
      [1280, 900],
    ]) {
      await pageToCheck.setViewportSize({ width, height })
      await pageToCheck.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)))
      assert(await pageToCheck.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      assert.equal(Math.round((await pageToCheck.locator('.auth-card').boundingBox()).width), width === 320 ? 296 : 420)
      // O fundo da entrada cobre a tela inteira: sem margem em volta nem faixa abaixo.
      assert(
        await pageToCheck.locator('.auth-frame').evaluate(node => {
          const { left, top, right, bottom } = node.getBoundingClientRect()
          const { clientWidth, scrollHeight } = document.documentElement
          return left === 0 && top === 0 && right === clientWidth && Math.ceil(bottom) >= scrollHeight
        }),
        'O fundo da entrada deve cobrir a tela inteira.',
      )
    }
  }
  const waitForCalls = async (predicate, label) => {
    const deadline = Date.now() + 5000
    while (!predicate()) {
      if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}.`)
      await new Promise(resolve => setTimeout(resolve, 20))
    }
  }

  // Exigência do dono: o cartão tem a mesma altura em todos os estados, e nada dentro dele empurra o botão.
  async function sameCardHeight() {
    // Toda mensagem que pode ocupar o espaço do erro (AccessScreen, useSession, signup e sessionHelpers).
    // Mensagem nova entra aqui: é o que garante que ela cabe.
    const warnings = ['A revogação remota não foi confirmada.', 'O navegador não permitiu limpar o armazenamento.']
    const entering = [
      'Não foi possível entrar. Confira o email e a senha da conta de teste.',
      'O serviço de entrada está indisponível. Tente novamente.',
      'Não foi possível verificar a sessão. Tente novamente.',
      ...['Sua sessão expirou. Entre novamente.', 'Entre novamente para continuar.'].flatMap(reason => [
        reason,
        ...warnings.map(warning => `${reason} ${warning}`),
      ]),
      ...warnings,
    ]
    const creating = [
      'O cadastro local não está disponível.',
      'Saia da conta atual antes de iniciar um novo cadastro.',
      'A senha não atende aos requisitos configurados. Use 8 ou mais caracteres, com maiúscula, minúscula, número e símbolo.',
      'Não foi possível concluir o cadastro. Verifique os dados e tente novamente.',
      'O provedor concluiu o cadastro sem exigir confirmação. O acesso foi bloqueado; revise a configuração local de confirmação.',
      'Não foi possível concluir o cadastro. Verifique sua conexão e tente novamente.',
      'Não foi possível concluir o cadastro. Tente novamente.',
    ]
    for (const [width, height, scrolls] of [
      [1280, 900, false],
      [1536, 730, false],
      [1366, 650, false],
      [390, 844, false],
      [320, 568, true],
    ]) {
      const sized = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' })
      try {
        await sized.route('**/*', route => routeAuth(route, 'card-height'))
        const card = await sized.newPage()
        const states = []
        const measure = async state => {
          const box = await card.locator('.auth-card').evaluate(node => {
            const { top, height } = node.getBoundingClientRect()
            const submit = node.querySelector('[type=submit]')
            const { scrollWidth, scrollHeight } = document.documentElement
            return {
              height,
              submitTop: submit ? submit.getBoundingClientRect().top - top : null,
              overflow: scrollWidth > innerWidth,
              scrolls: scrollHeight > innerHeight,
            }
          })
          states.push({ state, ...box })
          if (!output) return
          await mkdir(output, { recursive: true })
          await card.screenshot({ path: join(output, `login-${state}-${width}x${height}.png`), fullPage: true })
        }
        // A mensagem real abre o espaço do erro; as outras entram no mesmo elemento.
        const measureErrors = async (state, messages) => {
          const alert = card.getByRole('alert')
          await alert.waitFor()
          assert(messages.includes(await alert.textContent()), `Mensagem fora da lista: ${await alert.textContent()}`)
          for (const message of messages.toSorted((a, b) => a.length - b.length)) {
            await alert.evaluate((node, text) => (node.firstChild.data = text), message)
            const { height, submitTop } = states[0]
            await measure(state)
            const last = states.at(-1)
            assert.deepEqual([last.height, last.submitTop], [height, submitTop], `${width}px não comporta: ${message}`)
          }
        }
        const label = name => card.getByLabel(name, { exact: true })
        const submit = name => card.getByRole('button', { name, exact: true }).click()
        const fill = async () => {
          await label('E-mail').fill(address)
          await label('Senha').fill(validPassword)
          const second = label('Confirme a senha')
          if (await second.count()) await second.fill(validPassword)
        }

        await card.goto(origin)
        await card.getByRole('heading', { name: 'Bom te ver de novo' }).waitFor()
        await card.evaluate(() => document.fonts.ready.then(() => null))
        await measure('entrar')
        await fill()
        let release = hold()
        await submit('Entrar')
        await card.getByRole('button', { name: 'Entrando…' }).waitFor()
        await measure('entrando')
        release()
        await measureErrors('entrar-erro', entering)

        await card.getByRole('link', { name: 'Criar conta', exact: true }).click()
        await card.getByRole('heading', { name: 'Vamos começar' }).waitFor()
        await measure('criar')
        await submit('Criar conta')
        await measure('criar-pendencias')
        await fill()
        signupMode = 'unexpected-session'
        release = hold()
        await submit('Criar conta')
        await card.getByRole('button', { name: 'Criando conta…' }).waitFor()
        await measure('criando')
        release()
        await measureErrors('criar-erro', creating)
        signupMode = 'success'
        await submit('Criar conta')
        await card.getByRole('heading', { name: 'Verifique seu e-mail' }).waitFor()
        await measure('confirmacao')
        await card.goto(`${origin}/auth/callback#token_hash=${accountATokenHash}&type=email`)
        await card.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
        await measure('link-de-confirmacao')

        const heights = [...new Set(states.map(state => state.height))]
        console.log(`OK card height ${width}x${height}: ${heights.join(', ')}px in ${states.length} measures.`)
        assert.equal(heights.length, 1, `O cartão mudou de altura: ${JSON.stringify(states)}`)
        assert(!states.some(state => state.overflow), `Rolagem horizontal em ${width}px.`)
        if (!scrolls) assert(!states.some(state => state.scrolls), `A página não pode rolar em ${width}x${height}.`)
      } finally {
        signupMode = 'success'
        await sized.close()
      }
    }
  }

  await page.goto(origin)
  await heading('Bom te ver de novo').waitFor()
  // Os brilhos do fundo se movem; a onda do canto nunca, e nada se move com movimento reduzido.
  const running = selector => page.locator(selector).evaluate(node => node.getAnimations({ subtree: true }).length)
  assert((await running('.auth-backdrop')) > 0, 'Os brilhos do fundo devem se mover.')
  assert.equal(await running('.auth-wave'), 0, 'A onda do canto deve ficar parada.')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await running('.auth-backdrop'), 0, 'Movimento reduzido deve parar o fundo.')
  await page.emulateMedia({ reducedMotion: null })
  assert.equal(await page.locator('.auth-switched').count(), 0, 'A primeira visita aparece pronta.')
  await page.evaluate(() => (window.samePage = true))
  await page.getByRole('link', { name: 'Criar conta', exact: true }).press('Enter')
  await heading('Vamos começar').waitFor()
  await page.goBack()
  await heading('Bom te ver de novo').waitFor()
  await page.goForward()
  await heading('Vamos começar').waitFor()
  assert(await page.evaluate(() => window.samePage), 'Trocar entre entrar e criar conta não recarrega a página.')
  await page.waitForFunction(() => document.activeElement?.id === 'access-title')
  // Trocar de aba desliza a pílula e cruza os textos em 280 ms; com movimento reduzido, a troca é direta.
  const switchTo = name =>
    page.getByRole('link', { name, exact: true }).evaluate(link => {
      const card = link.closest('.auth-card')
      link.click()
      return card
        .getAnimations({ subtree: true })
        .map(({ animationName, effect }) => `${animationName} ${effect.getTiming().duration}`)
    })
  for (const name of ['Entrar', 'Criar conta']) {
    const played = await switchTo(name)
    for (const expected of ['auth-pill 280', 'auth-now 280', 'auth-away 100', 'auth-pair 280'])
      assert(played.includes(expected), `Movimento ausente ao trocar para "${name}": ${expected}.`)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const name of ['Entrar', 'Criar conta']) assert.deepEqual(await switchTo(name), [])
  await page.emulateMedia({ reducedMotion: null })
  assert.equal(await password.getAttribute('autocomplete'), 'new-password')
  assert.equal(await repeat.getAttribute('autocomplete'), 'new-password')
  // O botão fica sempre ativo: com pendência nada é enviado, o alerta diz o que falta e o foco vai ao campo.
  const blocked = async (missing, target) => {
    assert(await signup.isEnabled(), 'O botão de criar conta só fica desativado durante o envio.')
    await signup.click()
    assert.equal(await page.getByRole('alert').textContent(), `Falta: ${missing}.`)
    assert(await target.evaluate(el => el === document.activeElement), `Foco após "${missing}".`)
    assert.equal(log.calls.filter(call => call.endpoint === 'POST /auth/v1/signup').length, 0, 'Nada pode ser enviado.')
  }
  await blocked('e-mail válido, 8 caracteres, maiúscula, minúscula, número, símbolo, senhas iguais', email)
  await email.fill(address)
  await password.fill('weak')
  await blocked('8 caracteres, maiúscula, número, símbolo, senhas iguais', password)
  await password.fill('TestPass9!')
  await blocked('senhas iguais', repeat)
  // Símbolo que a política do Supabase local não aceita.
  await password.fill('TestPass9§')
  await repeat.fill('TestPass9§')
  await blocked('símbolo', password)
  await password.fill('TestPass9!')
  for (const different of ['OtherPass9!', 'TestPass9! ']) {
    await repeat.fill(different)
    await blocked('senhas iguais', repeat)
  }
  await repeat.fill('TestPass9!')
  assert.equal(await page.getByRole('alert').count(), 0)
  await page.keyboard.press('Tab')
  assert(await page.getByRole('button', { name: 'Mostrar senha' }).evaluate(el => el === document.activeElement))
  await page.keyboard.press('Tab')
  assert(await signup.evaluate(el => el === document.activeElement))
  signupMode = 'delayed'
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Criando conta…' }).waitFor()
  await page.locator('form').evaluate(form => form.requestSubmit())
  await page.getByRole('heading', { name: 'Verifique seu e-mail' }).waitFor()
  assert.equal(
    log.calls.filter(call => call.phase === 'signup' && call.endpoint === 'POST /auth/v1/signup').length,
    1,
    'Concurrent submission must issue one signup request.',
  )
  signupMode = 'success'
  assert.deepEqual(callbacks, [callbackUrl])
  assert.equal(
    await page.locator('.auth-ring').evaluate(ring => getComputedStyle(ring).animationName),
    'auth-ring',
    'A confirmação abre desenhando o anel.',
  )
  await layout(page)
  await outputShot('signup-confirmation')

  // A fresh browser context ensures a previous authenticated session cannot leak in.
  callbackContext = await browser.newContext({ viewport: { width: 320, height: 740 } })
  await callbackContext.route('**/*', route => routeAuth(route, 'callback'))
  const callback = await callbackContext.newPage()
  await callback.goto(`${origin}/auth/callback#token_hash=${accountATokenHash}&type=email`)
  await callback.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
  await layout(callback)
  assert.equal(
    log.calls.filter(call => call.phase === 'callback' && call.endpoint === 'POST /auth/v1/verify').length,
    0,
    'Ao abrir o link, a confirmação não pode ser consumida antes de ação explícita.',
  )
  assert.equal(
    await callback.getByRole('heading', { name: 'Confirme seu e-mail' }).evaluate(el => el === document.activeElement),
    true,
  )
  await callback.getByRole('button', { name: 'Confirmar e-mail' }).press('Enter')
  await callback.getByRole('heading', { name: 'E-mail confirmado' }).waitFor()
  assert.equal(new URL(callback.url()).search + new URL(callback.url()).hash, '')
  assert.equal(
    log.calls.filter(call => call.phase === 'callback' && call.endpoint === 'POST /auth/v1/verify').length,
    1,
  )
  // Confirmar não entra na conta (login CSRF): a sessão temporária é encerrada e nada é guardado.
  const storedSession = () => localStorage.getItem('ez-finance-local-auth-v1')
  assert.equal(await callback.evaluate(storedSession), null)
  assert(log.calls.some(call => call.phase === 'callback' && call.endpoint === 'POST /auth/v1/logout'))
  await callback.getByRole('link', { name: 'Ir para entrada' }).press('Enter')
  assert.equal(new URL(callback.url()).pathname, '/')
  await callback.getByRole('heading', { name: 'Bom te ver de novo' }).waitFor()
  assert.equal(await callback.evaluate(storedSession), null)
  assert.equal(
    log.calls.some(call => call.phase === 'callback' && call.endpoint === 'GET /v1/monthly'),
    false,
  )
  loginMode = 'account-a'
  await callback.getByLabel('E-mail', { exact: true }).fill(address)
  await callback.getByLabel('Senha', { exact: true }).fill(validPassword)
  await callback.getByRole('button', { name: 'Entrar', exact: true }).click()
  await callback.getByRole('heading', { name: 'Resumo mensal' }).waitFor()
  loginMode = 'failure'
  await waitForCalls(
    () => log.calls.some(call => call.phase === 'callback' && call.endpoint === 'GET /v1/monthly'),
    'monthly read after identity verification',
  )
  const callbackCalls = log.calls.filter(call => call.phase === 'callback')
  const identityCheckIndex = callbackCalls.findIndex(
    call => call.endpoint === 'IDENTITY_CHECK' && call.identity === accountAId,
  )
  const monthlyIndex = callbackCalls.findIndex(call => call.endpoint === 'GET /v1/monthly')
  console.log('TRACE callback requests', JSON.stringify(callbackCalls))
  assert(identityCheckIndex >= 0, 'A identidade de A deve ser confirmada.')
  assert(monthlyIndex > identityCheckIndex, 'A confirmação de identidade deve preceder a primeira leitura mensal.')
  assert.equal(
    callbackCalls[monthlyIndex].identity,
    accountAId,
    'A primeira leitura mensal deve usar a identidade confirmada.',
  )
  if (output) {
    await mkdir(output, { recursive: true })
    await callback.setViewportSize({ width: 320, height: 740 })
    await callback.screenshot({ path: join(output, 'signup-confirmed-320.png'), fullPage: true })
    await callback.setViewportSize({ width: 1280, height: 900 })
    await callback.screenshot({ path: join(output, 'signup-confirmed-1280.png'), fullPage: true })
  }

  for (const mode of ['invalid', 'reused', 'network']) {
    verifyMode = mode
    const failedContext = await browser.newContext({ viewport: { width: 320, height: 740 } })
    try {
      await failedContext.route('**/*', route => routeAuth(route, 'callback-failure'))
      const failedPage = await failedContext.newPage()
      const verifyCountBefore = log.calls.filter(
        call => call.phase === 'callback-failure' && call.endpoint === 'POST /auth/v1/verify',
      ).length
      // Formato antigo, na query: aceito enquanto o template hospedado não for atualizado.
      await failedPage.goto(`${origin}/auth/callback?token_hash=${accountATokenHash}&type=email#private-fragment`)
      await failedPage.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
      await failedPage.waitForFunction(() => location.search === '' && location.hash === '', null, { timeout: 5000 })
      assert.equal(new URL(failedPage.url()).search === '' && new URL(failedPage.url()).hash === '', true)
      assert.equal(
        log.calls.filter(call => call.phase === 'callback-failure' && call.endpoint === 'POST /auth/v1/verify').length,
        verifyCountBefore,
        'Nenhum verify antes do clique explícito.',
      )
      await failedPage.getByRole('button', { name: 'Confirmar e-mail' }).press('Enter')
      await failedPage.getByRole('alert').waitFor()
      assert.equal(
        log.calls.filter(call => call.phase === 'callback-failure' && call.endpoint === 'POST /auth/v1/verify').length,
        verifyCountBefore + 1,
        'O clique explícito deve emitir exatamente um verify.',
      )
      assert.equal(await failedPage.getByRole('heading', { name: 'Confirme seu e-mail' }).count(), 1)
    } finally {
      verifyMode = 'success'
      await failedContext.close()
    }
  }
  const unexpectedTypeContext = await browser.newContext({ viewport: { width: 320, height: 740 } })
  try {
    await unexpectedTypeContext.route('**/*', route => routeAuth(route, 'callback-unexpected-type'))
    const unexpectedTypePage = await unexpectedTypeContext.newPage()
    await unexpectedTypePage.goto(
      `${origin}/auth/callback?token_hash=${accountATokenHash}&type=recovery#private-fragment`,
    )
    await unexpectedTypePage.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
    await unexpectedTypePage.waitForFunction(() => location.search === '' && location.hash === '', null, {
      timeout: 5000,
    })
    assert.equal(await unexpectedTypePage.getByRole('button', { name: 'Confirmar e-mail' }).isDisabled(), true)
    assert.equal(
      await unexpectedTypePage.getByRole('status').innerText(),
      'Link inválido. Solicite um novo e-mail de confirmação.',
    )
    assert.equal(
      log.calls.some(call => call.phase === 'callback-unexpected-type' && call.endpoint === 'POST /auth/v1/verify'),
      false,
    )
  } finally {
    await unexpectedTypeContext.close()
  }

  loginMode = 'account-b'
  const priorContext = await browser.newContext()
  try {
    await priorContext.route('**/*', route => routeAuth(route, 'prior-session'))
    const priorPage = await priorContext.newPage()
    const bRequestsStart = log.calls.length
    await priorPage.goto(origin)
    await priorPage.getByRole('heading', { name: 'Bom te ver de novo' }).waitFor()
    for (const authorization of [null, 'Bearer fixture-unknown-token']) {
      const status = await priorPage.evaluate(
        async ({ authOrigin, publicKey, authorization }) => {
          const headers = { apikey: publicKey }
          if (authorization) headers.authorization = authorization
          return (await fetch(`${authOrigin}/auth/v1/user`, { headers })).status
        },
        { authOrigin, publicKey: process.env.VITE_SUPABASE_PUBLIC_KEY, authorization },
      )
      assert.equal(status, 401, 'The Auth mock must reject missing or unknown bearer credentials.')
    }
    await priorPage.getByLabel('E-mail', { exact: true }).fill('account-b@example.test')
    await priorPage.getByLabel('Senha', { exact: true }).fill('FixtureAccountB9!')
    await priorPage.getByRole('button', { name: 'Entrar', exact: true }).click()
    await priorPage.getByRole('heading', { name: 'Resumo mensal' }).waitFor()
    await waitForCalls(
      () =>
        log.calls
          .slice(bRequestsStart)
          .some(call => call.phase === 'prior-session' && call.endpoint === 'GET /v1/monthly'),
      'account B monthly read',
    )
    const authenticatedRequests = log.calls.slice(bRequestsStart)
    const bIdentityChecks = authenticatedRequests.filter(
      call => call.phase === 'prior-session' && call.endpoint === 'GET /auth/v1/user',
    )
    assert(bIdentityChecks.length > 0)
    const bIdentityResults = authenticatedRequests.filter(
      call => call.phase === 'prior-session' && call.endpoint === 'IDENTITY_CHECK',
    )
    assert(
      bIdentityResults.some(call => call.identity === accountBId),
      'The intercepted GET /auth/v1/user must authenticate account B.',
    )
    const bMonthlyBeforeCallback = authenticatedRequests.filter(
      call => call.phase === 'prior-session' && call.endpoint === 'GET /v1/monthly',
    )
    assert(bMonthlyBeforeCallback.length > 0)
    assert(
      authenticatedRequests.findIndex(call => call.endpoint === 'GET /v1/monthly') >
        authenticatedRequests.findIndex(call => call.endpoint === 'IDENTITY_CHECK' && call.identity === accountBId),
    )
    console.log(
      'TRACE prior account checks',
      JSON.stringify({
        identity: bIdentityChecks.map(call => call.phase),
        monthly: bMonthlyBeforeCallback.map(({ phase, page, requestOrigin, identity, authorized }) => ({
          phase,
          page,
          requestOrigin,
          identity,
          authorized,
        })),
      }),
    )
    assert(bMonthlyBeforeCallback.every(call => call.identity === accountBId))

    const verifiesBeforeCallback = log.calls.filter(
      call => call.phase === 'prior-session' && call.endpoint === 'POST /auth/v1/verify',
    ).length
    assert.equal(verifiesBeforeCallback, 0)
    const monthlyBeforeCallback = bMonthlyBeforeCallback.length
    await priorPage.goto(`${origin}/auth/callback?token_hash=${accountATokenHash}&type=email#redacted`)
    await priorPage.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
    await priorPage.waitForFunction(() => location.search === '' && location.hash === '', null, { timeout: 5000 })
    assert.equal(new URL(priorPage.url()).search === '' && new URL(priorPage.url()).hash === '', true)
    await priorPage.getByRole('button', { name: 'Confirmar e-mail' }).click()
    await priorPage.getByRole('alert').waitFor()
    assert.match(await priorPage.getByRole('alert').innerText(), /Saia da conta atual/)
    assert.equal(
      log.calls.filter(call => call.phase === 'prior-session' && call.endpoint === 'POST /auth/v1/verify').length,
      verifiesBeforeCallback,
    )

    await priorPage.goto(origin)
    await priorPage.getByRole('heading', { name: 'Resumo mensal' }).waitFor()
    assert.equal(
      log.calls.filter(call => call.phase === 'prior-session' && call.endpoint === 'POST /auth/v1/verify').length,
      verifiesBeforeCallback,
    )
    await waitForCalls(
      () =>
        log.calls.filter(call => call.phase === 'prior-session' && call.endpoint === 'GET /v1/monthly').length >
        monthlyBeforeCallback,
      'account B monthly read after callback',
    )
    const bMonthlyAfterCallback = log.calls
      .filter(call => call.phase === 'prior-session' && call.endpoint === 'GET /v1/monthly')
      .slice(monthlyBeforeCallback)
    assert(bMonthlyAfterCallback.length > 0)
    assert(
      bMonthlyAfterCallback.every(call => call.identity === accountBId),
      'The prior account remains the only identity used by financial requests.',
    )

    await priorPage.evaluate(() => {
      const url = new URL(location.href)
      url.searchParams.set('preserve', 'fixture')
      history.replaceState(history.state, '', url)
    })
    await priorPage.getByRole('button', { name: 'Lançamentos', exact: true }).click()
    await priorPage.getByRole('heading', { name: 'Lançamentos', level: 1 }).waitFor()
    assert.equal(new URL(priorPage.url()).searchParams.get('area'), 'lancamentos')
    await priorPage.getByRole('button', { name: 'Registrar', exact: true }).click()
    await priorPage.getByRole('heading', { name: 'Nova transação' }).waitFor()
    await priorPage.getByLabel('Descrição', { exact: true }).fill('Draft only')
    const urlBeforeCancelledExit = priorPage.url()
    await priorPage.getByRole('button', { name: 'Sair', exact: true }).evaluate(button => button.click())
    await priorPage.getByRole('heading', { name: 'Sair da conta?' }).waitFor()
    await priorPage.getByRole('button', { name: 'Continuar editando', exact: true }).click()
    assert.equal(priorPage.url(), urlBeforeCancelledExit, 'Canceling logout must preserve the current URL.')
    assert.equal(await priorPage.getByRole('heading', { name: 'Nova transação' }).count(), 1)
    assert.equal(new URL(priorPage.url()).searchParams.get('area'), 'lancamentos')

    await priorPage.getByRole('button', { name: 'Fechar', exact: true }).click()
    await priorPage.getByRole('heading', { name: 'Descartar alterações?' }).waitFor()
    await priorPage.getByRole('button', { name: 'Descartar alterações', exact: true }).click()
    await priorPage.getByRole('button', { name: 'Configurações', exact: true }).click()
    await priorPage.getByRole('heading', { name: 'Configurações', level: 1 }).waitFor()
    assert.equal(new URL(priorPage.url()).searchParams.get('area'), 'configuracoes')
    assert.equal(new URL(priorPage.url()).searchParams.get('preserve'), 'fixture')
    await priorPage.reload()
    await priorPage.getByRole('heading', { name: 'Configurações', level: 1 }).waitFor()
    assert.equal(
      new URL(priorPage.url()).searchParams.get('area'),
      'configuracoes',
      'Reload during an authenticated session must keep the selected view.',
    )

    await priorPage.evaluate(() => {
      window.__financeTitlesAfterLogout = []
      window.__financeTitleObserver = new MutationObserver(() => {
        const title = document.getElementById('monthly-title')
        if (title?.textContent) window.__financeTitlesAfterLogout.push(title.textContent.trim())
      })
      window.__financeTitleObserver.observe(document.body, { childList: true, characterData: true, subtree: true })
    })
    const appTimeOrigin = await priorPage.evaluate(() => performance.timeOrigin)
    await priorPage.getByRole('button', { name: 'Sair', exact: true }).click()
    await priorPage.getByRole('heading', { name: 'Bom te ver de novo' }).waitFor()
    assert.equal(
      new URL(priorPage.url()).searchParams.has('area'),
      false,
      'Effective logout must remove only the saved area.',
    )
    assert.equal(new URL(priorPage.url()).searchParams.get('preserve'), 'fixture')
    assert.equal(
      await priorPage.evaluate(() => performance.timeOrigin),
      appTimeOrigin,
      'Logout must not reload the document.',
    )
    const reloginRequestStart = log.calls.length
    await priorPage.getByLabel('E-mail', { exact: true }).fill('account-b@example.test')
    await priorPage.getByLabel('Senha', { exact: true }).fill('FixtureAccountB9!')
    await priorPage.getByRole('button', { name: 'Entrar', exact: true }).click()
    await priorPage.getByRole('heading', { name: 'Resumo mensal', level: 1 }).waitFor()
    assert.equal(new URL(priorPage.url()).searchParams.has('area'), false)
    assert.equal(new URL(priorPage.url()).searchParams.get('preserve'), 'fixture')
    assert.equal(await priorPage.getByRole('heading', { name: 'Configurações', level: 1 }).count(), 0)
    const titlesAfterLogout = await priorPage.evaluate(() => {
      window.__financeTitleObserver.disconnect()
      return window.__financeTitlesAfterLogout
    })
    assert(
      !titlesAfterLogout.includes('Configurações'),
      'The new authenticated session must not flash the previous view.',
    )
    await waitForCalls(
      () =>
        log.calls
          .slice(reloginRequestStart)
          .some(call => call.phase === 'prior-session' && call.endpoint === 'GET /v1/monthly'),
      'wallet monthly read after logout and login',
    )
    const reloginChecks = log.calls.slice(reloginRequestStart)
    assert(reloginChecks.some(call => call.endpoint === 'IDENTITY_CHECK' && call.identity === accountBId))
    assert(
      reloginChecks.filter(call => call.endpoint === 'GET /v1/monthly').every(call => call.identity === accountBId),
    )
    console.log(
      'OK logout navigation: cancel preserves view and URL, authenticated reload keeps settings, confirmed logout returns to wallet without a settings flash.',
    )
    console.log('OK prior-session fixture: account B authenticated, callback blocked without verify, B preserved.')
  } finally {
    loginMode = 'failure'
    await priorContext.close()
  }
  signupMode = 'unexpected-session'
  const unexpectedContext = await browser.newContext()
  try {
    await unexpectedContext.route('**/*', route => routeAuth(route, 'unexpected-signup'))
    const unexpectedPage = await unexpectedContext.newPage()
    await unexpectedPage.goto(`${origin}/?acesso=cadastro`)
    await unexpectedPage.getByLabel('E-mail', { exact: true }).fill(address)
    await unexpectedPage.getByLabel('Senha', { exact: true }).fill(validPassword)
    await unexpectedPage.getByLabel('Confirme a senha', { exact: true }).fill(validPassword)
    await unexpectedPage.getByRole('button', { name: 'Criar conta', exact: true }).click()
    await unexpectedPage.getByRole('alert').waitFor()
    assert.equal(await unexpectedPage.getByRole('heading', { name: 'Resumo mensal' }).count(), 0)
    assert.equal(
      await unexpectedPage.evaluate(() => localStorage.getItem('ez-finance-local-auth-v1') === null),
      true,
      'Unexpected signup session must not persist.',
    )
    assert.equal(
      log.calls.some(call => call.phase === 'unexpected-signup' && call.endpoint === 'GET /v1/monthly'),
      false,
    )
    await unexpectedPage.reload()
    assert.equal(await unexpectedPage.getByRole('heading', { name: 'Resumo mensal' }).count(), 0)
    assert.equal(await unexpectedPage.evaluate(() => localStorage.getItem('ez-finance-local-auth-v1') === null), true)
    assert.equal(
      log.calls.some(call => call.phase === 'unexpected-signup' && call.endpoint === 'GET /v1/monthly'),
      false,
    )
  } finally {
    signupMode = 'success'
    await unexpectedContext.close()
  }

  for (const mode of ['repeat', 'network', 'auth-error']) {
    signupMode = mode
    await page.goto(`${origin}/?acesso=cadastro`)
    await heading('Vamos começar').waitFor()
    await email.fill(address)
    await password.fill(validPassword)
    await repeat.fill(validPassword)
    await signup.click()
    if (mode === 'repeat') {
      await page.getByRole('heading', { name: 'Verifique seu e-mail' }).waitFor()
      assert.match(await page.getByRole('status').innerText(), /Se os dados corresponderem/)
    } else await page.getByRole('alert').waitFor()
  }
  await sameCardHeight()
  assert.deepEqual(log.unexpected, [])
  console.log('OK signup-browser: functional intercepted flow (no zoom evidence).', JSON.stringify(log.calls))
} finally {
  await callbackContext?.close()
  await context?.close()
  await browser?.close()
  await server.close()
}
