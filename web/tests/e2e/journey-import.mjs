import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'

const exact = { exact: true }
const clean = value => value.trim().replace(/\s/g, ' ')
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const civilClock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })
const centsOf = text => Number(text.replace(/[^\d]/g, '')) * (text.includes('-') ? -1 : 1)
const compact = day => day.replaceAll('-', '')

function civilDay(offsetDays) {
  const [year, month, day] = civilClock.format(new Date()).split('-').map(Number)
  return civilClock.format(new Date(Date.UTC(year, month - 1, day + offsetDays, 12)))
}

// OFX 1.x (SGML) como os bancos brasileiros exportam: tags de valor sem fechamento e CRLF.
function statement(lines) {
  const body = lines
    .map(
      ({ fitId, day, amount, memo }) =>
        `<STMTTRN>\r\n<TRNTYPE>OTHER\r\n<DTPOSTED>${compact(day)}120000[-3:BRT]\r\n<TRNAMT>${amount}\r\n<FITID>${fitId}\r\n<MEMO>${memo}\r\n</STMTTRN>`,
    )
    .join('\r\n')
  return Buffer.from(
    [
      'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nSECURITY:NONE\r\nENCODING:USASCII\r\nCHARSET:1252\r\nCOMPRESSION:NONE\r\nOLDFILEUID:NONE\r\nNEWFILEUID:NONE\r\n',
      '<OFX>\r\n<BANKMSGSRSV1>\r\n<STMTTRNRS>\r\n<STMTRS>\r\n<CURDEF>BRL\r\n<BANKACCTFROM>\r\n<BANKID>0033\r\n<ACCTID>123456789\r\n<ACCTTYPE>CHECKING\r\n</BANKACCTFROM>\r\n<BANKTRANLIST>',
      body,
      '</BANKTRANLIST>\r\n</STMTRS>\r\n</STMTTRNRS>\r\n</BANKMSGSRSV1>\r\n</OFX>\r\n',
    ].join('\r\n'),
    'latin1',
  )
}

