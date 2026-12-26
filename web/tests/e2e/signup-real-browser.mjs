import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { saveBrowserFailure, startBrowserTrace } from '../../../scripts/browser-local.mjs'

const authUrl = process.env.EZ_SIGNUP_AUTH_URL
const mailUrl = process.env.EZ_SIGNUP_MAIL_URL
const publicKey = process.env.EZ_SIGNUP_PUBLIC_KEY
const adminKey = process.env.EZ_SIGNUP_ADMIN_KEY
const apiTarget = process.env.EZ_SIGNUP_API_URL
const webPort = Number(process.env.EZ_SIGNUP_WEB_PORT ?? 58385)
const artifactDirectory = process.env.EZ_WEB_TEST_SCREENSHOTS
assert(authUrl === 'http://127.0.0.1:57321', 'Real signup runner only permits the isolated loopback Auth fixture.')
assert(mailUrl === 'http://127.0.0.1:57324', 'Real signup runner only permits isolated local Mailpit.')
assert(apiTarget === 'http://127.0.0.1:58384', 'Real signup runner only permits its isolated Go API fixture.')
assert(publicKey && !publicKey.startsWith('sb_secret_'), 'The Vite bundle needs only a public key.')
assert(adminKey, 'The fixture runner requires its disposable Auth admin key for cleanup.')

process.env.VITE_SUPABASE_URL = authUrl
process.env.VITE_SUPABASE_PUBLIC_KEY = publicKey
process.env.VITE_EZ_FINANCE_TEST_MODE = '1'
process.env.EZ_API_TARGET = apiTarget
const server = await createServer({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  server: { host: '127.0.0.1', port: webPort, strictPort: true },
})
let browser
const createdUsers = new Set()
const inboxEmails = []
const monthlyEvidence = []

async function admin(path, init = {}) {
  return fetch(`${authUrl}/auth/v1/admin${path}`, {
    ...init,
    headers: {
      apikey: adminKey,
      authorization: `Bearer ${adminKey}`,
      'content-type': 'application/json',
      ...init.headers,
    },
  })
}

