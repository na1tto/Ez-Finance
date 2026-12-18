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
    ['ink body-ink muted action-hover link', 'paper canvas wash hover', 4.5],
    // Includes the destructive button label, at rest and on hover.
    ['paper', 'action action-hover error-text error-hover', 4.5],
    // The retry button inherits the alert ink, including hover and press.
    ['error-text', 'paper error-paper wash hover', 4.5],
    ['balance-ink balance-accent', 'balance action-hover', 4.5],
    ['balance-ink balance-negative-label', 'balance-negative-start balance-negative-end', 4.5],
    ['balance-ink balance-zero-label', 'balance-zero-start balance-zero-end', 4.5],
    ['logo', 'balance', 4.5],
    ['auth-mint-ink', 'auth-mint', 4.5],
    ['action-hover', 'paper auth-mint', 4.5],
    ['link', 'info-paper', 4.5],
    ['action-hover body-ink ink', 'success-paper', 4.5],
    ['rail-ink rail-muted rail-accent', 'rail rail-hover', 4.5],
    ['control-line focus', 'paper canvas wash hover error-paper', 3],
    ['flow-income flow-expense-stroke', 'canvas paper', 3],
    ['flow-expense-stroke', 'flow-expense', 3],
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