// Deve rodar logado e depois de `browseEditDeleteJourney`, que termina na conta A, no mês corrente.
export async function browseImportJourney(browser, [a]) {
  const page = browser.pages()[0]
  page.setDefaultTimeout(8000)
  const exceptions = []
  page.on('pageerror', error => exceptions.push(error.name))
  const button = name => page.getByRole('button', { name, exact: true })
  const text = value => page.getByText(value, exact)
  const dialog = page.locator('#transaction-dialog')
  const previewRows = dialog.locator('li')
  const ledgerRows = page.locator('.ledger li')
  const balanceSelector = '[data-balance-final], .totals > :not([data-balance]) dd'
  const readTotals = async () => (await page.locator(balanceSelector).allTextContents()).map(clean)
  const totals = async (income, expense) => {
    const expected = [brl.format((income - expense) / 100), brl.format(income / 100), brl.format(expense / 100)].map(
      clean,
    )
    await page.waitForFunction(
      ({ values, selector }) =>
        Array.from(document.querySelectorAll(selector))
          .map(x => x.textContent.trim().replace(/\s/g, ' '))
          .join('|') === values.join('|'),
      { values: expected, selector: balanceSelector },
    )
    assert.deepEqual(
      await readTotals(),
      expected,
      `Totais após importação divergentes: esperado ${JSON.stringify(expected)}.`,
    )
  }
  const writes = []
  page.on('request', request => {
    if (request.method() === 'POST' && /\/v1\/(expenses|incomes)$/.test(new URL(request.url()).pathname))
      writes.push(request.url())
  })

  // A jornada anterior pode terminar sem a sessão da conta A, ou com ela no meio de uma animação.
  if (await page.getByRole('heading', { name: 'Entre na sua conta' }).isVisible()) {
    await page.getByLabel('Email', exact).fill(a.email)
    await page.getByLabel('Senha', exact).fill(a.password)
    await page.getByLabel('Senha', exact).press('Enter')
  }
  await page.locator('[data-balance-final]').waitFor({ state: 'attached' })
  await page.locator('[data-counting]').waitFor({ state: 'hidden' })
  // O mês corrente pode já ter lançamentos de outras jornadas: os totais esperados partem do que está na tela.
  const [, income0, expense0] = (await readTotals()).map(centsOf)

  const run = randomBytes(4).toString('hex')
  const marker = `ez-finance-import:${run}`
  const today = civilDay(0)
  const tomorrow = civilDay(1)
  const lines = [
    { fitId: `${run}-1`, day: today, amount: '-12.34', memo: `${marker} mercado` },
    { fitId: `${run}-2`, day: today, amount: '100.00', memo: `${marker} pix` },
    { fitId: `${run}-3`, day: tomorrow, amount: '-5.00', memo: `${marker} amanhã` },
  ]
  const upload = () =>
    dialog
      .getByLabel('Arquivo OFX', exact)
      .setInputFiles({ name: 'extrato.ofx', mimeType: 'application/x-ofx', buffer: statement(lines) })
  const openImport = async () => {
    await button('Registrar').click()
    await dialog.waitFor()
    assert.equal(
      await dialog.getByRole('radio', { name: 'Manual', exact: true }).isChecked(),
      true,
      'Aba "Manual" deve iniciar selecionada ao abrir o diálogo de registro.',
    )
    await dialog.locator('label').filter({ hasText: 'Importar extrato' }).click()
    assert.equal(
      await dialog.getByRole('radio', { name: 'Importar extrato', exact: true }).isChecked(),
      true,
      'Aba "Importar extrato" deve ficar selecionada após o clique.',
    )
  }

  // 1) Prévia: três linhas, a de amanhã bloqueada e fora da contagem.
  await openImport()
  await upload()
  await previewRows.first().waitFor()
  assert.equal(await previewRows.count(), 3, 'Prévia OFX deve listar 3 transações.')
  await dialog.getByText('3 transações · 0 já importadas · 1 bloqueada', exact).waitFor()
  assert.equal(await text('Data futura').count(), 1, 'Prévia OFX deve marcar 1 transação como "Data futura".')
  assert.equal(
    await previewRows.filter({ hasText: 'amanhã' }).getByRole('checkbox').isDisabled(),
    true,
    'Checkbox da transação de amanhã deve estar desabilitado.',
  )
  assert.equal(
    await dialog.getByLabel(`Categoria de ${marker} mercado`, exact).count(),
    1,
    'Deve existir seletor de categoria para a transação mercado.',
  )
  assert.equal(
    await dialog.getByLabel(`Categoria de ${marker} pix`, exact).count(),
    1,
    'Deve existir seletor de categoria para a transação pix.',
  )
  const confirm = button('Importar 2 lançamentos')
  await confirm.waitFor()
  assert.deepEqual(writes, [], 'A prévia não grava nada.')

  // 2) Gravação: toast, diálogo fechado, extrato e totais recarregados, foco em Registrar.
  await confirm.click()
  await page.getByRole('status').filter({ hasText: '2 lançamentos importados.' }).waitFor()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(writes.length, 2, 'Confirmação da importação deve realizar exatamente 2 POSTs.')
  await ledgerRows.filter({ hasText: `${marker} mercado` }).waitFor()
  await ledgerRows.filter({ hasText: `${marker} pix` }).waitFor()
  assert.equal(
    await ledgerRows.filter({ hasText: marker }).count(),
    2,
    'Extrato deve exibir os 2 lançamentos importados após confirmação.',
  )
  assert.equal(
    await ledgerRows.filter({ hasText: 'amanhã' }).count(),
    0,
    'Transação bloqueada de amanhã não deve ser gravada no extrato.',
  )
  await totals(income0 + 10000, expense0 + 1234)
  assert(
    await button('Registrar').evaluate(el => el === document.activeElement),
    'Foco deve retornar ao botão "Registrar" após importar.',
  )

  // 3) Mesmo arquivo de novo: tudo "Já importado", nada a gravar, descarte com confirmação.
  await openImport()
  await upload()
  await previewRows.first().waitFor()
  assert.equal(await previewRows.count(), 3, 'Reenvio do OFX deve listar novamente as 3 transações na prévia.')
  assert.equal(
    await dialog.getByText('Já importado', exact).count(),
    2,
    'Reenvio do OFX deve marcar 2 transações como "Já importado".',
  )
  assert.equal(
    await text('Data futura').count(),
    1,
    'Reenvio do OFX deve manter 1 transação marcada como "Data futura".',
  )
  const empty = button('Importar 0 lançamentos')
  await empty.waitFor()
  assert.equal(await empty.isDisabled(), true, 'Botão "Importar 0 lançamentos" deve ficar desabilitado.')
  await button('Fechar').click()
  const discard = page.getByRole('dialog', { name: 'Descartar alterações?' })
  await discard.waitFor()
  await discard.getByRole('button', { name: 'Descartar alterações', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(writes.length, 2, 'Reenviar o mesmo extrato não grava de novo.')
  await totals(income0 + 10000, expense0 + 1234)
  assert.equal(
    await ledgerRows.filter({ hasText: marker }).count(),
    2,
    'Extrato deve continuar com exatamente 2 lançamentos do marcador após descartar reenvio.',
  )
  assert.deepEqual(exceptions, [], 'Não deve haver pageerrors durante a jornada de importação.')
  console.log('OK E3 IMPORT: PASS')
}
