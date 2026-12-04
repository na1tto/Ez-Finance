import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const exact = { exact: true }
const clean = value => value.trim().replace(/\s/g, ' ')

export async function runWalletPilot(page, screenshots, expense, origin) {
  if (process.env.EZ_WEB_TEST_PILOT !== '1') return
  const { browseWalletPilot } = await import('./piloto-browser.mjs')
  console.log('E2 PILOT: START')
  await browseWalletPilot(page, screenshots, expense, origin)
  console.log('OK E2 PILOT: PASS')
}

export async function browseStage2(browser, [a, b], screenshots, origin) {
  const page = browser.pages()[0]
  page.setDefaultTimeout(8000)
  const exceptions = []
  page.on('pageerror', error => exceptions.push(error.name))
  const button = name => page.getByRole('button', { name, exact: true })
  const field = name => page.getByLabel(name, exact)
  const text = value => page.getByText(value, exact)
  const rows = page.locator('.ledger li')
  const row = name => rows.filter({ hasText: name })
  const dialog = page.getByRole('dialog')
  const confirmDelete = () => dialog.getByRole('button', { name: 'Excluir', exact: true })
  const openEntry = async name => row(name).getByRole('button').first().click()
  const isMonthly = response => response.url().includes('/v1/monthly?')
  const waitMonthly = async action => {
    const response = page.waitForResponse(isMonthly)
    await action()
    const result = await response
    assert.equal(result.status(), 200)
    return result.json()
  }
  const totals = async (balance, income, expense) => {
    const expected = [balance, income, expense]
    await page.waitForFunction(values => Array.from(document.querySelectorAll('.totals dd')).map(x => x.textContent.trim().replace(/\s/g, ' ')).join('|') === values.join('|'), expected)
    assert.deepEqual((await page.locator('.totals dd').allTextContents()).map(clean), expected)
  }
  async function login(user) {
    await page.getByRole('heading', { name: 'Entre na sua conta' }).waitFor()
    await field('Email').fill(user.email)
    await field('Senha').fill(user.password)
    const request = page.waitForRequest(r => r.url().includes('/v1/monthly?'))
    await field('Senha').press('Enter')
    return (await request).headers().authorization
  }
  async function fill(description, amount, day, category) {
    await field('Descrição').fill(description)
    await field('Valor (R$)').fill(amount)
    await field('Data').fill(day)
    await field('Categoria').selectOption(category)
  }
  async function layout(width, height, file, subject) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready.then(() => null))
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const box = await subject.boundingBox()
    assert(box && box.x >= 0 && box.x + box.width <= width)
    if (screenshots) {
      await mkdir(screenshots, { recursive: true })
      await page.screenshot({ path: join(screenshots, file), fullPage: true })
    }
  }
  async function loseResponse(pattern, method, act, after) {
    const requests = []
    const fault = async route => {
      if (route.request().method() !== method) return route.fallback()
      const response = await route.fetch({ maxRetries: 0 })
      requests.push({ status: response.status(), body: route.request().postData(), operationId: route.request().headers()['x-operation-id'], response: await response.json() })
      if (requests.length === 1) await route.abort('connectionreset')
      else await route.fulfill({ response })
    }
    await page.route(pattern, fault)
    try {
      await act()
      await after(requests)
      return requests
    } finally { await page.unroute(pattern, fault) }
  }

  const authorizationA = await login(a)
  assert(authorizationA, 'Bearer de teste ausente.')
  const scopes = []
  for (let i = 0; i < 3; i++) scopes.push((await waitMonthly(() => button('Mês anterior').click())).month)
  const [, movedMonth, activeMonth] = scopes
  await text('Nenhum lançamento neste mês.').waitFor()
  await totals('R$ 0,00', 'R$ 0,00', 'R$ 0,00')
  const expenseName = 'Despesa fictícia da etapa 2'
  const incomeName = 'Receita fictícia da etapa 2'
  const register = page.getByRole('link', { name: 'Registrar', exact: true })
  const newTransaction = page.getByRole('heading', { name: 'Nova transação', exact: true })
  const editorPanel = page.getByRole('region', { name: 'Nova transação', exact: true })
  const background = () => editorPanel.evaluate(el => getComputedStyle(el).backgroundColor)
  const resting = await background()
  const jade = 'rgb(214, 241, 227)'
  const start = Date.now()
  await register.press('Enter')
  assert.equal(await background(), jade, 'Registrar deve preencher o painel imediatamente.')
  assert(await newTransaction.evaluate(el => el === document.activeElement))
  const fading = await page.waitForFunction(({ resting, jade }) => {
    const background = getComputedStyle(document.querySelector('section.expense')).backgroundColor
    return background !== resting && background !== jade
  }, { resting, jade }, { timeout: 1900 })
  await fading.dispose()
  assert(Date.now() - start >= 1000, 'O fundo deve permanecer Jade por um segundo antes de desvanecer.')
  const transition = await editorPanel.evaluate(el => {
    const { transitionProperty, transitionDuration } = getComputedStyle(el)
    return { transitionProperty, transitionDuration }
  })
  assert.deepEqual(transition, { transitionProperty: 'background-color', transitionDuration: '0.5s' })
  await editorPanel.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  assert.equal(await background(), resting)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  try {
    await register.click()
    assert.equal(await background(), jade, 'Preferência por movimento reduzido não remove o destaque.')
    assert.equal(await editorPanel.evaluate(el => getComputedStyle(el).transitionDuration), '0s')
    await page.waitForFunction(resting => getComputedStyle(document.querySelector('section.expense')).backgroundColor === resting,
      resting, { timeout: 3500 })
  } finally { await page.emulateMedia({ reducedMotion: null }) }

  const amountField = field('Valor (R$)')
  await amountField.pressSequentially('123456')
  assert.equal(await amountField.inputValue(), '1.234,56')
  await amountField.press('Home')
  await amountField.press('ArrowRight')
  await amountField.press('9')
  assert.equal(await amountField.inputValue(), '19.234,56')
  await amountField.press('Backspace')
  assert.equal(await amountField.inputValue(), '1.234,56')
  await amountField.press('ControlOrMeta+a')
  await amountField.press('Backspace')
  assert.equal(await amountField.inputValue(), '')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  try {
    const paste = async value => {
      await page.evaluate(text => navigator.clipboard.writeText(text), value)
      await amountField.press('ControlOrMeta+a')
      await amountField.press('ControlOrMeta+v')
    }
    await paste('1.234,5')
    assert.equal(await amountField.inputValue(), '1.234,50')
    await paste('1.23,45')
    assert.equal(await amountField.inputValue(), '1.23,45', 'Uma colagem ambígua não pode virar outro valor.')
    await field('Descrição').fill(expenseName)
    await button('Salvar despesa').click()
    await text('Informe um valor de R$ 0,01 a R$ 999.999,99.').waitFor()
    assert(await amountField.evaluate(el => el === document.activeElement))
    await paste(' 3590 ')
    assert.equal(await amountField.inputValue(), '35,90', 'Espaços externos não mudam os centavos da colagem.')
  } finally { await page.context().clearPermissions() }
  await field('Data').fill(`${activeMonth}-07`)
  await field('Categoria').selectOption('expense-food')
  console.log('OK E2: Registrar destaca por teclado e clique, título comum, centavos automáticos, cursor, colagem e validação.')
  const expensePost = page.waitForResponse(r => r.url().endsWith('/v1/expenses'))
  await button('Salvar despesa').click()
  const createdExpense = await expensePost
  assert.equal(createdExpense.status(), 201)
  assert.equal(createdExpense.request().postDataJSON().amountCents, 3590)
  const expense = await createdExpense.json()
  await row(expenseName).waitFor()
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')

  await field('Tipo').selectOption('income')
  await fill(incomeName, '120,50', `${activeMonth}-08`, 'income-salary')
  await newTransaction.waitFor()
  const income = (await loseResponse('**/v1/incomes', 'POST', () => button('Salvar receita').click(), async writes => {
    await button('Tentar salvar novamente').waitFor()
    assert.equal(await field('Descrição').inputValue(), incomeName)
    assert.equal(await field('Valor (R$)').inputValue(), '120,50')
    assert.equal(await field('Valor (R$)').isDisabled(), true)
    await button('Tentar salvar novamente').click()
    await row(incomeName).waitFor()
    assert.deepEqual(writes.map(w => w.status), [201, 200])
    assert.equal(writes[0].body, writes[1].body)
    assert.equal(await row(incomeName).count(), 1)
  }))[0].response
  await totals('R$ 84,60', 'R$ 120,50', 'R$ 35,90')
  console.log('OK E2: despesa 201 e receita 201 com perda após commit, replay 200 com UUID/corpo idênticos, uma linha e totais.')

  await runWalletPilot(page, screenshots, expense, origin)
  await waitMonthly(() => field('Categoria do resumo').selectOption('expense-food'))
  await row(expenseName).waitFor()
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  const expensePath = `/v1/transactions/${expense.id}`
  await page.route(`**${expensePath}`, route => route.abort('connectionreset'), { times: 1 })
  await openEntry(expenseName)
  await text('Não foi possível carregar o lançamento.').waitFor()
  assert.equal(await field('Descrição').count(), 0)
  const read = page.waitForResponse(r => r.url().endsWith(expensePath) && r.request().method() === 'GET')
  await button('Tentar carregar novamente').click()
  assert.equal((await read).status(), 200)
  await field('Tipo').selectOption('income')
  await fill(expenseName, '46,05', `${movedMonth}-09`, 'income-extra')
  const reopen = async target => {
    const requests = []
    const watch = request => { if (request.url().endsWith(expensePath)) requests.push(request.method()) }
    page.on('request', watch)
    try {
      await row(expenseName).getByRole('button').press('Enter')
      assert(await target.evaluate(el => el === document.activeElement), 'Reabrir a mesma linha deve mover o foco para o editor ativo.')
      assert.equal(await field('Valor (R$)').inputValue(), '46,05')
      assert.deepEqual(requests, [], 'Reabrir a mesma linha não deve repetir leitura ou escrita.')
    } finally { page.off('request', watch) }
  }
  await reopen(field('Descrição'))
  await button('Análises').press('Enter')
  assert.equal(await field('Descrição').isVisible(), false)
  await button('Lançamentos').press('Enter')
  await reopen(field('Descrição'))
  await button('Carteira').press('Enter')
  await reopen(field('Descrição'))
  const edited = await loseResponse(`**${expensePath}`, 'PUT', () => button('Salvar alterações').click(), async writes => {
    await button('Verificar operação').waitFor()
    await reopen(button('Verificar operação'))
    assert.equal(await field('Descrição').inputValue(), expenseName)
    assert.equal(await field('Valor (R$)').inputValue(), '46,05')
    assert.equal(writes[0].status, 200)
    const read = page.waitForRequest(r => r.url().endsWith(expensePath) && r.method() === 'GET' && r.headers()['x-operation-id'])
    await button('Verificar operação').click()
    assert.equal((await read).headers()['x-operation-id'], writes[0].operationId)
    await text('Nenhum lançamento para este filtro.').waitFor()
    assert.equal(writes.length, 1)
  })
  console.log('OK E2: navegar entre áreas preserva rascunho; reabrir a mesma linha foca descrição ou verificação sem nova requisição.')
  await totals('R$ 0,00', 'R$ 0,00', 'R$ 0,00')
  assert.equal(await field('Categoria do resumo').inputValue(), 'expense-food')
  await waitMonthly(() => field('Categoria do resumo').selectOption(''))
  await totals('R$ 120,50', 'R$ 120,50', 'R$ 0,00')
  await waitMonthly(() => button('Próximo mês').click())
  await totals('R$ 46,05', 'R$ 46,05', 'R$ 0,00')
  assert.equal(await row(expenseName).count(), 1)
  const changed = await page.request.get(`${origin}${expensePath}`, { headers: { authorization: authorizationA } })
  assert.deepEqual(await changed.json(), { id: expense.id, description: expenseName, kind: 'income', amountCents: 4605, occurredOn: `${movedMonth}-09`, categoryId: 'income-extra' })
  console.log('OK E2: leitura por ID, PUT com perda após commit, comprovante autorizado sem replay, mudou tipo/data/valor, mês/categoria/lista/totais corretos.')

  await openEntry(expenseName)
  await field('Descrição').fill('Rascunho mantido ao cancelar')
  let deleteRequests = 0
  const watchDelete = r => { if (r.method() === 'DELETE' && r.url().endsWith(expensePath)) deleteRequests++ }
  page.on('request', watchDelete)
  await button('Excluir lançamento').click()
  await dialog.waitFor()
  await layout(320, 720, 'etapa2-excluir-320.png', dialog)
  assert(await dialog.evaluate(d => d.contains(document.activeElement)))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await field('Descrição').inputValue(), 'Rascunho mantido ao cancelar')
  assert.equal(deleteRequests, 0)
  assert.equal((await page.request.get(`${origin}${expensePath}`, { headers: { authorization: authorizationA } })).status(), 200)
  assert.equal(await button('Excluir lançamento').evaluate(e => e === document.activeElement), true)
  await layout(320, 720, 'etapa2-editar-320.png', button('Salvar alterações'))
  await layout(1280, 900, 'etapa2-editar-1280.png', button('Salvar alterações'))

  const deleteWrites = await loseResponse(`**${expensePath}`, 'DELETE', async () => {
    await button('Excluir lançamento').click()
    await layout(1280, 900, 'etapa2-excluir-1280.png', dialog)
    await confirmDelete().click()
  }, async writes => {
    await button('Verificar operação').waitFor()
    assert.equal(writes[0].status, 200)
    assert.equal(await field('Descrição').inputValue(), 'Rascunho mantido ao cancelar')
    const receiptRequestWithoutEvidence = async route => {
      const headers = { ...route.request().headers() }
      delete headers['x-operation-id']
      const response = await route.fetch({ headers, maxRetries: 0 })
      assert.equal(response.status(), 404)
      await route.fulfill({ response })
    }
    await page.route(`**${expensePath}`, receiptRequestWithoutEvidence, { times: 1 })
    await button('Verificar operação').click()
    await text('A operação continua sem confirmação. A consulta não comprovou a alteração.').waitFor()
    await button('Verificar operação').waitFor()
    assert.equal(await row(expenseName).count(), 1, '404 isolado não confirma a exclusão.')
    assert.equal(await field('Descrição').inputValue(), 'Rascunho mantido ao cancelar')
    assert.equal(await button('Verificar operação').isEnabled(), true)
    await page.route('**/v1/monthly?*', route => route.abort('connectionreset'), { times: 1 })
    await button('Verificar operação').click()
    await text('Não foi possível carregar o resumo.').waitFor()
    await button('Tentar novamente').click()
    await text('Nenhum lançamento neste mês.').waitFor()
    assert.equal(deleteRequests, 1, 'Repetir a consulta não deve reenviar DELETE.')
  })
  await totals('R$ 0,00', 'R$ 0,00', 'R$ 0,00')
  console.log('OK E2: Escape cancela exclusão e restaura foco; DELETE confirmado perdeu resposta; 404 sozinho não confirma; comprovante confirma e falha de releitura repete somente GET.')

  await button('Sair').click()
  const authorizationB = await login(b)
  const incomePath = `/v1/transactions/${income.id}`
  const hidden = async (method, path, data, id = randomUUID()) => {
    const response = await page.request.fetch(`${origin}${path}`, { method, data, headers: { authorization: authorizationB, 'X-Operation-Id': id } })
    assert.equal(response.status(), 404)
    assert.deepEqual(await response.json(), { code: 'not_found' })
  }
  const otherRead = await page.request.get(`${origin}${incomePath}`, { headers: { authorization: authorizationB } })
  assert.equal(otherRead.status(), 404)
  assert.deepEqual(await otherRead.json(), { code: 'not_found' })
  const { id: _id, ...fields } = income
  await hidden('PUT', incomePath, { ...fields, amountCents: 100 })
  await hidden('DELETE', incomePath)
  const unrelated = `/v1/transactions/${randomUUID()}`
  const missingRead = await page.request.get(`${origin}${unrelated}`, { headers: { authorization: authorizationB } })
  assert.equal(missingRead.status(), 404)
  assert.deepEqual(await missingRead.json(), { code: 'not_found' })
  await hidden('PUT', unrelated, { ...fields, amountCents: 100 })
  await hidden('DELETE', unrelated)
  await hidden('GET', expensePath, undefined, edited[0].operationId)
  await hidden('GET', expensePath, undefined, deleteWrites[0].operationId)
  // Do not reuse A's token across logout; the provider can invalidate it.
  await button('Sair').click()
  const freshA = await login(a)
  const preserved = await page.request.get(`${origin}${incomePath}`, { headers: { authorization: freshA } })
  assert.equal(preserved.status(), 200)
  assert.deepEqual(await preserved.json(), income)
  assert.deepEqual(exceptions, [])
  console.log('OK E2: dois Bearers reais; B não lê, edita ou exclui receita de A nem lê comprovantes; A preserva registro.')
}
