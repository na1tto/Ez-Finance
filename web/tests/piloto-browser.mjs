import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function browseWalletPilot(page, screenshots, item, origin) {
  const role = (type, name) => page.getByRole(type, { name, exact: true })
  const button = name => role('button', name)
  const focus = locator => locator.evaluate(node => node === document.activeElement)
  const nav = async (name, title) => {
    const menu = button('Abrir navegação')
    if (await menu.isVisible()) await menu.press('Enter')
    await role('navigation', 'Navegação financeira').getByRole('button', { name, exact: true }).press('Enter')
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
    } finally { await cdp.detach() }
  }
  const worker = page.context().serviceWorkers()[0] ?? await page.context().waitForEvent('serviceworker')
  const zoom = value => worker.evaluate(async ({ value, origin }) => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url?.startsWith(`${origin}/`))
    await chrome.tabs.setZoom(tab.id, value)
    return chrome.tabs.getZoom(tab.id)
  }, { value, origin })
  const category = page.getByLabel('Categoria do resumo', { exact: true })
  const balance = value => page.locator('.totals dd').first().filter({ hasText: value }).waitFor()
  const chart = role('list', 'Movimentação por faixa de dias')
  const results = []
  const scale = async (view, suffix) => {
    await chart.getByText(/despesas R\$\s0,01/).waitFor()
    await chart.getByText(/receitas R\$\s120,50/).waitFor()
    const heights = await chart.locator('li > div').evaluateAll(groups => {
      const bars = groups.map(group => Array.from(group.children, bar => bar.getBoundingClientRect().height))
      const [income, expense] = [0, 1].map(index => Math.max(...bars.map(pair => pair[index])))
      return { income, expense, empty: bars.at(-1) }
    })
    assert(heights.income > 90, `${view}: barra de referência ausente`)
    assert(Math.abs(heights.expense - heights.income / 12050) < 0.02, `${view}: 1 centavo fora de escala (${heights.expense}px)`)
    assert.deepEqual(heights.empty, [0, 0])
    results.push({ view, viewport: suffix, ...heights })
  }

  if (screenshots) await mkdir(screenshots, { recursive: true })
  await category.selectOption('expense-food')
  await balance('-R$ 35,90')
  // Change one monthly GET to exercise the scale; the persisted expense stays intact.
  await page.route('**/v1/monthly?*', async route => {
    const response = await route.fetch()
    const data = await response.json()
    assert.equal(data.totals.incomeCents, 12050)
    assert(data.items.some(entry => entry.id === item.id))
    await route.fulfill({ response, json: {
      ...data, totals: { incomeCents: 12050, expenseCents: 1, balanceCents: 12049 },
      items: data.items.map(entry => entry.id === item.id ? { ...entry, amountCents: 1 } : entry),
    } })
  }, { times: 1 })
  await category.selectOption('')
  await balance('R$ 120,49')
  try {
    for (const [width, height, factor] of [[320, 720, 1], [1280, 900, 1], [1280, 900, 2]]) {
      const suffix = factor === 2 ? 'zoom-200' : String(width)
      await page.setViewportSize({ width, height })
      assert.equal(await zoom(factor), factor)
      await page.waitForFunction(expected => innerWidth === expected, width / factor)
      await scale('Carteira', suffix)
      assert.match(await button(item.description).textContent(), /-R\$\s0,01/)
      for (const control of [...await role('group', 'Mês da consulta').getByRole('button').all(), category]) {
        assert((await control.boundingBox())?.height >= 44, 'Alvo de filtro menor que 44 px CSS')
      }
      await snap(`carteira-${suffix}`)
      if (width === 1280 && factor === 1) {
        const first = await page.locator('.ledger li').first().boundingBox()
        assert(first && first.y + first.height <= height, 'Primeira linha abaixo da dobra')
      }
      await button('Ver cartões').press('Enter')
      assert(await focus(role('heading', 'Cartões')))
      await nav('Análises', 'Análises financeiras')
      await scale('Análises', suffix)
      await snap(`analises-${suffix}`)
      await nav('Lançamentos', 'Lançamentos')
      const row = button(item.description)
      await row.press('Enter')
      await page.waitForFunction(() => document.activeElement.name === 'description')
      const remove = button('Excluir lançamento')
      await remove.press('Enter')
      const dialog = role('dialog', 'Excluir lançamento?')
      await dialog.waitFor()
      assert(await focus(dialog.getByRole('button', { name: 'Cancelar', exact: true })))
      await snap(`exclusao-${suffix}`, false)
      await page.keyboard.press('Escape')
      assert(await focus(remove))
      await button('Cancelar').press('Enter')
      assert(await focus(row))
      await nav('Carteira', 'Resumo mensal')
    }
  } finally {
    assert.equal(await zoom(1), 1)
    await page.setViewportSize({ width: 1280, height: 900 })
  }
  await category.selectOption('expense-food')
  await balance('-R$ 35,90')
  await category.selectOption('')
  await balance('R$ 84,60')
  if (screenshots) await writeFile(join(screenshots, 'escala.json'), JSON.stringify(results, null, 2) + '\n')
  console.log('OK piloto: escala Carteira/Análises, teclado, filtro, 320/1280 e zoom 200%.', JSON.stringify(results))
}
