import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { amountField, chooseCategory, chosenCategory, clean, exact, selectors, signOut } from './selectors.mjs'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const civilClock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

// Usa a conta B, que as outras jornadas deixam sem lançamentos: todos os valores abaixo são contas feitas à mão.
export async function browseBudgetJourney(browser, [, b], screenshots, origin) {
  const page = browser.pages()[0]
  page.setDefaultTimeout(8000)
  const exceptions = []
  const onError = error => exceptions.push(error.name)
  page.on('pageerror', onError)
  const button = name => page.getByRole('button', { name, ...exact })
  const heading = name => page.getByRole('heading', { name, ...exact })
  const field = name => page.getByLabel(name, exact)
  const dialog = name => page.getByRole('dialog', { name: `Limite de ${name}`, ...exact })
  const toast = message => page.getByRole('status').filter({ hasText: message })
  const area = name =>
    page.getByRole('navigation', { name: 'Navegação financeira', ...exact }).getByRole('button', { name, ...exact })
  const focused = (locator, message) =>
    locator
      .evaluate(node => node === document.activeElement)
      .then(value => assert(value, `Foco fora do lugar: ${message}`))
  const focusReaches = id => page.waitForFunction(id => document.activeElement.id === id, id)
  const group = name => page.getByRole('region', { name, ...exact })
  const lines = async name => (await group(name).getByRole('listitem').allInnerTexts()).map(clean)
  const total = page.locator('[data-budget-total]')
  const summary = page.locator('#budget-summary')
  const editing = page.locator('[id^="limit-expense-"], [id^="define-limit-"]')
  const budgetWrites = []
  const onRequest = request => {
    const url = new URL(request.url())
    if (!url.pathname.startsWith('/v1/budgets/')) return
    if (request.method() === 'PUT' || request.method() === 'DELETE')
      budgetWrites.push({ method: request.method(), path: url.pathname + url.search, body: request.postDataJSON() })
  }
  page.on('request', onRequest)

  const today = civilClock.format(new Date())
  const [year, month, day] = today.split('-').map(Number)
  const currentMonth = today.slice(0, 7)
  const monthAt = offset => new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7)
  // Hoje ainda conta.
  const daysLeft = new Date(Date.UTC(year, month, 0)).getUTCDate() - day + 1
  const days = daysLeft === 1 ? 'Último dia do mês' : `${daysLeft} dias para virar o mês`
  const currentName = monthName.format(new Date(Date.UTC(year, month - 1, 1))).split(' ')[0]
  const nextName = monthName.format(new Date(Date.UTC(year, month, 1))).split(' ')[0]
  const until = `Até ${new Date(Date.UTC(year, month, 0)).getUTCDate()} de ${currentName}`
  const perDay = cents => `${clean(brl.format(Math.floor(cents / daysLeft) / 100))} por dia`

  /** Espera o total e confere o rótulo, a linha de apoio, o que já foi usado e planejado e o meio do anel. */
  async function expectTotal(label, value, support, parts) {
    await total.locator('.sr-only').filter({ hasText: value }).waitFor()
    assert.equal(clean(await total.locator('dt').innerText()), label)
    assert.equal(clean(await total.locator('.sr-only').textContent()), value)
    // O valor desenhado conta até o confirmado.
    await page.locator('[data-counting]').waitFor({ state: 'hidden' })
    assert.equal(clean(await total.locator('[aria-hidden]').textContent()), value)
    assert.equal(clean(await total.locator('dd').last().innerText()), support)
    const shown = clean(await summary.innerText()).replace(/ +/g, ' ')
    for (const part of parts) assert(shown.includes(part), `"${part}" ausente no bloco do topo: ${shown}`)
  }
  /** Confere nome, valor que importa, situação e gasto de cada linha com limite, na ordem da tela. */
  async function expectLimited(expected) {
    const rows = await lines('Com limite')
    assert.equal(rows.length, expected.length, `Linhas com limite: ${rows.join(' | ')}`)
    expected.forEach((parts, index) => {
      assert(rows[index].startsWith(parts[0]), `Linha ${index + 1} deveria ser ${parts[0]}: ${rows[index]}`)
      for (const part of parts) assert(rows[index].includes(part), `"${part}" ausente em: ${rows[index]}`)
    })
    return rows
  }
  async function layout(name) {
    for (const [width, height] of [
      [320, 720],
      [390, 844],
      [1280, 900],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => document.fonts.ready.then(() => null))
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `Rolagem horizontal em ${width} px (${name}).`,
      )
      const open = page.locator('dialog[open]')
      if (await open.count())
        assert(await open.evaluate(node => node.scrollWidth <= node.clientWidth), `Diálogo cortado em ${width} px.`)
      if (!screenshots) continue
      await mkdir(screenshots, { recursive: true })
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter(animation => animation.effect.getComputedTiming().endTime < 1000)
            .map(animation => animation.finished),
        ).then(() => null),
      )
      await page.screenshot({ path: join(screenshots, `${name}-${width}.png`), fullPage: !(await open.count()) })
    }
  }

  await page.goto(origin)
  const email = field('E-mail')
  await email.or(button('Configurações')).first().waitFor()
  if (await button('Configurações').isVisible()) await signOut(page)
  await email.fill(b.email)
  await field('Senha').fill(b.password)
  const signedIn = page.waitForRequest(request => request.url().includes('/v1/monthly?'))
  await field('Senha').press('Enter')
  const { authorization } = (await signedIn).headers()
  await page.getByRole('heading', { name: /^Nada em .+ ainda$/ }).waitFor()
  for (const [description, amountCents, categoryId] of [
    ['Mercado do orçamento', 71240, 'expense-food'],
    ['Cinema do orçamento', 4600, 'expense-leisure'],
    ['Farmácia do orçamento', 5000, 'expense-health'],
  ]) {
    const response = await page.request.post(`${origin}/v1/expenses`, {
      headers: { authorization },
      data: { id: randomUUID(), description, amountCents, categoryId, occurredOn: today },
    })
    assert.equal(response.status(), 201)
  }

  // 1) Sem limite: só o gasto real, do maior para o menor, e o convite.
  await area('Planejamento').press('Enter')
  await focusReaches('monthly-title')
  await heading('Quanto você quer gastar por mês?').waitFor()
  const byName = rows => rows.map(row => row.match(/^(\S+)\s+(Gastou R\$ [\d.,]+|Nenhum gasto ainda)/).slice(1))
  assert.deepEqual(byName(await lines('Ainda sem limite')), [
    ['Alimentação', 'Gastou R$ 712,40'],
    ['Saúde', 'Gastou R$ 50,00'],
    ['Lazer', 'Gastou R$ 46,00'],
    ['Educação', 'Nenhum gasto ainda'],
    ['Outros', 'Nenhum gasto ainda'],
    ['Transporte', 'Nenhum gasto ainda'],
  ])
  await layout('planejamento-sem-limite')

  // 2) O diálogo pelo teclado: foco no campo, Tab preso, Escape devolve o foco, zero não é enviado.
  const defineFood = page.locator('#define-limit-expense-food')
  await defineFood.press('Enter')
  const amount = field('Quanto por mês?')
  await focused(amount, 'abrir o limite foca o valor')
  const reading = page.locator('#limit-reading')
  const reads = async sentence => assert.equal(clean(await reading.innerText()), sentence)
  await reads(`Em ${currentName}, R$ 712,40 até aqui.`)
  await page.getByText(`Vale a partir de ${currentName}. Os meses anteriores não mudam.`, exact).waitFor()
  assert.equal(await button('Remover limite').count(), 0, 'Categoria sem limite não tem o que remover.')
  await page.keyboard.press('Shift+Tab')
  await focused(button('Fechar'), 'Shift+Tab no valor vai a Fechar')
  await page.keyboard.press('Shift+Tab')
  await focused(button('Salvar limite'), 'Shift+Tab no primeiro controle vai ao último')
  await page.keyboard.press('Tab')
  await focused(button('Fechar'), 'Tab no último controle volta ao primeiro')
  await page.keyboard.press('Escape')
  await dialog('Alimentação').waitFor({ state: 'hidden' })
  await focused(defineFood, 'Escape devolve o foco a "Definir limite"')
  await page.keyboard.press('Enter')
  await page.keyboard.type('0')
  await page.keyboard.press('Enter')
  await page.getByText('Informe um valor.', exact).waitFor()
  await focused(amount, 'valor inválido mantém o foco no campo')
  assert.deepEqual(budgetWrites, [], 'Valor inválido não pode ser enviado.')

  /** O cartão ou a linha da categoria recebe o destaque de `goTo`. */
  const highlighted = category => page.locator(`#budget-line-${category}.go-to-target`).waitFor()

  // 3) Três limites: 800,00 + 300,00 + 160,00.
  async function setLimit(category, name, digits, cents) {
    const saved = page.waitForResponse(response => response.request().method() === 'PUT')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type(digits)
    await page.keyboard.press('Enter')
    const response = await saved
    assert.equal(response.status(), 200)
    assert.deepEqual(await response.json(), { month: currentMonth, categoryId: category, limitCents: cents })
    await toast('Limite salvo.').waitFor()
    await dialog(name).waitFor({ state: 'hidden' })
  }
  await setLimit('expense-food', 'Alimentação', '80000', 80000)
  await highlighted('expense-food')
  await focusReaches('limit-expense-food')
  for (const [category, name, digits, cents] of [
    ['expense-transport', 'Transporte', '30000', 30000],
    ['expense-leisure', 'Lazer', '16000', 16000],
  ]) {
    await page.locator(`#define-limit-${category}`).press('Enter')
    await setLimit(category, name, digits, cents)
    await highlighted(category)
    await focusReaches(`limit-${category}`)
  }
  assert.deepEqual(
    budgetWrites.map(({ method, path, body }) => [method, path, body]),
    [
      ['PUT', '/v1/budgets/expense-food', { month: currentMonth, limitCents: 80000 }],
      ['PUT', '/v1/budgets/expense-transport', { month: currentMonth, limitCents: 30000 }],
      ['PUT', '/v1/budgets/expense-leisure', { month: currentMonth, limitCents: 16000 }],
    ],
    'Cada limite deve ser um PUT, com o valor só no corpo.',
  )
  // 1.260,00 − (712,40 + 46,00) = 501,60; os 50,00 de Saúde ficam fora.
  await expectTotal('Restam para gastar', 'R$ 501,60', `${until}, em 3 categorias`, [
    'Já usou R$ 758,40',
    'Planejou R$ 1.260,00',
    days,
  ])
  await expectLimited([
    ['Alimentação', 'Perto do limite', 'Restam R$ 87,60'],
    ['Lazer', 'Restam R$ 114,00'],
    ['Transporte', 'Restam R$ 300,00'],
  ])
  console.log('OK orçamento: diálogo por teclado, valor zero recusado sem envio e três limites gravados.')

  // 4) Uma despesa de 340,00 registrada na Carteira passa do limite de Transporte.
  await area('Carteira').press('Enter')
  await button('Registrar').press('Enter')
  await field('Descrição').fill('Passagem do orçamento')
  await amountField(page).fill('340,00')
  await chooseCategory(page, 'expense-transport')
  await button('Salvar despesa').press('Enter')
  await toast('Despesa salva.').waitFor()
  await area('Planejamento').press('Enter')
  async function expectExceeded() {
    // 1.260,00 − (712,40 + 340,00 + 46,00) = 161,60: o excesso de Transporte reduz o total.
    await expectTotal('Restam para gastar', 'R$ 161,60', `${until}, em 3 categorias`, [
      'Já usou R$ 1.098,40',
      'Planejou R$ 1.260,00',
      days,
    ])
    const [over, near, within] = await expectLimited([
      ['Transporte', 'Passou R$ 40,00', 'R$ 340,00 de R$ 300,00'],
      ['Alimentação', 'Perto do limite', 'Restam R$ 87,60', 'R$ 712,40 de R$ 800,00', perDay(8760)],
      ['Lazer', 'Restam R$ 114,00', 'R$ 46,00 de R$ 160,00', perDay(11400)],
    ])
    assert.doesNotMatch(over, /Restam|por dia|Limite atingido|Perto do limite/)
    assert.doesNotMatch(near, /Passou|Limite atingido/)
    assert.doesNotMatch(within, /Passou|Limite atingido|Perto do limite/)
    assert.deepEqual(byName(await lines('Ainda sem limite')), [
      ['Saúde', 'Gastou R$ 50,00'],
      ['Educação', 'Nenhum gasto ainda'],
      ['Outros', 'Nenhum gasto ainda'],
    ])
  }
  await expectExceeded()
  await page.reload()
  await expectExceeded()
  assert.equal(new URL(page.url()).search, '?area=planejamento', 'A URL guarda só a área.')
  assert(
    await page.evaluate(() => Object.values(localStorage).every(value => !/expense-|limitCents/.test(value))),
    'Limite ou gasto não pode ir para o localStorage.',
  )
  await layout('planejamento-acima')
  await page.locator('#limit-expense-transport').press('Enter')
  assert.equal(await amount.inputValue(), '300,00', 'Editar começa do limite salvo.')
  const capital = currentName.charAt(0).toUpperCase() + currentName.slice(1)
  await reads(`${capital} já passou R$ 40,00 desse valor.`)
  await layout('planejamento-limite')
  await page.keyboard.press('Escape')
  await focused(page.locator('#limit-expense-transport'), 'Escape devolve o foco à linha')
  console.log('OK orçamento: total e situações conferem com a conta à mão, antes e depois de recarregar.')

  // 5) O mês seguinte herda os limites e o anterior não muda; nenhum dos dois aceita edição.
  await button('Próximo mês').click()
  await expectTotal(`Planejado para ${nextName}`, 'R$ 1.260,00', 'Em 3 categorias, ainda sem gastos', [
    'ainda não começou',
  ])
  assert.equal(await page.locator('[data-ring-share]').count(), 0, 'Mês futuro não tem anel preenchido.')
  assert.deepEqual(await lines('Com limite'), [
    'Alimentação Limite de R$ 800,00',
    'Transporte Limite de R$ 300,00',
    'Lazer Limite de R$ 160,00',
  ])
  assert.equal(await editing.count(), 0, 'Mês futuro é só leitura.')
  await layout('planejamento-futuro')
  await button('Mês atual').click()
  await expectExceeded()
  await button('Mês anterior').click()
  await page.getByRole('heading', { name: /^Nenhum limite em / }).waitFor()
  assert.equal(await group('Com limite').count(), 0, 'O limite de agora não vale para o mês anterior.')
  assert.equal(await editing.count(), 0, 'Mês anterior é só leitura.')
  await layout('planejamento-anterior')
  for (const offset of [-1, 1]) {
    const response = await page.request.put(`${origin}/v1/budgets/expense-food`, {
      headers: { authorization },
      data: { month: monthAt(offset), limitCents: 100 },
    })
    assert.deepEqual(
      [response.status(), await response.json()],
      [409, { code: 'conflict' }],
      'Só o mês atual aceita gravação.',
    )
  }
  await button('Mês atual').click()
  await expectExceeded()
  console.log('OK orçamento: mês seguinte herda os limites, mês anterior fica sem eles, e ambos são só leitura.')

  // 6) O PUT é gravado, mas a resposta se perde: a tela relê, confirma e não envia de novo.
  const sent = budgetWrites.length
  const committed = []
  const limitPath = '**/v1/budgets/expense-transport'
  const loseAnswer = async route => {
    const response = await route.fetch({ maxRetries: 0 })
    committed.push(response.status())
    await route.abort('connectionreset')
  }
  await page.route(limitPath, loseAnswer)
  try {
    await page.locator('#limit-expense-transport').press('Enter')
    const checked = page.waitForResponse(response => new URL(response.url()).pathname === '/v1/budgets')
    await page.keyboard.type('34000')
    await page.keyboard.press('Enter')
    assert.equal((await checked).status(), 200)
    await toast('Limite salvo.').waitFor()
    await dialog('Transporte').waitFor({ state: 'hidden' })
  } finally {
    await page.unroute(limitPath, loseAnswer)
  }
  assert.deepEqual(committed, [200], 'O limite deve ter sido gravado antes de a resposta se perder.')
  assert.equal(budgetWrites.length, sent + 1, 'A reconciliação não pode repetir o PUT.')
  // 800,00 + 340,00 + 160,00 = 1.300,00; menos 1.098,40.
  await expectTotal('Restam para gastar', 'R$ 201,60', `${until}, em 3 categorias`, ['Planejou R$ 1.300,00', days])
  const [reached] = await expectLimited([
    ['Transporte', 'Limite atingido', 'Restam R$ 0,00', 'R$ 340,00 de R$ 340,00'],
    ['Alimentação', 'Perto do limite', 'Restam R$ 87,60'],
    ['Lazer', 'Restam R$ 114,00'],
  ])
  assert.doesNotMatch(reached, /Passou|por dia/)
  await focusReaches('limit-expense-transport')
  console.log('OK orçamento: resposta do PUT perdida após o commit, confirmada por releitura e sem segundo envio.')

  // 7) Remover: Lazer volta a "Ainda sem limite" e o mês seguinte também deixa de ter o limite.
  await page.locator('#limit-expense-leisure').press('Enter')
  const removed = page.waitForResponse(response => response.request().method() === 'DELETE')
  await button('Remover limite').press('Enter')
  assert.deepEqual(await (await removed).json(), {
    month: currentMonth,
    categoryId: 'expense-leisure',
    limitCents: null,
  })
  await toast('Limite removido.').waitFor()
  await highlighted('expense-leisure')
  await focusReaches('define-limit-expense-leisure')
  // 1.140,00 − (712,40 + 340,00) = 87,60.
  const remaining = () =>
    expectTotal('Restam para gastar', 'R$ 87,60', `${until}, em 2 categorias`, ['Planejou R$ 1.140,00', days])
  await remaining()
  assert.deepEqual(byName(await lines('Ainda sem limite')).slice(0, 2), [
    ['Saúde', 'Gastou R$ 50,00'],
    ['Lazer', 'Gastou R$ 46,00'],
  ])

  // 8) Falha ao ler o mês seguinte: fica o mês atual, rotulado e sem ação; tentar de novo só relê.
  await page.route('**/v1/budgets?*', route => route.abort('connectionreset'), { times: 1 })
  await button('Próximo mês').click()
  await page
    .getByRole('alert')
    .filter({ hasText: `Não deu para carregar ${nextName}` })
    .waitFor()
  await page.getByText(`Esta é a última versão de ${currentName} que chegou.`).waitFor()
  await remaining()
  assert.equal(await editing.count(), 0, 'Dado anterior não aceita edição.')
  assert.equal(await page.getByRole('button', { name: /^Ver lançamentos/ }).count(), 0, 'Dado anterior não tem atalho.')
  await layout('planejamento-dados-anteriores')
  await button('Tentar de novo').press('Enter')
  await expectTotal(`Planejado para ${nextName}`, 'R$ 1.140,00', 'Em 2 categorias, ainda sem gastos', [
    'ainda não começou',
  ])
  await focusReaches('budget-summary')
  await button('Mês atual').click()
  await remaining()
  console.log('OK orçamento: limite removido também adiante; falha de leitura mantém o mês atual rotulado e sem ação.')

  // 9) "Ver lançamentos" abre só o que compõe o gasto da linha.
  await button('Ver lançamentos de Transporte').press('Enter')
  await focusReaches('ledger-title')
  assert.equal(new URL(page.url()).search, '?area=lancamentos')
  assert.equal(await chosenCategory(page), 'expense-transport')
  const entries = page.locator(selectors.ledgerRows)
  assert.equal(await entries.count(), 1)
  assert.match(clean(await entries.innerText()), /Passagem do orçamento.*-R\$ 340,00/s)

  assert.deepEqual(exceptions, [], 'Não deve haver pageerrors durante a jornada do orçamento.')
  page.off('pageerror', onError)
  page.off('request', onRequest)
  console.log('OK E4 BUDGET: PASS')
}
