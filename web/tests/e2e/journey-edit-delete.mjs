import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { categories } from '../../src/finance/model/categories.ts'
import {
  amountField as amountOf,
  categoryFilter,
  chooseCategory,
  chosenCategory,
  clean,
  comparisonSettled,
  countingDone,
  dateField,
  deleteQuestion,
  discardQuestion,
  exact,
  filterCategory,
  ids,
  readWeeks,
  selectors,
  signOut,
} from './selectors.mjs'

export async function runWalletPilotJourney(page, screenshots, expense, origin) {
  if (process.env.EZ_WEB_TEST_PILOT !== '1') return
  const { browseWalletPilotJourney } = await import('./journey-wallet-pilot.mjs')
  console.log('E2 PILOT: START')
  await browseWalletPilotJourney(page, screenshots, expense, origin)
  console.log('OK E2 PILOT: PASS')
}

export async function browseEditDeleteJourney(browser, [a, b], screenshots, origin) {
  const page = browser.pages()[0]
  page.setDefaultTimeout(8000)
  const exceptions = []
  page.on('pageerror', error => exceptions.push(error.name))
  const button = name => page.getByRole('button', { name, exact: true })
  const field = name => page.getByLabel(name, exact)
  const text = value => page.getByText(value, exact)
  const rows = page.locator(selectors.ledgerRows)
  const amountField = amountOf(page)
  const row = name => rows.filter({ hasText: name })
  const dialog = deleteQuestion(page)
  const confirmDelete = () => dialog.getByRole('button', { name: 'Excluir', exact: true })
  const openEntry = async name => row(name).getByRole('button').first().click()
  const isMonthly = response => response.url().includes('/v1/monthly?')
  const waitMonthly = async action => {
    await comparisonSettled(page)
    const response = page.waitForResponse(isMonthly)
    await action()
    const result = await response
    assert.equal(result.status(), 200)
    return result.json()
  }
  // Trocar a categoria é um recorte na tela: qualquer leitura do mês aqui é erro.
  const withoutReading = async action => {
    await comparisonSettled(page)
    const reads = []
    const watch = request => request.url().includes('/v1/monthly?') && reads.push(request.url())
    page.on('request', watch)
    await action()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    page.off('request', watch)
    assert.deepEqual(reads, [], 'Trocar a categoria não deve reler o mês.')
  }
  const choose = id => withoutReading(() => filterCategory(page, id))
  const emptyMonth = async () => {
    await page.getByRole('heading', { name: /^Nada em .+ ainda$/ }).waitFor()
    assert.equal(await page.locator(selectors.totals).count(), 0, 'Mês vazio não deve exibir totais na Carteira.')
  }
  const analysis = async (...expected) =>
    assert.deepEqual((await page.locator(selectors.analyticsTotals).allTextContents()).map(clean), expected)
  const totals = async (balance, income, expense) => {
    const expected = [balance, income, expense]
    const selector = selectors.balanceSelector
    await page.waitForFunction(
      ({ values, selector }) =>
        Array.from(document.querySelectorAll(selector))
          .map(x => x.textContent.trim().replace(/\s/g, ' '))
          .join('|') === values.join('|'),
      { values: expected, selector },
    )
    assert.deepEqual((await page.locator(selector).allTextContents()).map(clean), expected)
  }
  async function login(user) {
    await page.getByRole('heading', { name: 'Bom te ver de novo' }).waitFor()
    await field('E-mail').fill(user.email)
    await field('Senha').fill(user.password)
    const request = page.waitForRequest(r => r.url().includes('/v1/monthly?'))
    await field('Senha').press('Enter')
    return (await request).headers().authorization
  }
  async function fill(description, amount, day, category) {
    await field('Descrição').fill(description)
    await amountField.fill(amount)
    await dateField(page).fill(day)
    await chooseCategory(page, category)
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
      requests.push({
        status: response.status(),
        body: route.request().postData(),
        operationId: route.request().headers()['x-operation-id'],
        response: await response.json(),
      })
      if (requests.length === 1) await route.abort('connectionreset')
      else await route.fulfill({ response })
    }
    await page.route(pattern, fault)
    try {
      await act()
      await after(requests)
      return requests
    } finally {
      await page.unroute(pattern, fault)
    }
  }

  const authorizationA = await login(a)
  assert(authorizationA, 'Bearer de teste ausente.')
  const analyticsTitle = page.getByRole('heading', { level: 1, name: 'Análises', exact: true })
  await button('Análises').press('Enter')
  await analyticsTitle.waitFor()
  await page.reload()
  await analyticsTitle.waitFor({ timeout: 5000 })
  await page.locator(selectors.analyticsTotals).first().waitFor({ state: 'attached' })
  assert.equal(await button('Análises').getAttribute('aria-current'), 'page')
  assert.equal(new URL(page.url()).searchParams.get('area'), 'analises')
  const invalidArea = new URL(page.url())
  invalidArea.searchParams.set('area', 'desconhecida')
  invalidArea.searchParams.set('origem', 'teste')
  await page.goto(invalidArea.href)
  await page.getByRole('heading', { level: 1, name: 'Carteira' }).waitFor()
  await button('Planejamento').press('Enter')
  assert.equal(new URL(page.url()).searchParams.get('area'), 'planejamento')
  await button('Carteira').press('Enter')
  assert.equal(new URL(page.url()).searchParams.get('area'), null)
  assert.equal(new URL(page.url()).searchParams.get('origem'), 'teste')
  await page.locator('[data-balance-final]').waitFor({ state: 'attached' })
  console.log(
    'OK E2 navegação: recarregar preserva Análises; URL inválida abre Carteira e não afeta outros parâmetros.',
  )
  await page.evaluate(() => {
    window.editorialMotion = []
    document.addEventListener('animationstart', event => {
      if (!/^(editorial|highlight)-/.test(event.animationName)) return
      const style = getComputedStyle(event.target, event.pseudoElement || null)
      const animation = event.target.getAnimations().find(animation => animation.animationName === event.animationName)
      const keyframes = animation?.effect.getKeyframes() ?? []
      const ring = Math.max(3, 0.0024 * Math.max(innerWidth, innerHeight))
      window.editorialMotion.push({
        name: event.animationName,
        duration: style.animationDuration,
        timing: style.animationTimingFunction,
        // Fundo nos quadros do meio, com o destaque inteiro: nas pontas vale o fundo da própria linha, que muda
        // com o mouse por cima. E largura do anel em cada quadro, em vezes a largura prevista para a tela.
        color:
          [...new Set(keyframes.slice(1, -1).flatMap(({ backgroundColor }) => backgroundColor ?? []))].join(' ') ||
          null,
        ring: keyframes
          .filter(({ boxShadow }) => boxShadow)
          .map(({ boxShadow }) => Math.round((100 * parseFloat(boxShadow.split(' ').at(-1))) / ring) / 100),
      })
    })
  })
  const motionEvent = (name, duration, timing = 'ease-out', color = null, ring = []) => ({
    name,
    duration,
    timing,
    color,
    ring,
  })
  const motions = name => page.evaluate(name => window.editorialMotion.filter(event => event.name === name), name)
  const resetMotions = () =>
    page.evaluate(() => {
      window.editorialMotion.length = 0
    })
  const frames = () =>
    page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const scopes = []
  for (let i = 0; i < 3; i++) scopes.push((await waitMonthly(() => button('Mês anterior').click())).month)
  const [, movedMonth, activeMonth] = scopes
  const noLimits = page.getByRole('heading', { name: /^Nenhum limite em / })
  await emptyMonth()
  assert(await page.locator('.wallet-hero svg[viewBox="0 0 104 80"]').isVisible())
  await button('Análises').press('Enter')
  await analyticsTitle.waitFor()
  await emptyMonth()
  const expenseName = 'Despesa fictícia da etapa 2'
  const incomeName = 'Receita fictícia da etapa 2'
  await button('Carteira').press('Enter')
  await emptyMonth()
  const register = button('Registrar')
  const newTransaction = amountField
  const editorPanel = page.getByRole('dialog', { name: 'Novo lançamento', exact: true })
  // O mês vazio tem um botão com o mesmo nome atrás do painel.
  const importLink = editorPanel.getByRole('button', { name: 'Importar extrato', exact: true })
  const lilac = 'rgb(228, 220, 251)'
  const standard = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
  // O destaque da linha salva toca o anel e o fundo juntos; o anel se espalha só até 1,4 vez a largura.
  const expectHighlight = async timing => {
    await page.waitForFunction(
      () => window.editorialMotion.filter(event => event.name.startsWith('highlight-')).length >= 2,
    )
    assert.deepEqual(await motions('highlight-ring'), [
      motionEvent('highlight-ring', '1.8s, 1.8s', timing, null, [0, 1, 1, 1.4]),
    ])
    assert.deepEqual(await motions('highlight-tint'), [motionEvent('highlight-tint', '1.8s, 1.8s', timing, lilac)])
  }
  await register.press('Enter')
  await page.waitForFunction(() => document.activeElement.name === 'amount')
  assert.deepEqual(
    await editorPanel.evaluate(el =>
      [null, '::backdrop'].map(part => {
        const { animationName, animationDuration, animationTimingFunction } = getComputedStyle(el, part)
        return [animationName, animationDuration, animationTimingFunction]
      }),
    ),
    [
      ['sheet-in', '0.28s', standard],
      ['sheet-backdrop-in', '0.28s', standard],
    ],
  )
  await importLink.focus()
  await page.keyboard.press('Shift+Tab')
  assert(await button('Salvar despesa').evaluate(el => el === document.activeElement))
  await page.keyboard.press('Tab')
  assert(await importLink.evaluate(el => el === document.activeElement))
  await page.mouse.click(1, 1)
  assert(await editorPanel.isVisible())
  await page.keyboard.press('Escape')
  await editorPanel.waitFor({ state: 'hidden' })
  assert(await register.evaluate(el => el === document.activeElement))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  try {
    await register.click()
    assert.equal(await editorPanel.evaluate(el => getComputedStyle(el).animationName), 'none')
    assert(await newTransaction.evaluate(el => el === document.activeElement))
  } finally {
    await page.emulateMedia({ reducedMotion: null })
  }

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
    await text('De 0,01 a 999.999,99.').waitFor()
    assert(await amountField.evaluate(el => el === document.activeElement))
    await paste(' 3590 ')
    assert.equal(await amountField.inputValue(), '35,90', 'Espaços externos não mudam os centavos da colagem.')
  } finally {
    await page.context().clearPermissions()
  }
  await dateField(page).fill(`${activeMonth}-07`)
  await chooseCategory(page, 'expense-food')
  console.log(
    'OK E2: Registrar destaca por teclado e clique, título comum, centavos automáticos, cursor, colagem e validação.',
  )
  const writeAttempts = []
  const observeWrite = request => {
    if (request.url().endsWith('/v1/expenses') && request.method() === 'POST') writeAttempts.push(request.method())
  }
  page.on('request', observeWrite)
  await frames()
  await resetMotions()
  await comparisonSettled(page)
  await page.route('**/v1/monthly?*', route => route.abort('connectionreset'), { times: 1 })
  const expensePost = page.waitForResponse(r => r.url().endsWith('/v1/expenses'))
  await button('Salvar despesa').click()
  const createdExpense = await expensePost
  assert.equal(createdExpense.status(), 201)
  assert.equal(createdExpense.request().postDataJSON().amountCents, 3590)
  const expense = await createdExpense.json()
  await text('Despesa salva.').waitFor()
  assert(await register.evaluate(el => el === document.activeElement))
  const failedAfterSave = page.getByRole('alert').filter({ hasText: 'Despesa salva. Não deu para atualizar a tela' })
  await failedAfterSave.waitFor()
  await page.getByText(/Esta é a última versão de .+ que chegou\.$/).waitFor()
  assert.equal(await row(expenseName).count(), 0)
  await page.getByText('Tentar de novo só atualiza a tela; não é preciso salvar outra vez.').waitFor()
  if (screenshots)
    await page.screenshot({ path: join(screenshots, 'resumo-salvo-releitura-falhou.png'), fullPage: true })
  await comparisonSettled(page)
  await page.route('**/v1/monthly?*', route => route.abort('connectionreset'), { times: 1 })
  await button('Tentar de novo').press('Enter')
  await failedAfterSave.waitFor()
  await page.waitForFunction(() => document.activeElement.textContent.trim() === 'Tentar de novo')
  await frames()
  assert.deepEqual(await motions('editorial-reveal'), [])
  assert.deepEqual(await motions('highlight-ring'), [])
  await waitMonthly(() => button('Tentar de novo').click())
  await row(expenseName).waitFor()
  await page.waitForFunction(() => document.activeElement.id === 'confirmed-scope')
  assert.equal(await row(expenseName).count(), 1)
  assert.deepEqual(writeAttempts, ['POST'])
  await expectHighlight(`${standard}, ${standard}`)
  assert.deepEqual(await motions('editorial-reveal'), [motionEvent('editorial-reveal', '0.15s')])
  const recoveredMotion = await page.evaluate(() => window.editorialMotion)
  // O saldo da Carteira ou, com outra raiz, o valor principal de Análises.
  async function recordBalanceCount(root = selectors.balance) {
    // Uma contagem anterior ainda em curso entraria na gravação desta.
    await countingDone(page)
    await page.evaluate(root => {
      const samples = []
      const observer = new MutationObserver(() => {
        const value = document.querySelector(`${root} [data-counting]`)
        if (value && samples.at(-1) !== value.textContent) samples.push(value.textContent)
      })
      observer.observe(document.querySelector('.stage'), { attributes: true, childList: true, subtree: true })
      window.readBalanceCount = () => {
        observer.disconnect()
        return samples
      }
    }, root)
  }
  async function expectBalanceCount(from, to, root = selectors.balance) {
    const animatedBalance = page.locator(`${root} dd > span[aria-hidden]`)
    await animatedBalance.waitFor()
    await countingDone(page)
    const samples = (await page.evaluate(() => window.readBalanceCount())).map(clean)
    assert.equal(samples[0], from, `O valor deve partir de ${from}: ${samples.slice(0, 5).join(' → ')}`)
    assert(samples.length > 1, 'O valor precisa exibir valores intermediários.')
    assert.equal(clean(await animatedBalance.textContent()), to)
  }
  assert.equal((await motions('editorial-reveal')).length, 1, 'Só o resumo recuperado deve ter animado até aqui.')
  await button('Planejamento').press('Enter')
  await noLimits.waitFor()
  // Planejamento anima a própria entrada: conta aqui, para provar que voltar à Carteira não anima mais nada.
  await page.waitForFunction(
    () => window.editorialMotion.filter(event => event.name === 'editorial-reveal').length === 2,
  )
  await recordBalanceCount()
  await button('Carteira').press('Enter')
  await row(expenseName).waitFor()
  await expectBalanceCount('R$ 0,00', '-R$ 35,90')
  await frames()
  assert.equal((await motions('editorial-reveal')).length, 2, 'Voltar sem consultar não deve reanimar o resumo.')
  assert.equal((await motions('highlight-ring')).length, 1, 'Voltar não deve reanimar a linha salva.')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  try {
    await button('Análises').press('Enter')
    await analyticsTitle.waitFor()
    await choose('expense-food')
    // Com movimento reduzido, valor e barras trocam na hora.
    assert.equal(await page.locator('[data-counting]').count(), 0)
    await analysis('R$ 35,90', 'R$ 35,90')
    assert.deepEqual(
      await page
        .locator('.category-bar')
        .evaluateAll(bars => [...new Set(bars.map(bar => getComputedStyle(bar).animationName))]),
      ['none'],
    )
    await frames()
    assert.equal((await motions('editorial-reveal')).length, 2)
    await choose('')
    await button('Carteira').press('Enter')
    await row(expenseName).waitFor()
  } finally {
    await page.emulateMedia({ reducedMotion: null })
  }
  console.log(
    'OK E2 editorial: saldo conta ao entrar na Carteira, sem repetir o fade do resumo ou o realce da linha.',
    JSON.stringify({ recoveredMotion }),
  )
  page.off('request', observeWrite)
  console.log(
    'OK E2 editorial: POST 201 confirmado, falha de leitura preserva recorte anterior, retry GET e uma linha.',
  )
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')

  await waitMonthly(() => button('Próximo mês').click())
  await comparisonSettled(page)
  await page.route('**/v1/monthly?*', route => route.abort('connectionreset'), { times: 1 })
  await button('Mês anterior').click()
  await page
    .getByRole('alert')
    .filter({ hasText: /^Não deu para carregar / })
    .waitFor()
  const releaseRetry = Promise.withResolvers()
  const retryStarted = Promise.withResolvers()
  await comparisonSettled(page)
  await page.route(
    '**/v1/monthly?*',
    async route => {
      retryStarted.resolve()
      await releaseRetry.promise
      await route.continue()
    },
    { times: 1 },
  )
  try {
    await waitMonthly(async () => {
      await button('Tentar de novo').press('Enter')
      await retryStarted.promise
      await register.press('Enter')
      assert(await newTransaction.evaluate(el => el === document.activeElement))
      releaseRetry.resolve()
    })
    await row(expenseName).waitFor()
    assert(
      await newTransaction.evaluate(el => el === document.activeElement),
      'O GET atrasado não deve tirar o foco de Novo lançamento.',
    )
    await page.keyboard.press('Escape')
    await editorPanel.waitFor({ state: 'hidden' })
  } finally {
    releaseRetry.resolve()
  }
  const scope = page.locator(selectors.confirmedScope)
  const clearFilter = button('Limpar')
  const filterFocused = () => categoryFilter(page).evaluate(el => el === document.activeElement)
  const listTotals = async (income, expense) =>
    assert.deepEqual((await page.locator(selectors.ledgerTotals).allTextContents()).map(clean), [income, expense])
  const captureScope = async (name, target = scope) => {
    if (!screenshots) return
    await target.scrollIntoViewIfNeeded()
    await frames()
    await page.screenshot({ path: join(screenshots, `${name}.png`) })
  }
  // O topo continua o do mês; só a lista muda. O recorte vale também em Lançamentos.
  await choose('expense-food')
  await row(expenseName).waitFor()
  await totals('-R$ 35,90', 'R$ 0,00', 'R$ 35,90')
  await captureScope('filtro-na-carteira', page.locator(selectors.ledger))
  await button('Lançamentos').press('Enter')
  assert.equal(await chosenCategory(page), 'expense-food')
  assert.match(await scope.getAttribute('aria-label'), / · Alimentação$/)
  await listTotals('R$ 0,00', 'R$ 35,90')
  assert.equal(await button('Importar extrato').count(), 0)
  await captureScope('filtro-com-resultados')
  await withoutReading(() => clearFilter.press('Enter'))
  assert.equal(await chosenCategory(page), '')
  assert(await filterFocused())
  assert.equal(await clearFilter.count(), 0)
  await button('Importar extrato').waitFor()

  await choose('income-salary')
  const emptyFilter = text('Nenhum lançamento para este filtro.')
  await emptyFilter.waitFor()
  await listTotals('R$ 0,00', 'R$ 0,00')
  assert.equal(await page.locator('.ledger svg[viewBox="0 0 104 80"]').count(), 0)
  await captureScope('filtro-sem-resultados', emptyFilter)
  await withoutReading(() => clearFilter.press('Enter'))
  await row(expenseName).waitFor()
  assert(await filterFocused())

  await choose('expense-food')
  await row(expenseName).waitFor()
  await comparisonSettled(page)
  await page.route('**/v1/monthly?*', route => route.abort('connectionreset'), { times: 1 })
  await button('Próximo mês').click()
  await page.getByText(/Esta é a última versão de .+ que chegou\.$/).waitFor()
  assert.match(await scope.getAttribute('aria-label'), / · Alimentação$/)
  await listTotals('R$ 0,00', 'R$ 35,90')
  assert.equal(await row(expenseName).getByRole('button').count(), 0, 'Dado anterior não abre o lançamento.')
  await captureScope('filtro-dados-anteriores')

  assert.equal((await waitMonthly(() => button('Tentar de novo').press('Enter'))).month, movedMonth)
  await emptyMonth()
  await button('Registrar lançamento').waitFor()
  await captureScope('lancamentos-mes-vazio')
  assert.equal((await waitMonthly(() => button('Mês anterior').click())).month, activeMonth)
  await row(expenseName).waitFor()
  assert.equal(await chosenCategory(page), 'expense-food', 'O mês vazio não desfaz o filtro.')
  await withoutReading(() => clearFilter.press('Enter'))
  await button('Carteira').press('Enter')
  await row(expenseName).waitFor()
  console.log('OK E2 editorial: GET de recuperação atrasado não tira o foco de Registrar.')
  console.log(
    'OK E2 editorial: limpar com e sem linhas mantém mês e restaura foco; dado anterior mantém o filtro e não abre linha; vazio filtrado sem recibo.',
  )

  await register.press('Enter')
  await page.getByRole('radio', { name: 'Despesa', exact: true }).press('ArrowRight')
  assert(await page.getByRole('radio', { name: 'Receita', exact: true }).isChecked())
  await fill(incomeName, '120,50', `${activeMonth}-08`, 'income-salary')
  await newTransaction.waitFor()
  await recordBalanceCount()
  const balanceCard = page.locator('[data-balance]')
  // O bloco lilás é o mesmo nos três sinais; só o valor muda de cor.
  const hero = 'rgb(213, 200, 255)'
  const balanceInk = { positive: 'rgb(12, 56, 38)', zero: 'rgb(12, 56, 38)', negative: 'rgb(156, 20, 32)' }
  // Na Carteira o saldo não tem fundo próprio: vale o do bloco lilás em volta.
  const balanceStyle = () =>
    balanceCard.evaluate(card => {
      const { backgroundColor, backgroundImage } = getComputedStyle(card.closest('.wallet-hero'))
      return {
        ink: getComputedStyle(card.querySelector('dd > span[aria-hidden]')).color,
        surface: backgroundColor,
        image: backgroundImage,
      }
    })
  async function recordBalanceColors(destination) {
    await balanceCard.evaluate((card, sign) => {
      const current = () => document.querySelector('[data-balance]')
      const inkOf = card => getComputedStyle(card.querySelector('dd > span[aria-hidden]')).color
      const before = inkOf(card)
      const inks = new Set()
      const surfaces = new Set()
      let frame
      function sample() {
        const balance = current()
        if (balance?.dataset.balance === sign) {
          inks.add(inkOf(balance))
          surfaces.add(getComputedStyle(balance.closest('.wallet-hero')).backgroundColor)
        }
        frame = requestAnimationFrame(sample)
      }
      frame = requestAnimationFrame(sample)
      window.readBalanceColors = () => {
        cancelAnimationFrame(frame)
        return { before, after: inkOf(current()), inks: [...inks], surfaces: [...surfaces] }
      }
    }, destination)
  }
  async function expectBalanceColors(from, to) {
    await balanceCard.evaluate(card =>
      Promise.all(card.getAnimations({ subtree: true }).map(animation => animation.finished)),
    )
    const palette = await page.evaluate(() => window.readBalanceColors())
    assert.equal(palette.before, balanceInk[from])
    assert.equal(palette.after, balanceInk[to])
    assert(
      palette.inks.some(color => color !== palette.before && color !== palette.after),
      'Cruzar zero deve interpolar a cor do valor do saldo.',
    )
    assert.deepEqual(palette.surfaces, [hero], 'O fundo do saldo não deve mudar com o sinal.')
  }
  await recordBalanceColors('positive')
  const income = (
    await loseResponse(
      '**/v1/incomes',
      'POST',
      () => button('Salvar receita').click(),
      async writes => {
        await button('Tentar salvar novamente').waitFor()
        assert.equal(await field('Descrição').inputValue(), incomeName)
        assert.equal(await amountField.inputValue(), '120,50')
        assert.equal(await amountField.isDisabled(), true)
        await button('Tentar salvar novamente').click()
        await row(incomeName).waitFor()
        assert.deepEqual(
          writes.map(w => w.status),
          [201, 200],
        )
        assert.equal(writes[0].body, writes[1].body)
        assert.equal(await row(incomeName).count(), 1)
      },
    )
  )[0].response
  await totals('R$ 84,60', 'R$ 120,50', 'R$ 35,90')
  assert.match(await page.locator('[data-balance="positive"] [data-balance-sign]').innerText(), /^Sobraram em /)

  const incomeToast = page.getByRole('status').filter({ hasText: 'Receita salva.' })
  await incomeToast.waitFor()
  const countdown = incomeToast.locator('.toast-countdown')
  assert.deepEqual(
    await countdown.evaluate(node => {
      const style = getComputedStyle(node)
      return [style.animationName, style.animationDuration, style.animationTimingFunction]
    }),
    ['toast-countdown', '2s', 'linear'],
  )
  await expectBalanceCount('-R$ 35,90', 'R$ 84,60')
  await expectBalanceColors('negative', 'positive')
  console.log('OK E2 editorial: nova transação conta do saldo anterior ao confirmado e interpola a cor ao cruzar zero.')
  await button('Planejamento').press('Enter')
  assert(await incomeToast.isVisible(), 'Trocar de tela não deve desmontar o aviso antes do prazo.')
  await page.waitForFunction(() => {
    const bar = document.querySelector('.toast-countdown')
    if (!bar) return false
    const fraction = new DOMMatrixReadOnly(getComputedStyle(bar).transform).a
    return fraction > 0 && fraction < 0.9
  })
  await incomeToast.waitFor({ state: 'hidden', timeout: 3500 })
  await button('Carteira').press('Enter')
  assert.equal(await incomeToast.count(), 0)
  console.log('OK E2: aviso global de receita, barra regressiva de 2 s e expiração sem reaparecer ao navegar.')
  console.log(
    'OK E2: despesa 201 e receita 201 com perda após commit, replay 200 com UUID/corpo idênticos, uma linha e totais.',
  )

  // O recorte feito na tela dá, centavo por centavo, os totais que a API daria para cada categoria.
  await button('Análises').press('Enter')
  await analyticsTitle.waitFor()
  await countingDone(page)
  const cents = value => Number(value.replace(/[^\d-]/g, ''))
  const readAnalysis = async () => (await page.locator(selectors.analyticsTotals).allTextContents()).map(cents)
  const fromApi = async (query = '') => {
    const response = await page.request.get(`${origin}/v1/monthly?month=${activeMonth}${query}`, {
      headers: { authorization: authorizationA },
    })
    assert.equal(response.status(), 200)
    return response.json()
  }
  const largestOf = (items, kind) => items.filter(item => item.kind === kind).map(item => item.amountCents)
  // As faixas, somadas, dão o total da API; cada uma, a soma dos lançamentos dos dias dela.
  const expectWeeks = async (items, kinds) => {
    const weeks = await readWeeks(page)
    assert.equal(weeks.length, Math.ceil(new Date(...activeMonth.split('-').map(Number), 0).getDate() / 7))
    weeks.forEach((week, index) => {
      for (const kind of kinds) {
        const inWeek = items.filter(
          item => item.kind === kind && Math.floor((Number(item.occurredOn.slice(8)) - 1) / 7) === index,
        )
        const total = inWeek.reduce((sum, item) => sum + item.amountCents, 0)
        assert.equal(week[kind], total, `${week.days}: ${kind} diferente da API.`)
      }
    })
  }
  const whole = await fromApi()
  const { incomeCents, expenseCents, balanceCents } = whole.totals
  assert.deepEqual(
    await readAnalysis(),
    [expenseCents, incomeCents, balanceCents, Math.max(...largestOf(whole.items, 'expense'))],
    'Análises diferente do total da API.',
  )
  await expectWeeks(whole.items, ['income', 'expense'])
  for (const id of Object.keys(categories)) {
    await choose(id)
    const { totals: cropped, items } = await fromApi(`&categoryId=${id}`)
    const kind = id.startsWith('income') ? 'income' : 'expense'
    await countingDone(page)
    assert.deepEqual(
      await readAnalysis(),
      [cropped[`${kind}Cents`], ...(items.length ? [Math.max(...largestOf(items, kind))] : [])],
      `Recorte de ${id} diferente do total da API.`,
    )
    assert.equal(
      cents(await page.locator(`${selectors.analyticsMain} dd > span[aria-hidden]`).textContent()),
      cropped[`${kind}Cents`],
      `A contagem de ${id} deve terminar no valor da API.`,
    )
    await expectWeeks(items, [kind])
  }
  await choose('')
  await button('Carteira').press('Enter')
  await row(expenseName).waitFor()
  console.log(
    'OK E2: totais, maior gasto e semanas de Análises iguais aos da API no mês e nas dez categorias, sem reler o mês.',
  )

  await runWalletPilotJourney(page, screenshots, expense, origin)
  await button('Planejamento').press('Enter')
  await noLimits.waitFor()
  await recordBalanceCount(selectors.analyticsMain)
  await button('Análises').press('Enter')
  const entriesLink = button('Ver lançamentos')
  await entriesLink.waitFor()
  assert.equal(new URL(page.url()).searchParams.get('area'), 'analises')
  await expectBalanceCount('R$ 0,00', 'R$ 35,90', selectors.analyticsMain)
  await analysis('R$ 35,90', 'R$ 120,50', 'R$ 84,60', 'R$ 35,90')
  console.log('OK E2 editorial: gasto conta ao abrir Análises e mantém o valor confirmado.')
  // Tocar na barra filtra a tela e leva ao bloco lilás; a barra tocada continua com o foco.
  const foodBar = page.getByRole('region', { name: 'Para onde foi' }).locator('[data-category="expense-food"]')
  assert.match(await foodBar.textContent(), /35,90/)
  await withoutReading(() => foodBar.press('Enter'))
  assert.equal(await foodBar.getAttribute('aria-pressed'), 'true')
  assert.match(await page.locator(selectors.confirmedScope).getAttribute('class'), /go-to-target/)
  assert.equal(await chosenCategory(page), 'expense-food')
  await analysis('R$ 35,90', 'R$ 35,90')
  await withoutReading(() => entriesLink.press('Enter'))
  assert.equal(new URL(page.url()).searchParams.get('area'), 'lancamentos')
  assert.equal(await chosenCategory(page), 'expense-food')
  await page.waitForFunction(() => document.activeElement.id === 'ledger-title')
  await openEntry(expenseName)
  await field('Descrição').fill('Rascunho de navegação')
  const back = button('Voltar para Análises')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('Escape')
  const discard = discardQuestion(page)
  await discard.waitFor()
  assert.equal(await discard.evaluate(el => getComputedStyle(el).animationName), 'none')
  assert(await button('Continuar').evaluate(el => el === document.activeElement))
  await page.keyboard.press('Escape')
  await page.emulateMedia({ reducedMotion: null })
  assert.equal(await field('Descrição').inputValue(), 'Rascunho de navegação')
  await button('Fechar').press('Enter')
  await button('Descartar').press('Enter')
  await page.locator(selectors.transactionDialog).waitFor({ state: 'hidden' })
  // A volta desfaz a troca feita em Lançamentos.
  await choose('')
  await withoutReading(() => back.press('Enter'))
  assert.equal(new URL(page.url()).searchParams.get('area'), 'analises')
  await page.waitForFunction(id => document.activeElement.id === id, ids.analyticsEntries)
  assert.equal(await chosenCategory(page), 'expense-food')
  await choose('')
  await button('Carteira').press('Enter')
  console.log(
    'OK E2 editorial: Planejamento → Análises → Lançamentos, descarte confirmado, recorte e foco restaurados.',
  )

  await countingDone(page)
  await openEntry(expenseName)
  await amountField.fill('150,50')
  await recordBalanceCount()
  await recordBalanceColors('negative')
  await waitMonthly(() => button('Salvar alterações').press('Enter'))
  await expectBalanceCount('R$ 84,60', '-R$ 30,00')
  await expectBalanceColors('positive', 'negative')
  assert.match(await page.locator('[data-balance="negative"] [data-balance-sign]').innerText(), /^Faltaram em /)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  try {
    await openEntry(expenseName)
    await amountField.fill('120,50')
    await resetMotions()
    await waitMonthly(() => button('Salvar alterações').press('Enter'))
    await totals('R$ 0,00', 'R$ 120,50', 'R$ 120,50')
    // Com movimento reduzido, o destaque fica parado (`steps(1)` não interpola) e some sozinho.
    await expectHighlight('steps(1)')
    await page.locator('.go-to-target').waitFor({ state: 'detached' })
    assert.equal(await balanceCard.getAttribute('data-balance'), 'zero')
    assert.match(await balanceCard.locator('[data-balance-sign]').innerText(), /^Nem sobrou nem faltou em /)
    assert.deepEqual(await balanceStyle(), { ink: balanceInk.zero, surface: hero, image: 'none' })
    assert.deepEqual(
      await balanceCard.evaluate(card => card.getAnimations({ subtree: true }).map(animation => animation.playState)),
      [],
    )
    assert.equal(await page.locator('[data-counting]').count(), 0)
    await openEntry(expenseName)
    await amountField.fill('35,90')
    await waitMonthly(() => button('Salvar alterações').press('Enter'))
    await totals('R$ 84,60', 'R$ 120,50', 'R$ 35,90')
  } finally {
    await page.emulateMedia({ reducedMotion: null })
  }
  console.log(
    'OK E2 editorial: o valor passa de verde a vermelho na contagem, sobre o mesmo lilás; com movimento reduzido, muda na hora.',
  )

  await choose('expense-food')
  await row(expenseName).waitFor()
  assert.equal(await row(incomeName).count(), 0)
  await totals('R$ 84,60', 'R$ 120,50', 'R$ 35,90')
  const expensePath = `/v1/transactions/${expense.id}`
  const renamed = `${expenseName} editada`
  await page.evaluate(() => {
    const samples = []
    window.balanceSamples = samples
    const observer = new MutationObserver(() => {
      const visual = document.querySelector('[data-balance] [aria-hidden="true"][data-counting]')
      if (!visual || samples.at(-1)?.label === visual.textContent) return
      samples.push({
        label: visual.textContent,
        final: document.querySelector('[data-balance-final]').textContent,
        time: performance.now(),
      })
    })
    observer.observe(document.querySelector('.stage'), { attributes: true, childList: true, subtree: true })
    window.stopBalanceSamples = () => observer.disconnect()
  })
  await openEntry(expenseName)
  await field('Descrição').fill(renamed)
  await amountField.fill('36,00')
  await waitMonthly(() => button('Salvar alterações').press('Enter'))
  const updatedRow = row(renamed).getByRole('button')
  await updatedRow.waitFor()
  await page.waitForFunction(
    id =>
      document.activeElement.contains(document.getElementById(`entry-${id}`)) &&
      document.activeElement.tagName === 'BUTTON',
    expense.id,
  )
  await page.waitForFunction(() => window.balanceSamples.length > 1 && !document.querySelector('[data-counting]'))
  const balanceSamples = await page.evaluate(() => {
    window.stopBalanceSamples()
    return window.balanceSamples
  })
  const rendered = balanceSamples.map(sample => Number(sample.label.replace(/\D/g, '')))
  assert.equal(rendered[0], 8460)
  assert(rendered.every((value, i) => value >= 8450 && (i === 0 || value === rendered[i - 1] - 1)))
  assert(balanceSamples.every(sample => clean(sample.final) === 'R$ 84,50'))
  await totals('R$ 84,50', 'R$ 120,50', 'R$ 36,00')
  console.log(
    'OK E2 editorial: saldo conta em centavos e expõe valor final desde a confirmação.',
    JSON.stringify(rendered),
  )

  await openEntry(renamed)
  await field('Descrição').fill(expenseName)
  await amountField.fill('35,90')
  const heldRefresh = Promise.withResolvers()
  const refreshStarted = Promise.withResolvers()
  const sent = []
  const watchSave = request => {
    if (request.url().endsWith(expensePath) && request.method() === 'PUT') sent.push(request.method())
  }
  page.on('request', watchSave)
  await comparisonSettled(page)
  await page.route(
    '**/v1/monthly?*',
    async route => {
      refreshStarted.resolve()
      await heldRefresh.promise
      await route.continue()
    },
    { times: 1 },
  )
  await page.emulateMedia({ reducedMotion: 'reduce' })
  try {
    await waitMonthly(async () => {
      await button('Salvar alterações').press('Enter')
      await refreshStarted.promise
      await register.press('Enter')
      assert(await newTransaction.evaluate(el => el === document.activeElement))
      heldRefresh.resolve()
    })
    await row(expenseName).getByRole('button', { name: expenseName, exact: true }).waitFor()
    assert.equal(await page.locator('[data-counting]').count(), 0)
    assert.equal(clean(await page.locator('[data-balance] dd > span[aria-hidden]').textContent()), 'R$ 84,60')
    await frames()
    assert(
      await newTransaction.evaluate(el => el === document.activeElement),
      'O GET atrasado após PUT não deve tirar o foco de Novo lançamento.',
    )
    assert.deepEqual(sent, ['PUT'])
    await page.keyboard.press('Escape')
    await editorPanel.waitFor({ state: 'hidden' })
  } finally {
    heldRefresh.resolve()
    page.off('request', watchSave)
    await page.emulateMedia({ reducedMotion: null })
  }
  console.log(
    'OK E2 editorial: após PUT, foco volta à linha se não houve outra ação; GET atrasado preserva Registrar e não repete o PUT.',
  )
  await page.route(`**${expensePath}`, route => route.abort('connectionreset'), { times: 1 })
  await openEntry(expenseName)
  await text('Não foi possível carregar o lançamento.').waitFor()
  assert.equal(await field('Descrição').count(), 0)
  const read = page.waitForResponse(r => r.url().endsWith(expensePath) && r.request().method() === 'GET')
  await button('Tentar carregar novamente').click()
  assert.equal((await read).status(), 200)
  await page.getByRole('radio', { name: 'Despesa', exact: true }).press('ArrowRight')
  await fill(expenseName, '46,05', `${movedMonth}-09`, 'income-extra')

  const edited = await loseResponse(
    `**${expensePath}`,
    'PUT',
    () => button('Salvar alterações').click(),
    async writes => {
      await button('Verificar operação').waitFor()
      assert(await button('Verificar operação').evaluate(el => el === document.activeElement))
      assert.equal(await field('Descrição').inputValue(), expenseName)
      assert.equal(await amountField.inputValue(), '46,05')
      assert.equal(writes[0].status, 200)
      const read = page.waitForRequest(
        r => r.url().endsWith(expensePath) && r.method() === 'GET' && r.headers()['x-operation-id'],
      )
      await button('Verificar operação').click()
      assert.equal((await read).headers()['x-operation-id'], writes[0].operationId)
      await text('Nenhum lançamento para este filtro.').waitFor()
      await page.waitForFunction(() => document.activeElement.id === 'ledger-title')
      assert.equal(writes.length, 1)
    },
  )
  console.log('OK E2: diálogo protege o rascunho e mantém verificação de escrita incerta.')
  await totals('R$ 120,50', 'R$ 120,50', 'R$ 0,00')
  assert.equal(await chosenCategory(page), 'expense-food')
  const outsideNotice = page.locator('#outside-write-notice')
  await outsideNotice.waitFor({ timeout: 3000 })
  assert.match(await outsideNotice.innerText(), /Lançamento salvo em .+ não faz parte do recorte selecionado\./)
  await page
    .getByRole('status')
    .filter({ hasText: 'Lançamento atualizado.' })
    .waitFor({ state: 'hidden', timeout: 3500 })
  await layout(320, 720, 'etapa2-fora-do-recorte-320.png', outsideNotice)
  await layout(1280, 900, 'etapa2-fora-do-recorte-1280.png', outsideNotice)
  await choose('')
  assert.equal(await outsideNotice.count(), 0)
  console.log('OK E2: aviso fora do recorte sobrevive ao toast, cabe a 320/1280 px e some ao mudar a categoria.')
  await totals('R$ 120,50', 'R$ 120,50', 'R$ 0,00')
  await waitMonthly(() => button('Próximo mês').click())
  await totals('R$ 46,05', 'R$ 46,05', 'R$ 0,00')
  assert.equal(await row(expenseName).count(), 1)
  const changed = await page.request.get(`${origin}${expensePath}`, { headers: { authorization: authorizationA } })
  assert.deepEqual(await changed.json(), {
    id: expense.id,
    description: expenseName,
    kind: 'income',
    amountCents: 4605,
    occurredOn: `${movedMonth}-09`,
    categoryId: 'income-extra',
  })
  console.log(
    'OK E2: leitura por ID, PUT com perda após commit, comprovante autorizado sem replay, mudou tipo/data/valor, mês/categoria/lista/totais corretos.',
  )

  await openEntry(expenseName)
  await field('Descrição').fill('Rascunho mantido ao cancelar')
  let deleteRequests = 0
  const watchDelete = r => {
    if (r.method() === 'DELETE' && r.url().endsWith(expensePath)) deleteRequests++
  }
  page.on('request', watchDelete)
  await button('Excluir lançamento').click()
  await dialog.waitFor()
  await layout(320, 720, 'etapa2-excluir-320.png', dialog)
  assert(await dialog.evaluate(d => d.contains(document.activeElement)))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await field('Descrição').inputValue(), 'Rascunho mantido ao cancelar')
  assert.equal(deleteRequests, 0)
  assert.equal(
    (await page.request.get(`${origin}${expensePath}`, { headers: { authorization: authorizationA } })).status(),
    200,
  )
  assert.equal(await button('Excluir lançamento').evaluate(e => e === document.activeElement), true)
  await layout(320, 720, 'etapa2-editar-320.png', button('Salvar alterações'))
  await layout(1280, 900, 'etapa2-editar-1280.png', button('Salvar alterações'))

  const deleteWrites = await loseResponse(
    `**${expensePath}`,
    'DELETE',
    async () => {
      await button('Excluir lançamento').click()
      await layout(1280, 900, 'etapa2-excluir-1280.png', dialog)
      await confirmDelete().click()
    },
    async writes => {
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
      await comparisonSettled(page)
      await page.route('**/v1/monthly?*', route => route.abort('connectionreset'), { times: 1 })
      await button('Verificar operação').click()
      await page.getByRole('alert').filter({ hasText: 'Lançamento excluído. Não deu para atualizar a tela' }).waitFor()
      await button('Tentar de novo').click()
      await emptyMonth()
      assert.equal(deleteRequests, 1, 'Repetir a consulta não deve reenviar DELETE.')
    },
  )
  console.log(
    'OK E2: Escape cancela exclusão e restaura foco; DELETE confirmado perdeu resposta; 404 sozinho não confirma; comprovante confirma e falha de releitura repete somente GET.',
  )

  await signOut(page)
  const authorizationB = await login(b)
  const incomePath = `/v1/transactions/${income.id}`
  const hidden = async (method, path, data, id = randomUUID()) => {
    const response = await page.request.fetch(`${origin}${path}`, {
      method,
      data,
      headers: { authorization: authorizationB, 'X-Operation-Id': id },
    })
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
  await signOut(page)
  const freshA = await login(a)
  const preserved = await page.request.get(`${origin}${incomePath}`, { headers: { authorization: freshA } })
  assert.equal(preserved.status(), 200)
  assert.deepEqual(await preserved.json(), income)
  assert.deepEqual(exceptions, [])
  console.log(
    'OK E2: dois Bearers reais; B não lê, edita ou exclui receita de A nem lê comprovantes; A preserva registro.',
  )
}
