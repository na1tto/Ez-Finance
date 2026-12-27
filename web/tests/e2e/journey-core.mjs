import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  amountField,
  chooseCategory,
  chosenCategory,
  clean,
  comparisonSettled,
  dateField,
  discardQuestion,
  exact,
  filterCategory,
  formGeometry,
  ids,
  readWeeks,
  selectors,
  signOut,
} from './selectors.mjs'

const button = (page, name) => page.getByRole('button', { name, ...exact })

export async function browseCoreJourney(browser, [a, b], screenshots, origin) {
  const page = browser.pages()[0]
  page.setDefaultTimeout(10000)
  const exceptions = []
  page.on('pageerror', error => exceptions.push(error.name))
  page.on('dialog', dialog => dialog.dismiss())
  await page.addInitScript(() => {
    const original = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      if (typeof input === 'string' && input.startsWith('/v1/monthly?') && window.holdNextMonthly) {
        window.holdNextMonthly = false
        // Use the real API, but deliberately deliver its old response even after the UI aborts.
        const response = await original(input, { ...init, signal: undefined })
        await new Promise(resolve => {
          window.releaseOldMonthly = resolve
        })
        window.oldMonthlyReleased = true
        return response
      }
      return original(input, init)
    }
  })
  const heading = title => page.getByRole('heading', { name: title, ...exact })
  const text = value => page.getByText(value, exact)
  // Mês sem lançamento: a Carteira diz isso no bloco lilás, sem total nenhum.
  const empty = async (tab = page) => {
    await tab.getByRole('heading', { name: /^Nada em .+ ainda$/ }).waitFor()
    assert.equal(await tab.locator(selectors.totals).count(), 0, 'Mês vazio não deve exibir totais na Carteira.')
  }
  const loadFailure = () =>
    page
      .getByRole('alert')
      .filter({ hasText: /^Não deu para carregar / })
      .waitFor()
  const navigation = page.getByRole('navigation', { name: 'Navegação financeira', ...exact })
  const amount = () => amountField(page)
  const rows = () => page.locator(selectors.ledgerRows)
  async function totals(balance, income, expenses) {
    assert.deepEqual(
      (await page.locator(selectors.balanceSelector).allTextContents()).map(clean),
      [balance, income, expenses],
      `Totais mensais divergentes: esperado [${balance}, ${income}, ${expenses}].`,
    )
  }
  async function login(user, keyboard = false) {
    await heading('Bom te ver de novo').waitFor()
    await page.getByLabel('E-mail', exact).fill(user.email)
    const password = page.getByLabel('Senha', exact)
    await password.fill(user.password)
    if (keyboard) await password.press('Enter')
    else await button(page, 'Entrar').click()
  }
  async function layout(width, height, file) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready.then(() => null))
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `Overflow horizontal detectado em ${width}x${height} (${file}).`,
    )
    const box = await button(page, (await navigation.isVisible()) ? 'Registrar' : 'Entrar').boundingBox()
    assert(
      box && box.x >= 0 && box.x + box.width <= width,
      `Botão principal fora da viewport em ${width}x${height} (${file}).`,
    )
    if (screenshots) {
      await mkdir(screenshots, { recursive: true })
      // Do not include login credentials; the account and expense shown are fictitious.
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: join(screenshots, file), fullPage: true })
    }
  }
  const expenseName = 'Almoço de teste — ReembolsoCorporativoSemEspaçosParaTestarALeituraEmTelaEstreita'
  await page.goto(origin)
  await heading('Bom te ver de novo').waitFor()
  await layout(320, 720, 'entrada-320.png')
  await layout(1280, 900, 'entrada-1280.png')
  const focused = () => page.evaluate(() => document.activeElement.name || document.activeElement.textContent)
  const stops = []
  for (let stop = 0; stop < 3; stop += 1) {
    await page.keyboard.press('Tab')
    stops.push(await focused())
  }
  assert.deepEqual(
    stops,
    ['Entrar', 'Criar conta', 'email'],
    'O Tab na tela de entrada deve passar pelas abas e chegar ao campo de email.',
  )
  assert.notEqual(
    await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle),
    'none',
    'Campo de email deve exibir outline de foco visível.',
  )
  await login({ ...a, password: 'incorreta-ficticia' }, true)
  await text('Não foi possível entrar. Confira o e-mail e a senha.').waitFor()
  assert.equal(
    await page.getByLabel('Senha', exact).inputValue(),
    '',
    'Campo de senha deve ser limpo após falha de login.',
  )
  const getPattern = '**/v1/monthly?*'
  await page.route(getPattern, route => route.abort('connectionreset'), { times: 1 })
  await login(a, true)
  await heading('Carteira').waitFor()
  await loadFailure()
  assert.equal(
    await page.locator('.totals').count(),
    0,
    'Totais não devem ser exibidos quando o resumo falha ao carregar.',
  )
  await button(page, 'Tentar de novo').click()
  await empty()
  await navigation.getByRole('button', { name: 'Planejamento', ...exact }).click()
  await heading('Planejamento').waitFor()
  await heading('Quanto você quer gastar por mês?').waitFor()
  const spending = page.getByRole('region', { name: 'Ainda sem limite', ...exact })
  assert.deepEqual(
    (await spending.getByRole('listitem').allTextContents()).map(row => /Nenhum gasto ainda/.test(row)),
    Array(6).fill(true),
    'Planejamento sem lançamentos deve listar as seis categorias de despesa, todas sem gasto.',
  )
  assert.equal(await heading('Com limite').count(), 0, 'Sem limite definido não deve haver lista "Com limite".')
  assert.equal(await page.locator('[data-ring]').count(), 0, 'Sem limite definido não deve haver anel.')
  assert.equal(
    await page.getByText(/Restam|Sobraram|Sobrou/).count(),
    0,
    'Sem limite definido não deve haver valor restante.',
  )
  if (screenshots) await page.screenshot({ path: join(screenshots, 'planejamento-vazio-1280.png') })
  await button(page, 'Ver lançamentos de Alimentação').press('Enter')
  await heading('Lançamentos').waitFor()
  await empty()
  await button(page, 'Importar extrato').waitFor()
  await navigation.getByRole('button', { name: 'Análises', ...exact }).press('Enter')
  await heading('Análises').waitFor()
  await empty()
  assert.equal(await chosenCategory(page), 'expense-food', 'O recorte de Planejamento deve seguir até Análises.')
  await filterCategory(page, '')
  await navigation.getByRole('button', { name: 'Carteira', ...exact }).click()
  await heading('Carteira').waitFor()
  if (screenshots) await page.screenshot({ path: join(screenshots, 'resumo-vazio.png'), fullPage: true })
  await button(page, 'Registrar lançamento').press('Enter')
  await page.waitForFunction(() => document.activeElement.name === 'amount')

  const resting = await formGeometry(page)
  await button(page, 'Salvar despesa').click()
  for (const message of ['Informe um valor.', 'Informe uma descrição.', 'Escolha uma categoria.'])
    await text(message).waitFor()
  assert.equal(
    await page.evaluate(() => document.activeElement.name),
    'amount',
    'Validação deve levar o foco ao primeiro campo com erro.',
  )
  assert.deepEqual(await formGeometry(page), resting, 'Os erros não podem mover nenhum campo.')
  await page.getByRole('radio', { name: 'Despesa', ...exact }).press('ArrowRight')
  await button(page, 'Salvar receita').waitFor()
  assert.deepEqual(await formGeometry(page), resting, 'Trocar para receita não pode mover nenhum campo.')
  await page.keyboard.press('Escape')
  await discardQuestion(page).waitFor()
  assert.deepEqual(await formGeometry(page), resting, 'A pergunta do rodapé não pode mover nenhum campo.')
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: 'Receita', ...exact }).press('ArrowLeft')
  async function fillExpense(description) {
    await page.getByLabel('Descrição', exact).fill(description)
    await amount().fill('35,90')
    await chooseCategory(page, 'expense-food')
  }
  await fillExpense(expenseName)
  const normalPost = page.waitForResponse(response => response.url() === `${origin}/v1/expenses`)
  await button(page, 'Salvar despesa').focus()
  await page.keyboard.press('Enter')
  assert.equal((await normalPost).status(), 201, 'Criação de despesa válida deve retornar HTTP 201.')
  await text(expenseName).waitFor()
  assert.equal(await rows().count(), 1, 'Deve haver exatamente 1 lançamento após criar a despesa.')
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  await page.reload()
  await text(expenseName).waitFor()
  assert.equal(await rows().count(), 1, 'Deve haver exatamente 1 lançamento após recarregar a página.')
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  console.log('OK: login real, mês vazio, POST 201, lançamento único de R$ 35,90 e três totais após reload.')

  await comparisonSettled(page)
  const previousRead = page.waitForResponse(response => response.url().includes('/v1/monthly?'))
  await button(page, 'Mês anterior').click()
  const previousMonth = new URL((await previousRead).url()).searchParams.get('month')
  await empty()
  const replayName = 'Almoço — teste de replay'
  await button(page, 'Registrar').press('Enter')
  await fillExpense(replayName)
  await dateField(page).fill(`${previousMonth}-01`)

  const bodies = []
  const statuses = []
  let firstCommitted, releaseFirst
  const committed = new Promise(resolve => {
    firstCommitted = resolve
  })
  const postRelease = new Promise(resolve => {
    releaseFirst = resolve
  })
  await page.route('**/v1/expenses', async route => {
    bodies.push(route.request().postData())
    const response = await route.fetch({ maxRetries: 0 })
    statuses.push(response.status())
    if (bodies.length === 1) {
      firstCommitted()
      await postRelease
      await route.abort('connectionreset')
    } else await route.fulfill({ response })
  })
  const filled = await formGeometry(page)
  try {
    await button(page, 'Salvar despesa').focus()
    await page.keyboard.press('Enter')
    await button(page, 'Salvando…').waitFor()
    assert(
      await button(page, 'Salvando…').isDisabled(),
      'Botão "Salvando…" deve permanecer desabilitado durante envio.',
    )
    assert.deepEqual(await formGeometry(page), filled, 'O envio não pode mover nenhum campo.')
    assert(await button(page, 'Fechar').isDisabled(), 'Botão "Fechar" deve permanecer desabilitado durante envio.')
    await page.locator('.expense form').evaluate(form => {
      form.requestSubmit()
      form.requestSubmit()
    })
    await Promise.race([
      committed,
      new Promise((_, reject) => setTimeout(() => reject(new Error('POST não respondeu')), 7000).unref()),
    ])
    assert.deepEqual(statuses, [201], 'Envio inicial no teste de replay deve retornar exatamente [201].')
    assert.equal(bodies.length, 1, 'Submissões repetidas durante envio não devem gerar mais de 1 POST.')
  } finally {
    releaseFirst()
  }
  await page.getByRole('alert').filter({ hasText: 'Não foi possível confirmar a gravação.' }).waitFor()
  assert.deepEqual(await formGeometry(page), filled, 'A falha no rodapé não pode mover nenhum campo.')
  assert.equal(await amount().inputValue(), '35,90', 'Valor deve ser preservado para retry após perda de confirmação.')
  assert.equal(
    await page.getByLabel('Descrição', exact).inputValue(),
    replayName,
    'Descrição deve ser preservada para retry após perda de confirmação.',
  )
  assert(await amount().isDisabled(), 'Campo de valor deve ficar desabilitado durante estado de retry idempotente.')
  await button(page, 'Tentar salvar novamente').click()
  await text(replayName).waitFor()
  assert.deepEqual(statuses, [201, 200], 'Retry idempotente deve resultar em HTTP [201, 200].')
  assert.equal(bodies[0], bodies[1], 'O replay precisa preservar UUID e corpo byte a byte')
  assert.match(
    JSON.parse(bodies[0]).id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    'UUID do lançamento no replay deve ser UUID v4 válido.',
  )
  assert.equal(JSON.parse(bodies[0]).amountCents, 3590, 'Valor enviado no POST deve ser 3590 centavos.')
  assert.equal(await rows().count(), 1, 'Replay não deve duplicar o lançamento na lista.')
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  console.log(
    'OK: nenhum POST duplicado durante envio; commit 201 descartado; replay 200, mesmo UUID/corpo e uma despesa.',
  )

  await button(page, 'Mês atual').click()
  await text(expenseName).waitFor()
  await layout(320, 720, 'resumo-320.png')
  assert.equal(await button(page, 'Abrir navegação').count(), 0, 'O menu em gaveta não deve mais existir.')
  assert.equal(await navigation.count(), 1, 'Deve existir apenas uma navegação para o leitor de tela.')
  await navigation.getByRole('button', { name: 'Lançamentos', ...exact }).click()
  await heading('Lançamentos').waitFor()
  await text(expenseName).waitFor()
  assert.equal(await page.locator(selectors.balance).count(), 0, 'Lançamentos não deve exibir o saldo.')
  assert.deepEqual(
    (await page.locator(selectors.ledgerTotals).allTextContents()).map(clean),
    ['R$ 0,00', 'R$ 35,90'],
    'Lançamentos deve somar entradas e saídas da lista.',
  )
  await heading('1 lançamento').waitFor()
  await layout(320, 568, 'lancamentos-lista-320.png')
  await layout(390, 844, 'lancamentos-lista-390.png')
  await navigation.getByRole('button', { name: 'Carteira', ...exact }).click()
  await heading('Carteira').waitFor()
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  await navigation.getByRole('button', { name: 'Análises', ...exact }).click()
  await heading('Análises').waitFor()
  assert.deepEqual(
    (await page.locator(selectors.analyticsTotals).allTextContents()).map(clean),
    ['R$ 35,90', 'R$ 0,00', '-R$ 35,90', 'R$ 35,90'],
    'Análises deve mostrar o gasto, o que entrou, o que faltou e o maior gasto do mês.',
  )
  const weeks = await readWeeks(page)
  assert.deepEqual(
    weeks.filter(week => week.income || week.expense).map(({ income, expense }) => [income, expense]),
    [[0, 3590]],
    'Semana a semana deve ter a despesa de R$ 35,90 em uma faixa só.',
  )
  const tabReaches = async (name, message) => {
    await page.keyboard.press('Tab')
    const label = clean(await page.evaluate(() => document.activeElement.textContent))
    if (typeof name === 'string') assert.equal(label, name, message)
    else assert.match(label, name, message)
  }
  await button(page, 'Próximo mês').focus()
  for (const name of ['Ver lançamentos', /^Alimentação R\$ 35,90$/])
    await tabReaches(name, `Em Análises, o Tab seguinte deve focar "${name}".`)
  await navigation.getByRole('button', { name: 'Carteira', ...exact }).click()
  await heading('Carteira').waitFor()
  const entry = page.getByRole('button', { name: expenseName, ...exact })
  async function readableEntry() {
    const { lines, amountLines } = await entry.evaluate(node => {
      const rects = element => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return range.getClientRects().length
      }
      return { lines: rects(node.querySelector('strong')), amountLines: rects(node.lastElementChild) }
    })
    assert(lines > 1, 'A descrição longa deve quebrar sem truncar.')
    assert.equal(amountLines, 1, 'Os centavos devem ficar na mesma linha que o valor.')
  }
  await readableEntry()
  await button(page, 'Próximo mês').focus()
  await tabReaches(/^Alimentação R\$ 35,90$/, 'Tab após o mês deve focar o maior gasto.')
  await tabReaches('Categorias', 'Tab após os maiores gastos deve focar o filtro da lista.')
  await page.keyboard.press('Tab')
  assert(
    await entry.evaluate(node => node === document.activeElement && getComputedStyle(node).outlineStyle !== 'none'),
    'Tab após o filtro deve focar o lançamento com outline de foco visível.',
  )
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.activeElement.name === 'amount')
  await button(page, 'Fechar').press('Enter')
  await entry.evaluate(node => {
    if (node !== document.activeElement) throw new Error('O foco não voltou ao lançamento.')
  })
  await layout(1280, 900, 'resumo-1280.png')
  if (screenshots) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.screenshot({ path: join(screenshots, 'carteira-1440.png') })
    await page.setViewportSize({ width: 1280, height: 900 })
  }
  const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker', { timeout: 8000 }))
  const setZoom = zoom =>
    worker.evaluate(
      async ({ url, zoom }) => {
        const tabs = await chrome.tabs.query({})
        const tab = tabs.find(tab => tab.url?.split('#')[0] === url)
        await chrome.tabs.setZoom(tab.id, zoom)
        return chrome.tabs.getZoom(tab.id)
      },
      { url: `${origin}/`, zoom },
    )
  const previousWidth = await page.evaluate(() => innerWidth)
  assert.equal(await setZoom(2), 2, 'Zoom do navegador deve ser ajustado para 200%.')
  await page.waitForFunction(width => innerWidth === width / 2 && devicePixelRatio === 2, previousWidth)
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Não deve haver overflow horizontal com zoom de 200%.',
  )
  await readableEntry()
  await button(page, 'Registrar').press('Enter')
  await amount().focus()
  await page.keyboard.press('Tab')
  assert.equal(
    await page.evaluate(() => document.activeElement.name),
    'description',
    'Tab após o valor no painel de registro deve focar a descrição.',
  )
  await page.keyboard.press('Escape')
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  if (screenshots) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const cdp = await browser.newCDPSession(page)
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    await writeFile(join(screenshots, 'resumo-zoom-200.png'), Buffer.from(data, 'base64'))
    await page.locator('.ledger').evaluate(panel => panel.scrollIntoView({ block: 'center' }))
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const ledger = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    await writeFile(join(screenshots, 'resumo-lancamentos-zoom-200.png'), Buffer.from(ledger.data, 'base64'))
    await cdp.detach()
  }
  assert.equal(await setZoom(1), 1, 'Zoom do navegador deve ser restaurado para 100%.')
  console.log('OK: 320×720 e 1280×900, foco/Tab/Enter e zoom real de navegador 200%, sem overflow horizontal.')

  await comparisonSettled(page)
  let failRead, releaseRead
  const readStarted = new Promise(resolve => {
    failRead = resolve
  })
  const readReleased = new Promise(resolve => {
    releaseRead = resolve
  })
  await page.route(
    getPattern,
    async route => {
      failRead()
      await readReleased
      await route.abort('connectionreset')
    },
    { times: 1 },
  )
  await button(page, 'Próximo mês').click()
  await page
    .getByRole('status')
    .filter({ hasText: /^Carregando .+…$/ })
    .waitFor({ state: 'attached' })
  try {
    await readStarted
    assert.equal(
      await page.locator('.totals').count(),
      0,
      'Totais não devem ser exibidos durante carregamento do próximo mês.',
    )
    if (screenshots) await page.screenshot({ path: join(screenshots, 'resumo-carregando.png'), fullPage: true })
  } finally {
    releaseRead()
  }
  await loadFailure()
  assert.match(
    clean(await page.locator('.report').getByRole('alert').innerText()),
    /Esta é a última versão de .+ que chegou\.$/,
    'Banner de erro deve sinalizar que dados exibidos são anteriores.',
  )
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  assert.equal(await entry.count(), 0, 'Linha de dado anterior não deve abrir o lançamento.')
  if (screenshots) await page.screenshot({ path: join(screenshots, 'resumo-erro.png'), fullPage: true })
  await button(page, 'Tentar de novo').click()
  await empty()
  await button(page, 'Mês atual').click()
  await text(expenseName).waitFor()
  await comparisonSettled(page)
  const filterReads = []
  const watchReads = request => request.url().includes('/v1/monthly?') && filterReads.push(request.url())
  page.on('request', watchReads)
  await filterCategory(page, 'income-salary')
  await text('Nenhum lançamento para este filtro.').waitFor()
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  await button(page, 'Limpar').press('Enter')
  await text(expenseName).waitFor()
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    ids.walletCategory,
    'Limpar deve devolver foco ao botão do filtro.',
  )
  assert.equal(await chosenCategory(page), '', 'Filtro de categoria deve estar limpo após clicar em "Limpar".')
  page.off('request', watchReads)
  assert.deepEqual(filterReads, [], 'Escolher e limpar categoria não deve reler o mês.')
  console.log('OK: carregamento, erro com recorte antigo identificado, retry, vazio e filtros de mês/categoria.')

  await button(page, 'Registrar').press('Enter')
  await page.getByLabel('Descrição', exact).fill('Rascunho privado')
  await page.keyboard.press('Escape')
  const discard = discardQuestion(page)
  await discard.waitFor()
  await page.keyboard.press('Escape')
  await discard.waitFor({ state: 'hidden' })
  assert.equal(
    await page.getByLabel('Descrição', exact).inputValue(),
    'Rascunho privado',
    'Cancelar descarte deve preservar o rascunho digitado.',
  )
  await button(page, 'Fechar').press('Enter')
  await button(page, 'Descartar').press('Enter')
  await signOut(page)
  await heading('Bom te ver de novo').waitFor()
  assert.equal(
    await page.evaluate(() => localStorage.getItem('ez-finance-local-auth-v1') === null),
    true,
    'Token local de sessão deve ser removido após logout.',
  )
  assert.equal(await heading('Carteira').count(), 0, 'Carteira não deve permanecer visível após logout.')
  await page.reload()
  await login(b)
  await empty()
  // Reload acima proves logout persisted; exercise a genuine late read without navigating below.
  await button(page, 'Registrar').press('Enter')
  assert.equal(
    await page.getByLabel('Descrição', exact).inputValue(),
    '',
    'Formulário deve abrir sem rascunho da conta anterior.',
  )
  await page.keyboard.press('Escape')
  assert.equal(await text(expenseName).count(), 0, 'Lançamento da conta A não deve aparecer para a conta B.')
  await navigation.getByRole('button', { name: 'Análises', ...exact }).press('Enter')
  assert.equal(await chosenCategory(page), '', 'Filtro de categoria deve resetar ao trocar de conta.')
  await empty()
  await navigation.getByRole('button', { name: 'Carteira', ...exact }).press('Enter')
  await signOut(page)
  await login(a)
  await text(expenseName).waitFor()
  await comparisonSettled(page)
  await page.evaluate(() => {
    window.holdNextMonthly = true
  })
  await button(page, 'Mês anterior').click()
  await page.waitForFunction(() => Boolean(window.releaseOldMonthly))
  await signOut(page)
  await login(b)
  await empty()
  await page.evaluate(() => window.releaseOldMonthly())
  await page.waitForFunction(() => window.oldMonthlyReleased === true)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await empty()
  for (const name of [expenseName, replayName])
    assert.equal(await text(name).count(), 0, 'Resposta atrasada da conta A não deve contaminar a conta B.')
  const otherTab = await browser.newPage()
  await otherTab.goto(origin)
  await empty(otherTab)
  await signOut(otherTab)
  await heading('Bom te ver de novo').waitFor()
  assert.equal(await heading('Carteira').count(), 0, 'Logout na outra aba deve encerrar a Carteira.')
  await otherTab.close()
  assert.deepEqual(exceptions, [], 'Não deve haver pageerrors durante a jornada principal.')
  console.log(
    'OK: logout sem restauração e sincronizado entre abas, descarte de rascunho/filtro, segunda conta isolada e resposta real atrasada de A descartada em B.',
  )
}