async function waitForMail(email) {
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    const response = await fetch(`${mailUrl}/api/v1/messages?limit=50`)
    assert.equal(response.status, 200, 'Mailpit local inbox should be reachable.')
    const inbox = await response.json()
    const messages = inbox.messages ?? inbox.Messages ?? []
    const match = messages.find(message =>
      (message.to ?? message.To ?? []).some(recipient => (recipient.address ?? recipient.Address) === email),
    )
    const messageId = match?.id ?? match?.ID
    if (messageId) {
      const detail = await fetch(`${mailUrl}/api/v1/message/${encodeURIComponent(messageId)}`)
      assert.equal(detail.status, 200)
      const body = await detail.json()
      const text = `${body.html ?? body.HTML ?? ''}\n${body.text ?? body.Text ?? ''}`
      const links = text.match(/https?:\/\/[^\s<>"']+/g) ?? []
      const link = links
        .map(value => value.replace(/&amp;/g, '&').replace(/[),.]+$/, ''))
        .find(value => {
          try {
            const url = new URL(value)
            const params = new URLSearchParams(url.hash.slice(1))
            return (
              url.origin === `http://127.0.0.1:${webPort}` &&
              url.pathname === '/auth/callback' &&
              url.search === '' &&
              params.has('token_hash') &&
              params.get('type') === 'email'
            )
          } catch {
            return false
          }
        })
      assert(link, 'Mailpit must contain an exact local callback link with email token.')
      return link
    }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error('No signup mail arrived in isolated Mailpit before timeout.')
}

async function signupContext(browser, viewport, name, run) {
  const context = await browser.newContext({ viewport })
  try {
    await startBrowserTrace(context, artifactDirectory)
    await run(context)
  } catch (error) {
    await saveBrowserFailure(context, artifactDirectory, name)
    throw error
  } finally {
    await context.close()
  }
}

async function submitSignup(context, email, phase) {
  const page = await context.newPage()
  page.on('response', async response => {
    if (new URL(response.url()).pathname !== '/auth/v1/signup') return
    try {
      const body = await response.json()
      if (body.user?.id) createdUsers.add(body.user.id)
    } catch {
      /* Corpo sem JSON: não há usuário a registrar para limpeza. */
    }
  })
  page.on('response', response => {
    if (new URL(response.url()).pathname === '/v1/monthly') monthlyEvidence.push({ phase, status: response.status() })
  })
  await page.goto(`http://127.0.0.1:${webPort}/?acesso=cadastro`)
  await page.getByLabel('E-mail', { exact: true }).fill(email)
  await page.getByLabel('Senha', { exact: true }).fill('Aa1!bcde')
  await page.getByLabel('Confirme a senha', { exact: true }).fill('Aa1!bcde')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await page.getByRole('heading', { name: 'Verifique seu e-mail' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Resumo mensal' }).count(), 0)
  return page
}

try {
  await server.listen()
  const apiHealth = await fetch(`${apiTarget}/v1/health`)
  assert.equal(apiHealth.status, 200, 'Isolated Go API must be healthy before browser journey.')
  const mailCountResponse = await fetch(`${mailUrl}/api/v1/messages?limit=50`)
  assert.equal(mailCountResponse.status, 200)
  const before = (await mailCountResponse.json()).messages?.length ?? 0

  browser = await chromium.launch()
  const validEmail = `signup-${randomUUID()}@signup-a.test`
  inboxEmails.push(validEmail)
  await signupContext(browser, { width: 1280, height: 900 }, 'signup-submit', async validContext => {
    await submitSignup(validContext, validEmail, 'before-confirmation')
    const link = await waitForMail(validEmail)
    assert.equal(
      monthlyEvidence.filter(item => item.phase === 'before-confirmation').length,
      0,
      'No financial read before email confirmation.',
    )
    const mailCountAfter = (await (await fetch(`${mailUrl}/api/v1/messages?limit=50`)).json()).messages?.length ?? 0
    assert(mailCountAfter > before, 'Mailpit received the signup confirmation email.')

    await signupContext(browser, { width: 320, height: 740 }, 'signup-confirmation', async callbackContext => {
      const callbackPage = await callbackContext.newPage()
      let callbackPhase = 'unconfirmed-callback'
      callbackPage.on('response', response => {
        if (new URL(response.url()).pathname === '/v1/monthly')
          monthlyEvidence.push({ phase: callbackPhase, status: response.status() })
      })
      await callbackPage.goto(link)
      await callbackPage.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
      await callbackPage.waitForFunction(() => location.search === '' && location.hash === '', null, { timeout: 5000 })
      assert.equal(
        monthlyEvidence.filter(item => item.phase === 'unconfirmed-callback').length,
        0,
        'Opening the real email link must not read finance before explicit confirmation.',
      )
      await callbackPage.getByRole('button', { name: 'Confirmar e-mail' }).click()
      await callbackPage.getByRole('heading', { name: 'E-mail confirmado' }).waitFor()
      callbackPhase = 'after-confirmation'
      const monthlyResponse = callbackPage.waitForResponse(
        response => new URL(response.url()).pathname === '/v1/monthly' && response.status() === 200,
      )
      const storedSession = await callbackPage.evaluate(() => localStorage.getItem('ez-finance-local-auth-v1'))
      assert.equal(storedSession, null, 'Confirming the email must not sign in.')
      await callbackPage.getByRole('link', { name: 'Ir para entrada' }).click()
      await callbackPage.getByRole('heading', { name: 'Bom te ver de novo' }).waitFor()
      await callbackPage.getByLabel('E-mail', { exact: true }).fill(validEmail)
      await callbackPage.getByLabel('Senha', { exact: true }).fill('Aa1!bcde')
      await callbackPage.getByRole('button', { name: 'Entrar', exact: true }).click()
      await callbackPage.getByRole('heading', { name: 'Resumo mensal' }).waitFor()
      const monthlyResponseResult = await monthlyResponse
      assert.equal(monthlyResponseResult.status(), 200)
      assert(
        monthlyEvidence.some(item => item.phase === 'after-confirmation' && item.status === 200),
        'The post-confirmation Go monthly response must be 200.',
      )

      await signupContext(browser, { width: 320, height: 740 }, 'signup-replay', async replayContext => {
        const replayPage = await replayContext.newPage()
        await replayPage.goto(link)
        await replayPage.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
        await replayPage.waitForFunction(() => location.search === '' && location.hash === '', null, { timeout: 5000 })
        await replayPage.getByRole('button', { name: 'Confirmar e-mail' }).click()
        await replayPage.getByRole('alert').waitFor()
        assert.equal(
          await replayPage.getByRole('heading', { name: 'Resumo mensal' }).count(),
          0,
          'A real replayed link must not grant financial access.',
        )
      })
    })
  })

  const expiredEmail = `expired-${randomUUID()}@signup-b.test`
  inboxEmails.push(expiredEmail)
  await signupContext(browser, { width: 320, height: 740 }, 'signup-expired', async expiredContext => {
    await submitSignup(expiredContext, expiredEmail, 'expired-before-confirmation')
    const expiredLink = await waitForMail(expiredEmail)
    await new Promise(resolve => setTimeout(resolve, 31000))
    const expiredPage = await expiredContext.newPage()
    await expiredPage.goto(expiredLink)
    await expiredPage.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
    await expiredPage.waitForFunction(() => location.search === '' && location.hash === '', null, { timeout: 5000 })
    await expiredPage.getByRole('button', { name: 'Confirmar e-mail' }).click()
    await expiredPage.getByRole('alert').waitFor()
    assert.equal(
      await expiredPage.getByRole('heading', { name: 'Resumo mensal' }).count(),
      0,
      'Expired email token must not grant financial access.',
    )
  })

  console.log(
    'OK real signup browser: Mailpit email, explicit callback, monthly API, replay and expiry; credentials suppressed.',
  )
} finally {
  for (const id of createdUsers) {
    const response = await admin(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' })
    // eslint-disable-next-line no-unsafe-finally -- limpeza não confirmada precisa reprovar a prova, mesmo após outra falha.
    if (!response.ok) throw new Error('Could not verify removal of a disposable Auth user.')
  }
  await browser?.close()
  await server.close()
}
