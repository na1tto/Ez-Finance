import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

// Use Chromium to resolve aliases and color-mix exactly as in the interface.
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.setContent('<main class="stage"></main>')
  await page.addStyleTag({ content: await readFile(new URL('../../src/styles/theme.css', import.meta.url), 'utf8') })
  const groups = [
    [
      'text-strong text-body text-muted text-accent text-link',
      'surface-raised surface-page surface-sunken surface-tint surface-hover surface-selected',
      4.5,
    ],
    // Includes the destructive button label, at rest and on hover.
    ['text-on-fill', 'surface-accent surface-accent-hover surface-danger-strong surface-danger-strong-hover', 4.5],
    // The retry button inherits the alert ink, including hover and press.
    [
      'text-danger',
      'surface-raised surface-control surface-control-hover surface-danger surface-tint surface-hover',
      4.5,
    ],
    ['text-hero text-hero-muted text-hero-danger', 'surface-hero', 4.5],
    ['text-hero text-hero-muted text-strong', 'surface-hero-raised surface-hero-control surface-raised', 4.5],
    ['focus', 'surface-hero-raised surface-hero-control', 3],
    // Receita na lista: em pílula verde, também com a linha apontada, pressionada ou destacada.
    ['text-accent', 'surface-income', 4.5],
    ['text-danger', 'surface-danger-tint', 3],
    ['text-muted', 'surface-disabled', 4.5],
    ['text-logo', 'surface-brand', 4.5],
    ['text-brand', 'surface-raised surface-selected surface-tint surface-auth', 4.5],
    ['text-muted text-link', 'surface-auth', 4.5],
    ['text-strong text-accent', 'surface-control surface-control-hover', 4.5],
    ['text-link text-accent text-body text-strong', 'surface-info', 4.5],
    ['text-on-fill', 'surface-success', 4.5],
    [
      'border-control focus',
      'surface-raised surface-page surface-tint surface-hover surface-danger surface-hero surface-auth',
      3,
    ],
    ['icon-accent', 'surface-tint surface-raised', 3],
    ['flow-income flow-expense', 'surface-sunken surface-raised', 3],
    ['flow-expense-stroke', 'surface-sunken surface-raised', 3],
    // O traço do limite não contrasta com budget-over: ele se destaca por ser mais alto que a barra.
    ['budget-used-stroke budget-over budget-limit', 'surface-raised surface-hover budget-used', 3],
    ['budget-limit', 'budget-track', 3],
    // Barra e ícone de categoria no bloco lilás da Carteira: cada cor sobre branco.
    [
      'category-food category-transport category-leisure category-health category-education category-other',
      'surface-raised',
      3,
    ],
    // Ícone de categoria: cada cor sobre o próprio fundo claro.
    ['category-food', 'category-food-tint', 3],
    ['category-transport', 'category-transport-tint', 3],
    ['category-leisure', 'category-leisure-tint', 3],
    ['category-health', 'category-health-tint', 3],
    ['category-education', 'category-education-tint', 3],
    ['category-other', 'category-other-tint', 3],
    ['category-salary', 'category-salary-tint', 3],
    ['category-extra', 'category-extra-tint', 3],
    ['category-yield', 'category-yield-tint', 3],
    ['category-income', 'category-income-tint', 3],
    // Nome da categoria na pílula da importação.
    [
      'text-strong',
      'category-food-tint category-transport-tint category-leisure-tint category-health-tint category-education-tint',
      4.5,
    ],
    [
      'text-strong',
      'category-other-tint category-salary-tint category-extra-tint category-yield-tint category-income-tint',
      4.5,
    ],
  ]
  const rows = await page.evaluate(groups => {
    const sample = document.querySelector('.stage').appendChild(document.createElement('span'))
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    function luminance(token) {
      if (!getComputedStyle(sample).getPropertyValue(`--${token}`).trim()) throw Error(`Token ausente: ${token}`)
      sample.style.color = `var(--${token})`
      ctx.fillStyle = getComputedStyle(sample).color
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, v => {
        const s = v / 255
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    return groups.flatMap(([inks, surfaces, minimum]) =>
      inks.split(' ').flatMap(ink =>
        surfaces.split(' ').map(surface => {
          const [low, high] = [luminance(ink), luminance(surface)].sort((a, b) => a - b)
          return { ink, surface, minimum, ratio: (high + 0.05) / (low + 0.05) }
        }),
      ),
    )
  }, groups)
  for (const { ink, surface, minimum, ratio } of rows) {
    console.log(`${ink}/${surface}: ${ratio.toFixed(2)}:1`)
    assert.ok(ratio >= minimum, `Contraste abaixo de ${minimum}:1 (${ink}/${surface})`)
  }
} finally {
  await browser.close()
}
