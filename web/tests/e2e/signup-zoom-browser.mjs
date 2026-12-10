import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../../', import.meta.url))
process.env.VITE_SUPABASE_URL = process.env.EZ_WEB_TEST_AUTH_ORIGIN ?? 'http://127.0.0.1:55321'
process.env.VITE_SUPABASE_PUBLIC_KEY = process.env.EZ_WEB_TEST_PUBLIC_KEY ?? 'sb_publishable_zoom_fixture'
const scratch = await mkdtemp(join(tmpdir(), 'ez-signup-zoom-'))
const extension = join(scratch, 'extension')
const profile = join(scratch, 'profile')
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0 } })
let context
try {
  await mkdir(extension)
  await writeFile(
    join(extension, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: 'Ez Finance real zoom verification',
      version: '1.0.0',
      permissions: ['tabs'],
      background: { service_worker: 'worker.js' },
    }),
  )
  await writeFile(join(extension, 'worker.js'), 'chrome.runtime.onInstalled.addListener(() => {});')
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    viewport: { width: 1280, height: 900 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  })
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10000 }))
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const page = context.pages()[0] ?? (await context.newPage())
  await page.goto(`${origin}/?acesso=cadastro`)
  await page.getByRole('heading', { name: 'Crie sua conta' }).waitFor()
  const email = page.getByLabel('Email', { exact: true })
  const password = page.getByLabel('Senha', { exact: true })
  for (const [width, zoom] of [
    [320, 1],
    [1280, 1],
    [320, 2],
    [1280, 2],
  ]) {
    await page.setViewportSize({ width, height: 900 })
    const tab = await worker.evaluate(
      async url => (await chrome.tabs.query({})).find(item => item.url?.startsWith(url)),
      origin,
    )
    assert(tab?.id !== undefined)
    const actualZoom = await worker.evaluate(
      async ({ tabId, value }) => {
        await chrome.tabs.setZoom(tabId, value)
        return chrome.tabs.getZoom(tabId)
      },
      { tabId: tab.id, value: zoom },
    )
    assert.equal(actualZoom, zoom, `Real browser zoom should be ${zoom * 100}%.`)
    await page.waitForFunction(expectedWidth => innerWidth === expectedWidth, Math.round(width / zoom))
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      `No horizontal overflow at ${width}px / ${zoom * 100}%.`,
    )
    assert.equal(
      await page.locator('.auth-card').evaluate(node => node.getBoundingClientRect().width <= innerWidth),
      true,
    )
    await email.focus()
    await page.keyboard.press('Tab')
    assert.equal(
      await password.evaluate(node => node === document.activeElement),
      true,
      `Keyboard focus order at ${width}px / ${zoom * 100}%.`,
    )
    assert.equal(await password.evaluate(node => node.matches(':focus-visible')), true)
    console.log(
      `OK auth zoom ${zoom * 100}% at viewport ${width}: zoom=${actualZoom}, innerWidth=${await page.evaluate(() => innerWidth)}, overflow=false, focus=visible.`,
    )
  }
} finally {
  await context?.close()
  await server.close()
  await rm(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
}