export async function checkDiagnostics(browser, [healthy, degraded, broken]) {
  const page = await browser.newPage()
  for (const [port, expected, labels] of [
    [
      healthy,
      [
        [200, 'ok'],
        [200, 'ready'],
      ],
      ['Disponível', 'Disponível'],
    ],
    [
      degraded,
      [
        [200, 'ok'],
        [503, 'unavailable'],
      ],
      ['Disponível', 'Indisponível'],
    ],
    [broken, null, ['Falha de conexão', 'Estado desconhecido']],
  ]) {
    const origin = `http://127.0.0.1:${port}`
    const statuses = await Promise.all(
      ['health', 'ready'].map(async path => {
        const response = await page.request.get(`${origin}/v1/${path}`)
        return [response.status(), (await response.json().catch(() => null))?.status ?? null]
      }),
    )
    if (expected) {
      assert.deepEqual(statuses, expected, `Diagnóstico da porta ${port} retornou status/corpo inesperado.`)
    } else {
      assert(
        statuses.every(([status, body]) => status >= 500 && body === null),
        `Diagnóstico da porta quebrada ${port} deve retornar status >= 500 e corpo nulo.`,
      )
    }
    await page.goto(`${origin}/diagnostico`)
    await button(page, 'Verificar novamente').click()
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('dd')).every(node => node.textContent !== 'Verificando…'),
    )
    assert.deepEqual(
      await page.locator('dd').allTextContents(),
      labels,
      `Rótulos exibidos em /diagnostico na porta ${port} divergem do esperado.`,
    )
    console.log(`OK: diagnóstico ${port}: ${JSON.stringify(statuses)} → ${labels.join(' / ')}.`)
  }
  await page.close()
}
