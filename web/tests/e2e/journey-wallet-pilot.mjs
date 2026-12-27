import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  categoryFilter,
  comparisonSettled,
  deleteQuestion,
  filterCategory,
  formGeometry,
  selectors,
} from './selectors.mjs'

export async function browseWalletPilotJourney(page, screenshots, item, origin) {
  const role = (type, name) => page.getByRole(type, { name, exact: true })
  const button = name => role('button', name)
  const focus = locator => locator.evaluate(node => node === document.activeElement)
  const nav = async (name, title) => {
    const control =
      name === 'Configurações'
        ? button(name)
        : role('navigation', 'Navegação financeira').getByRole('button', { name, exact: true })
    await control.press('Enter')
    assert(await focus(role('heading', title)), `Foco no título: ${title}`)
  }
  const snap = async (name, top = true) => {
    await page.evaluate(() => document.fonts.ready.then(() => null))
    if (top) await page.evaluate(() => window.scrollTo(0, 0))
    assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), `${name}: overflow`)
    if (!screenshots) return
    const cdp = await page.context().newCDPSession(page)
    try {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      await writeFile(join(screenshots, `${name}.png`), Buffer.from(data, 'base64'))
    } finally {
      await cdp.detach()
    }
  }
  const worker = page.context().serviceWorkers()[0] ?? (await page.context().waitForEvent('serviceworker'))
  const zoom = value =>
    worker.evaluate(
      async ({ value, origin }) => {
        const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(`${origin}/`))
        await chrome.tabs.setZoom(tab.id, value)
        return chrome.tabs.getZoom(tab.id)
      },
      { value, origin },
    )
  const category = categoryFilter(page)
  // Sai do mês e volta: é a volta que lê de novo, e só ela passa pelo que a jornada troca na resposta.
  const reread = async intercept => {
    await button('Próximo mês').click()
    await page.getByRole('heading', { name: /^Nada em .+ ainda$/ }).waitFor()
    await comparisonSettled(page)
    if (intercept) await page.route('**/v1/monthly?*', intercept, { times: 1 })
    await button('Mês anterior').click()
  }
  const largestCents = 6025
  const walletBars = async context => {
    const bar = id => page.locator(`.wallet-hero [data-category="${id}"] .category-bar`)
    const measure = async id => {
      const { css, px, track } = await bar(id).evaluate(async node => {
        await Promise.all(node.getAnimations().map(animation => animation.finished))
        const width = element => element.getBoundingClientRect().width
        return { css: node.style.width, px: width(node), track: width(node.parentElement) }
      })
      return { share: Number.parseFloat(css), px, track }
    }
    const largest = await measure('expense-transport')
    const cent = await measure('expense-food')
    assert.equal(largest.share, 100, `${context}: a maior categoria deve ocupar 100%`)
    assert(Math.abs(largest.px - largest.track) < 1, `${context}: a maior barra não enche o trilho`)
    assert(Math.abs(cent.share - 100 / largestCents) < 0.0001, `${context}: 1 centavo fora de escala (${cent.share}%)`)
    assert(cent.px >= 3 && cent.px <= 5, `${context}: a menor barra deve continuar visível (${cent.px}px)`)
  }
  const balance = value => page.locator(selectors.totalsValues).first().filter({ hasText: value }).waitFor()
  const chart = role('list', 'Movimentação por faixa de dias')
  const results = []
  const keyboard = []
  const longDescription = 'W'.repeat(140)
  const extraRows = 30
  const intermediateCents = 6025
  const intermediateDescription = 'Despesa visual intermediária'
  const scale = async (view, suffix, factor) => {
    const group = label => chart.getByRole('listitem').filter({ hasText: label }).locator('div[aria-hidden]')
    const reference = group(/^Dias 8–14: receitas R\$\s120,50;/)
      .locator(':scope > span')
      .nth(0)
    const cent = group(/^Dias 1–7: receitas R\$\s0,00; despesas R\$\s0,01\./)
      .locator(':scope > span')
      .nth(1)
    const intermediate = group(/^Dias 15–21: receitas R\$\s0,00; despesas R\$\s60,25\./)
      .locator(':scope > span')
      .nth(1)
    const empty = group(/^Dias 22–28: receitas R\$\s0,00; despesas R\$\s0,00\./).locator(':scope > span')
    const measure = bar => bar.evaluate(node => ({ css: node.style.height, px: node.getBoundingClientRect().height }))
    const value = ({ css }) => (css.endsWith('%') ? Number.parseFloat(css) : NaN)
    const context = `${view} ${suffix}`
    const income = await measure(reference)
    const expense = await measure(cent)
    const zero = await Promise.all((await empty.all()).map(measure))
    assert.equal(value(income), 100, `${context}: referência deve ocupar 100%`)
    assert(income.px > 90, `${context}: barra de referência ausente`)
    assert.deepEqual(
      zero,
      [
        { css: '0%', px: 0 },
        { css: '0%', px: 0 },
      ],
      `${context}: zero real`,
    )
    const assertCentRatio = bar =>
      assert(
        Math.abs(value(bar) - 100 / 12050) < 0.000001,
        `${context}: proporção CSS de 1 centavo inválida (${bar.css})`,
      )
    assertCentRatio(expense)
    // Chromium can round a nonzero percentage below one layout unit down to 0 px.
    const expectedPx = income.px / 12050
    const layoutUnit = 1 / (64 * factor)
    assert(
      Math.abs(expense.px - expectedPx) <= layoutUnit,
      `${context}: altura de 1 centavo fora de escala (${expense.px}px)`,
    )
    if (expectedPx >= layoutUnit) assert(expense.px > 0, `${context}: altura de 1 centavo deveria ser mensurável`)
    assert.equal(await intermediate.count(), 1, `${context}: despesa de R$ 60,25 ausente da faixa 15–21`)
    const midExpense = await measure(intermediate)
    assert.equal(value(midExpense), 50, `${context}: despesa intermediária deve ocupar 50%`)
    const assertIntermediateHeight = bar =>
      assert(
        bar.px >= 1 && Math.abs(bar.px - income.px / 2) <= layoutUnit,
        `${context}: altura de despesa intermediária fora de escala (${bar.px}px)`,
      )
    assertIntermediateHeight(midExpense)
    results.push({
      view,
      viewport: suffix,
      income: income.px,
      expense: expense.px,
      intermediateExpense: midExpense.px,
      empty: zero.map(bar => bar.px),
      cssPercent: {
        income: value(income),
        expense: value(expense),
        intermediateExpense: value(midExpense),
        empty: zero.map(value),
      },
    })

    if (suffix === '320') {
      for (const [locator, original, validate, expected] of [
        [cent, expense, assertCentRatio, /proporção CSS de 1 centavo inválida \(0%\)/],
        [intermediate, midExpense, assertIntermediateHeight, /altura de despesa intermediária fora de escala \(0px\)/],
      ]) {
        await locator.evaluate(node => {
          node.style.height = '0%'
        })
        try {
          const mutated = await measure(locator)
          assert.throws(() => validate(mutated), expected)
        } finally {
          await locator.evaluate((node, css) => {
            node.style.height = css
          }, original.css)
        }
      }
      console.log(`OK mutação: ${context} rejeitou 0% no CSS de R$ 0,01 e na geometria de R$ 60,25.`)
    }
  }

  if (screenshots) await mkdir(screenshots, { recursive: true })
  await filterCategory(page, 'expense-food')
  assert.equal(await page.locator(selectors.ledgerRows).count(), 1, 'O filtro deve deixar só a despesa na lista')
  await balance('R$ 84,60')
  await filterCategory(page, '')
  // Change one monthly GET: split the income into a long list without changing its
  // weekly total, and use a different week for each expense. No synthetic rows go to the API.
  await reread(async route => {
    assert.equal(route.request().method(), 'GET')
    const response = await route.fetch()
    const data = await response.json()
    assert.equal(data.totals.incomeCents, 12050)
    const income = data.items.find(entry => entry.kind === 'income' && entry.amountCents === 12050)
    const expense = data.items.find(entry => entry.id === item.id && entry.kind === 'expense')
    assert(income && expense && data.items.length === 2)
    const expenseCents = 1 + intermediateCents
    await route.fulfill({
      response,
      json: {
        ...data,
        totals: { incomeCents: income.amountCents, expenseCents, balanceCents: income.amountCents - expenseCents },
        items: [
          ...data.items.map(entry =>
            entry.id === item.id
              ? { ...entry, amountCents: 1 }
              : entry.id === income.id
                ? { ...entry, amountCents: 12050 - extraRows, description: longDescription }
                : entry,
          ),
          {
            ...expense,
            id: randomUUID(),
            amountCents: intermediateCents,
            occurredOn: `${data.month}-15`,
            categoryId: 'expense-transport',
            description: intermediateDescription,
          },
          ...Array.from({ length: extraRows }, (_, index) => ({
            ...income,
            id: randomUUID(),
            amountCents: 1,
            description: `Receita visual ${index + 1}`,
          })),
        ],
      },
    })
  })
  await balance('R$ 60,24')
  try {
    for (const [width, height, factor] of [
      [320, 720, 1],
      [1280, 900, 1],
      [1280, 900, 2],
    ]) {
      const suffix = factor === 2 ? 'zoom-200' : String(width)
      await page.setViewportSize({ width, height })
      assert.equal(await zoom(factor), factor)
      await page.waitForFunction(expected => innerWidth === expected, width / factor)
      await walletBars(`Carteira ${suffix}`)
      assert.match(await button(item.description).textContent(), /-R\$\s0,01/)
      assert.match(await button(intermediateDescription).textContent(), /-R\$\s60,25/)
      for (const control of [...(await role('group', 'Mês da consulta').getByRole('button').all()), category]) {
        assert((await control.boundingBox())?.height >= 44, 'Alvo de filtro menor que 44 px CSS')
      }
      await snap(`carteira-${suffix}`)
      if (width === 1280 && factor === 1) {
        const first = await page.locator(selectors.ledgerRows).first().boundingBox()
        assert(first && first.y + first.height <= height, 'Primeira linha abaixo da dobra')
      }
      const register = button('Registrar')
      const editor = role('dialog', 'Novo lançamento')
      await register.press('Enter')
      await page.waitForFunction(() => document.activeElement.name === 'amount')
      const geometry = await editor.evaluate(async node => {
        await Promise.all(node.getAnimations().map(animation => animation.finished))
        const { x, y, width, height, right, bottom } = node.getBoundingClientRect()
        const { clientWidth } = document.documentElement
        const wide = matchMedia('(min-width: 40rem)').matches
        return { x, y, width, height, right, bottom, viewport: innerHeight, clientWidth, wide }
      })
      const near = (value, expected) => Math.abs(value - expected) < 1
      assert(geometry.x >= 0 && geometry.y >= 0 && geometry.bottom <= geometry.viewport)
      assert.equal(geometry.bottom, geometry.viewport)
      // A partir de 640 px, encostado à direita na altura toda; no celular, na base, com até 95% da altura.
      if (geometry.wide)
        assert(
          geometry.y === 0 && near(geometry.right, geometry.clientWidth) && near(geometry.width, 460),
          `Painel fora do lugar: ${JSON.stringify(geometry)}`,
        )
      else assert(near(geometry.width, geometry.clientWidth) && geometry.height <= geometry.viewport * 0.95 + 1)
      await snap(`registro-${suffix}`, false)
      await page.keyboard.press('Escape')
      await editor.waitFor({ state: 'hidden' })
      assert(await focus(register))
      const rows = await page.locator(selectors.ledgerRows).count()
      assert.equal(rows, extraRows + 3, 'O atalho deve ser testado com toda a lista longa')
      const { lines, contained } = await page.getByText(longDescription, { exact: true }).evaluate(node => {
        const range = document.createRange()
        range.selectNodeContents(node)
        const rects = [...range.getClientRects()]
        const row = node.closest('button').getBoundingClientRect()
        return { lines: rects.length, contained: rects.every(rect => rect.left >= row.left && rect.right <= row.right) }
      })
      assert(
        contained && lines > 0 && (width !== 320 || lines > 1),
        `Descrição longa recortada ou sem quebra em ${suffix}`,
      )
      await button('Mês anterior').focus()
      // A jornada está num mês passado, então "Mês atual" aparece na pílula entre as setas.
      await page.keyboard.press('Tab')
      assert(await focus(button('Mês atual')), `Carteira ${suffix}: Tab de Mês anterior deve chegar a Mês atual`)
      await page.keyboard.press('Tab')
      assert(await focus(button('Próximo mês')), `Carteira ${suffix}: Tab seguinte deve chegar a Próximo mês`)
      for (const id of ['expense-transport', 'expense-food']) {
        await page.keyboard.press('Tab')
        assert(await focus(page.locator(`.wallet-hero [data-category="${id}"]`)), `Carteira ${suffix}: Tab em ${id}`)
      }
      await page.keyboard.press('Tab')
      assert(await focus(category), `Carteira ${suffix}: Tab seguinte deve chegar ao filtro, antes da lista`)
      const outline = await category.evaluate(node => {
        const { outlineStyle, outlineWidth, outlineColor, outlineOffset } = getComputedStyle(node)
        const { top, bottom, left, right } = node.getBoundingClientRect()
        const inset = parseFloat(outlineWidth) + parseFloat(outlineOffset)
        return {
          style: outlineStyle,
          width: parseFloat(outlineWidth),
          color: outlineColor,
          visible:
            node.matches(':focus-visible') &&
            top >= inset &&
            left >= inset &&
            bottom + inset <= innerHeight &&
            right + inset <= innerWidth,
        }
      })
      assert(
        outline.visible && outline.style === 'solid' && outline.width >= 2 && outline.color !== 'rgba(0, 0, 0, 0)',
        `Carteira ${suffix}: contorno de foco ausente ou recortado`,
      )
      keyboard.push({ viewport: suffix, rows, lines, tabsFromMonth: 4, outline })
      await snap(`carteira-foco-categoria-${suffix}`, false)
      await nav('Planejamento', 'Planejamento')
      await page.getByRole('heading', { name: /^Nenhum limite em / }).waitFor()
      const spending = role('region', 'Ainda sem limite')
      await spending.waitFor()
      // Leitura própria da área: o gasto real, e não o que a jornada trocou no recorte da Carteira.
      assert.match(await spending.getByRole('listitem').first().textContent(), /^Alimentação Gastou R\$\s35,90/)
      assert.equal(await page.locator('[data-ring]').count(), 0, 'Mês sem limite não deve ter anel.')
      await snap(`planejamento-${suffix}`)
      await nav('Análises', 'Análises financeiras')
      await page.getByText('Estatísticas', { exact: true }).waitFor()
      await page.getByText('Maior total semanal: R$ 120,50', { exact: true }).waitFor()
      assert.equal(await page.locator(selectors.ledger).count(), 0)
      await scale('Análises', suffix, factor)
      await snap(`analises-${suffix}`)
      const details = page.locator('summary').filter({ hasText: 'Ver valores do gráfico' })
      await details.evaluate(node => {
        window.chartTableMotion = []
        node.parentElement.addEventListener('animationstart', event => {
          if (event.target instanceof HTMLTableElement)
            window.chartTableMotion.push(getComputedStyle(event.target).animationDuration)
        })
      })
      await details.press('Enter')
      const table = role('table', 'Valores por faixa de dias')
      assert(await table.isVisible())
      assert.match(await table.getByRole('row').filter({ hasText: '15–21' }).textContent(), /-R\$\s60,25/)
      assert(await focus(details))
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.deepEqual(
        await page.evaluate(() => window.chartTableMotion),
        ['0.18s'],
        'A tabela do gráfico deve animar uma vez ao abrir.',
      )
      const chevron = details.locator('svg')
      assert.equal(
        await chevron.evaluate(async node => {
          await Promise.all(node.getAnimations().map(animation => animation.finished))
          return getComputedStyle(node).transform
        }),
        'matrix(-1, 0, 0, -1, 0, 0)',
      )
      await snap(`analises-valores-grafico-${suffix}`, false)
      await details.press('Space')
      assert.equal(await table.isVisible(), false)
      if (suffix === '320') {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        try {
          await details.press('Space')
          assert(await table.isVisible())
          assert(await focus(details))
          assert.equal(await table.evaluate(node => getComputedStyle(node).animationName), 'none')
          assert.equal(await chevron.evaluate(node => getComputedStyle(node).transitionDuration), '0s')
          await details.press('Enter')
          assert.equal(await table.isVisible(), false)
        } finally {
          await page.emulateMedia({ reducedMotion: null })
        }
      }
      await nav('Lançamentos', 'Lançamentos')
      await button('Importar extrato').waitFor()
      const listed = await page.locator(selectors.ledgerRows).count()
      await role('heading', listed === 1 ? '1 lançamento' : `${listed} lançamentos`).waitFor()
      assert.equal(await page.locator(selectors.ledgerTotals).count(), 2)
      assert.equal(await page.locator(selectors.balance).count(), 0)
      await snap(`lancamentos-${suffix}`)
      const row = button(item.description)
      await row.press('Enter')
      await page.waitForFunction(() => document.activeElement.name === 'amount')
      // O painel desliza da borda: o print espera ele chegar.
      await role('dialog', 'Editar lançamento').evaluate(async node => {
        await Promise.all(node.getAnimations().map(animation => animation.finished))
      })
      await snap(`edicao-${suffix}`, false)
      assert.equal(await page.getByLabel('Descrição', { exact: true }).inputValue(), item.description)
      const still = await formGeometry(page)
      const remove = button('Excluir lançamento')
      await remove.press('Enter')
      const question = deleteQuestion(page)
      await question.waitFor()
      assert(await focus(question.getByRole('button', { name: 'Manter', exact: true })))
      assert.deepEqual(await formGeometry(page), still, `Excluir em ${suffix} não pode mover nenhum campo.`)
      assert.deepEqual(
        await question.evaluate(node => {
          const { animationName, animationDuration, animationTimingFunction } = getComputedStyle(node)
          return [animationName, animationDuration, animationTimingFunction]
        }),
        ['footer-turn', '0.24s', 'cubic-bezier(0.2, 0.8, 0.2, 1)'],
      )
      await snap(`exclusao-${suffix}`, false)
      await page.keyboard.press('Escape')
      assert(await focus(remove))
      await button('Fechar').press('Enter')
      assert(await focus(row))
      await nav('Configurações', 'Configurações')
      await role('heading', 'Categorias').waitFor()
      await role('heading', 'Conta').waitFor()
      assert.equal(await role('link', 'Diagnóstico local').getAttribute('href'), '/diagnostico')
      await snap(`configuracoes-${suffix}`)
      await nav('Carteira', 'Carteira')
    }
  } finally {
    assert.equal(await zoom(1), 1)
    await page.setViewportSize({ width: 1280, height: 900 })
  }
  await reread()
  await balance('R$ 84,60')
  assert.equal(await button(intermediateDescription).count(), 0, 'A despesa visual não deve aparecer na releitura real')
  await largeAmounts()
  if (screenshots) await writeFile(join(screenshots, 'escala.json'), JSON.stringify(results, null, 2) + '\n')
  console.log(
    'OK piloto: barras da Carteira, escala de Análises, teclado, filtro, 320/1280 e zoom 200%.',
    JSON.stringify(results),
  )
  console.log('OK piloto: foco da categoria e descrição longa.', JSON.stringify(keyboard))

  async function largeAmounts() {
    // Keep entries and totals coherent; this changes only one browser GET.
    const largeValue = 99_999_999
    const entryCount = 12
    await reread(async route => {
      assert.equal(route.request().method(), 'GET')
      const response = await route.fetch()
      const data = await response.json()
      const expense = data.items.find(entry => entry.id === item.id)
      assert(expense && data.items.length === 2)
      const expenseCents = largeValue * entryCount
      await route.fulfill({
        response,
        json: {
          ...data,
          totals: { incomeCents: 0, expenseCents, balanceCents: -expenseCents },
          items: Array.from({ length: entryCount }, (_, index) => ({
            ...expense,
            amountCents: largeValue,
            id: index === 0 ? expense.id : randomUUID(),
            description: index === 0 ? longDescription : `Despesa visual ${index}`,
          })),
        },
      })
    })
    await balance('-R$ 11.999.999,88')
    try {
      for (const [width, height, factor] of [
        [320, 720, 1],
        [1280, 900, 1],
        [1280, 900, 2],
      ]) {
        const suffix = factor === 2 ? 'zoom-200' : String(width)
        await page.setViewportSize({ width, height })
        assert.equal(await zoom(factor), factor)
        await page.waitForFunction(expected => innerWidth === expected, width / factor)
        await snap(`carteira-valor-longo-${suffix}`)
        const row = button(longDescription)
        await row.scrollIntoViewIfNeeded()
        const amount = row.locator('[id^="entry-amount-"]')
        assert.match(await amount.textContent(), /-R\$\s999\.999,99/)
        assert(
          await amount.evaluate(node => {
            const range = document.createRange()
            range.selectNodeContents(node)
            const rect = range.getBoundingClientRect()
            const row = node.closest('button').getBoundingClientRect()
            return range.getClientRects().length === 1 && rect.left >= row.left && rect.right <= row.right
          }),
          `Valor individual não cabe inteiro na linha em ${suffix}`,
        )
        assert(
          await page
            .locator('.totals dd')
            .first()
            .evaluate(el => {
              const range = document.createRange()
              range.selectNodeContents(el.querySelector('span[aria-hidden]'))
              const { height } = range.getBoundingClientRect()
              return el.scrollWidth <= el.clientWidth && height < 1.6 * parseFloat(getComputedStyle(el).fontSize)
            }),
          `Saldo agregado não cabe em uma linha em ${suffix}`,
        )
        await snap(`carteira-linha-valor-longo-${suffix}`, false)
      }
    } finally {
      assert.equal(await zoom(1), 1)
      await page.setViewportSize({ width: 1280, height: 900 })
    }
    await reread()
    await balance('R$ 84,60')
    assert.equal(await button(longDescription).count(), 0, 'Descrição visual não deve aparecer na releitura real')
    console.log('OK piloto: saldo de -R$ 11.999.999,88 e valor individual inteiro a 320/1280 e zoom 200%.')
  }
}
