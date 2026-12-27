import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FinanceScreen } from '../../../src/finance/FinanceScreen'
import { moveMonth, today } from '../../../src/finance/model/dates'
import type { Item } from '../../../src/finance/model/transaction'
import { expense, income, monthly } from '../support/fixtures'
import { json, serveFetch, type Call } from '../support/http'
import { ofxFile, uploadOf } from '../support/ofx'

const day = today()

// Servidor falso com estado: o resumo mensal reflete as gravações confirmadas.
function api(initial: Item[] = [expense, income]) {
  let items = initial.map(item => ({ ...item, occurredOn: day }))
  let failMonthly = 0
  const server = serveFetch((call: Call) => {
    const id = decodeURIComponent(call.path.split('/').at(-1) ?? '')
    if (call.path.startsWith('/v1/monthly')) {
      if (failMonthly > 0) {
        failMonthly--
        return json(503, {})
      }
      const query = new URLSearchParams(call.path.split('?')[1])
      const category = query.get('categoryId')
      const inMonth = items.filter(item => item.occurredOn.startsWith(query.get('month') ?? ''))
      return json(
        200,
        monthly(category ? inMonth.filter(item => item.categoryId === category) : inMonth, query.get('month') ?? ''),
      )
    }
    if (call.path.startsWith('/v1/budgets')) {
      return json(200, { month: new URLSearchParams(call.path.split('?')[1]).get('month'), limits: [] })
    }
    if (call.method === 'POST') {
      const item = { kind: call.path.endsWith('expenses') ? 'expense' : 'income', ...(call.body as object) } as Item
      items.push(item)
      return json(201, item)
    }
    const operationId = call.headers['x-operation-id']
    if (call.method === 'GET' && !operationId) {
      const item = items.find(entry => entry.id === id)
      return item ? json(200, item) : json(404, { code: 'not_found' })
    }
    if (call.method === 'PUT')
      items = items.map(entry => (entry.id === id ? { ...entry, ...(call.body as object) } : entry))
    if (call.method === 'DELETE') items = items.filter(entry => entry.id !== id)
    return json(200, { id, operationId, method: call.method })
  })
  return { ...server, failNextMonthly: () => (failMonthly = 1) }
}

function renderScreen() {
  const props = {
    token: 'token-a',
    userId: 'pessoa-1',
    lifetime: new AbortController().signal,
    expire: vi.fn(),
    signOut: vi.fn(),
  }
  render(<FinanceScreen email="pessoa@exemplo.test" {...props} />)
  return props
}

const statement = () =>
  uploadOf(
    ofxFile({
      format: 'sgml',
      transactions: [
        { fitId: 'FIT-A', postedOn: day, amount: '-12.50', memo: 'Padaria Central' },
        { fitId: 'FIT-B', postedOn: day, amount: '-80.00', memo: 'Farmácia Bem' },
      ],
    }),
  )

function servedFetch() {
  const fetch = vi.mocked(globalThis.fetch)
  const serve = fetch.getMockImplementation()
  if (!serve) throw new Error('servidor falso ausente')
  return { fetch, serve }
}

// Segura os POSTs até `release()`: a gravação da importação fica pendente. O servidor falso só
// registra a chamada quando ela é liberada.
function holdPosts() {
  const { fetch, serve } = servedFetch()
  let release = () => {}
  fetch.mockImplementation((input, init) =>
    init?.method === 'POST'
      ? new Promise<Response>(resolve => {
          release = () => resolve(serve(input, init))
        })
      : serve(input, init),
  )
  return () => release()
}

async function openImport(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Registrar' }))
  const dialog = screen.getByRole('dialog', { name: 'Novo lançamento' })
  await user.click(within(dialog).getByRole('button', { name: 'Importar extrato' }))
  await user.upload(within(dialog).getByLabelText('Escolha o arquivo do extrato'), statement())
  await within(dialog).findByRole('heading', { name: /^(Para importar|Ficam de fora) 2$/ })
  return dialog
}

// A pergunta do rodapé, no próprio painel.
const question = () => screen.getByRole('group', { name: /^(Descartar|A prévia|O que não foi)/ })
const ledger = () => screen.getByRole('heading', { name: 'Lançamentos', level: 2 })
const entry = (description: string) => screen.getByRole('button', { name: new RegExp(description) })

describe('FinanceScreen', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  it('mostra o resumo do mês com totais e lançamentos confirmados', async () => {
    api()
    renderScreen()
    expect(screen.getByRole('heading', { level: 1, name: 'Carteira' })).toBeTruthy()
    await waitFor(() => expect(ledger()).toBeTruthy())
    expect(entry('Almoço')).toBeTruthy()
    expect(entry('Salário')).toBeTruthy()
    const totals = document.querySelector('.totals')
    expect(totals?.textContent).toContain('R$ 5.000,00')
    expect(totals?.textContent).toContain('R$ 35,90')
    expect(screen.getByRole('button', { name: 'Filtrar lançamentos: Categorias' })).toBeTruthy()
  })

  it('registra uma despesa pelo formulário e atualiza o resumo', async () => {
    const user = userEvent.setup()
    const { calls } = api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    const dialog = screen.getByRole('dialog', { name: 'Novo lançamento' })
    await user.type(within(dialog).getByLabelText('Descrição'), 'Mercado')
    await user.type(within(dialog).getByLabelText('Quanto foi?'), '4250')
    expect(within(dialog).getByLabelText<HTMLInputElement>('Quanto foi?').value).toBe('42,50')
    await user.click(within(dialog).getByRole('radio', { name: 'Alimentação' }))
    await user.click(within(dialog).getByRole('button', { name: 'Salvar despesa' }))
    await screen.findByText('Despesa salva.')
    await waitFor(() => expect(entry('Mercado')).toBeTruthy())
    expect(calls.filter(call => call.method === 'POST')).toHaveLength(1)
  })

  async function saveFromEmptyMonth(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Registrar lançamento' }))
    const dialog = screen.getByRole('dialog', { name: 'Novo lançamento' })
    await user.type(within(dialog).getByLabelText('Descrição'), 'Mercado')
    await user.type(within(dialog).getByLabelText('Quanto foi?'), '4250')
    await user.click(within(dialog).getByRole('radio', { name: 'Alimentação' }))
    await user.click(within(dialog).getByRole('button', { name: 'Salvar despesa' }))
  }

  it('salvar pelo botão do mês vazio, que some, leva o foco à linha nova', async () => {
    api([])
    renderScreen()
    await saveFromEmptyMonth(userEvent.setup())
    await waitFor(() => expect(document.activeElement).toBe(entry('Mercado')))
  })

  it('importar pelo botão do mês vazio, que some, leva o foco ao título da lista', async () => {
    const user = userEvent.setup()
    api([])
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Importar extrato' }))
    const dialog = screen.getByRole('dialog', { name: 'Importar extrato' })
    await user.upload(within(dialog).getByLabelText('Escolha o arquivo do extrato'), statement())
    await within(dialog).findByRole('checkbox', { name: 'Farmácia Bem' })
    await user.click(within(dialog).getByRole('button', { name: 'Importar 2 lançamentos' }))
    await waitFor(() => expect(entry('Farmácia Bem')).toBeTruthy())
    await waitFor(() => expect(document.activeElement).toBe(ledger()))
  })

  it('sem conseguir reler depois de salvar no mês vazio, o foco vai a "Tentar de novo" e não repete a gravação', async () => {
    const user = userEvent.setup()
    const server = api([])
    renderScreen()
    await screen.findByRole('button', { name: 'Registrar lançamento' })
    // A comparação com o mês anterior já saiu: a próxima leitura é a de depois de salvar.
    await waitFor(() => expect(document.querySelector('[data-comparison="ready"]')).toBeTruthy())
    server.failNextMonthly()
    await saveFromEmptyMonth(user)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toMatch(/^Despesa salva\. Não deu para atualizar a tela.*não é preciso salvar outra vez/)
    const again = screen.getByRole('button', { name: 'Tentar de novo' })
    await waitFor(() => expect(document.activeElement).toBe(again))
    await user.click(again)
    await waitFor(() => expect(entry('Mercado')).toBeTruthy())
    expect(server.calls.filter(call => call.method === 'POST')).toHaveLength(1)
  })

  it('aponta os campos inválidos, sem chamar a API', async () => {
    const user = userEvent.setup()
    const { calls } = api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    await user.click(screen.getByRole('button', { name: 'Salvar despesa' }))
    const alerts = () => screen.queryAllByRole('alert').map(alert => alert.textContent)
    expect(alerts()).toEqual(['Informe um valor.', 'Informe uma descrição.', 'Escolha uma categoria.'])
    expect(document.activeElement).toBe(screen.getByLabelText('Quanto foi?'))
    // Corrigir um campo apaga só o erro dele, e o próximo envio vai ao seguinte.
    await user.type(screen.getByLabelText('Quanto foi?'), '1')
    expect(alerts()).toEqual(['Informe uma descrição.', 'Escolha uma categoria.'])
    await user.type(screen.getByLabelText('Descrição'), 'Café')
    await user.click(screen.getByRole('button', { name: 'Salvar despesa' }))
    expect(alerts()).toEqual(['Escolha uma categoria.'])
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Alimentação' }))
    expect(calls.every(call => call.method === 'GET')).toBe(true)
  })

  it('edita um lançamento existente e devolve o foco à linha', async () => {
    const user = userEvent.setup()
    const { calls } = api()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: /Almoço/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Editar lançamento' })
    const description = await within(dialog).findByLabelText<HTMLInputElement>('Descrição')
    expect(description.value).toBe('Almoço')
    await user.clear(description)
    await user.type(description, 'Jantar')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }))
    await screen.findByText('Lançamento atualizado.')
    await waitFor(() => expect(document.activeElement).toBe(entry('Jantar')))
    expect(calls.find(call => call.method === 'PUT')?.body).toMatchObject({ description: 'Jantar' })
  })

  it('exclui depois da confirmação', async () => {
    const user = userEvent.setup()
    const { calls } = api()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: /Salário/ }))
    await screen.findByRole('dialog', { name: 'Editar lançamento' })
    await user.click(await screen.findByRole('button', { name: 'Excluir lançamento' }))
    const confirm = screen.getByRole('group', { name: 'Excluir de vez este lançamento?' })
    expect(document.activeElement).toBe(within(confirm).getByRole('button', { name: 'Manter' }))
    await user.keyboard('{Escape}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Excluir lançamento' }))
    expect(calls.some(call => call.method === 'DELETE')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Excluir lançamento' }))
    await user.click(screen.getByRole('button', { name: 'Excluir' }))
    await screen.findByText('Lançamento excluído.')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Salário/ })).toBeNull())
    expect(calls.filter(call => call.method === 'DELETE')).toHaveLength(1)
  })

  it('lançamento antigo com descrição acima do teto: abre, recusa salvar até encurtar', async () => {
    const user = userEvent.setup()
    const { calls } = api([{ ...expense, description: `Antigo ${'a'.repeat(500)}` }])
    renderScreen()
    await user.click(await screen.findByRole('button', { name: /Antigo/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Editar lançamento' })
    const description = await within(dialog).findByLabelText<HTMLInputElement>('Descrição')
    expect(description.value).toHaveLength(507)

    await user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe('Use até 500 caracteres.')
    expect(document.activeElement).toBe(description)
    expect(calls.filter(call => call.method === 'PUT')).toHaveLength(0)

    await user.clear(description)
    await user.type(description, 'Curta')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }))
    await screen.findByText('Lançamento atualizado.')
    expect(calls.find(call => call.method === 'PUT')?.body).toMatchObject({ description: 'Curta' })
  })

  it('lançamento antigo com descrição acima do teto pode ser excluído', async () => {
    const user = userEvent.setup()
    const { calls } = api([{ ...expense, description: `Antigo ${'a'.repeat(500)}` }])
    renderScreen()
    await user.click(await screen.findByRole('button', { name: /Antigo/ }))
    await user.click(await screen.findByRole('button', { name: 'Excluir lançamento' }))
    const confirm = screen.getByRole('group', { name: 'Excluir de vez este lançamento?' })
    await user.click(within(confirm).getByRole('button', { name: 'Excluir' }))
    await screen.findByText('Lançamento excluído.')
    expect(calls.filter(call => call.method === 'DELETE')).toHaveLength(1)
  })

  it('falha de leitura mantém o recorte anterior identificado e permite tentar de novo', async () => {
    const user = userEvent.setup()
    const server = api()
    renderScreen()
    await screen.findByRole('button', { name: /Almoço/ })
    server.failNextMonthly()
    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toMatch(/^Não deu para carregar .+Esta é a última versão de .+ que chegou\.$/)
    // A lista anterior continua à vista, mas não abre lançamento.
    expect(screen.getByText('Almoço')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Almoço/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    await screen.findByText(/^Nada em .+ ainda$/)
    expect(document.activeElement?.id).toBe('confirmed-scope')
  })

  it('navega por Análises, Lançamentos filtrados, Planejamento e Configurações', async () => {
    const user = userEvent.setup()
    api()
    renderScreen()
    await screen.findByRole('button', { name: /Almoço/ })
    const nav = () => within(screen.getAllByRole('navigation', { name: 'Navegação financeira' })[0] as HTMLElement)

    await user.click(nav().getByRole('button', { name: 'Análises' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Análises' })).toBeTruthy()
    expect(window.location.search).toBe('?area=analises')
    expect(screen.getByRole('heading', { name: 'Semana a semana' })).toBeTruthy()
    const spent = await screen.findByRole('region', { name: 'Para onde foi' })
    await user.click(within(spent).getByRole('button', { name: /^Alimentação/ }))
    await user.click(screen.getByRole('button', { name: 'Ver lançamentos' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeTruthy()
    await waitFor(() => expect(document.getElementById('confirmed-scope')?.textContent).toContain('Alimentação'))
    expect(screen.getByRole('heading', { level: 2, name: '1 lançamento' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Salário/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Voltar para Análises' }))
    await screen.findByRole('heading', { level: 1, name: 'Análises' })

    await user.click(nav().getByRole('button', { name: 'Planejamento' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Planejamento' })).toBeTruthy()
    const spending = await screen.findByRole('region', { name: 'Ainda sem limite' })
    await user.click(within(spending).getByRole('button', { name: 'Ver lançamentos de Alimentação' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Voltar para Análises' })).toBeNull()

    await user.click(nav().getByRole('button', { name: 'Configurações' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Configurações' })).toBeTruthy()
    expect(screen.getAllByText('pessoa@exemplo.test').length).toBeGreaterThan(0)
  })

  it('sair com o editor limpo encerra a sessão; com rascunho, pede confirmação', async () => {
    const user = userEvent.setup()
    api()
    const { signOut } = renderScreen()
    await screen.findByRole('button', { name: /Almoço/ })
    const nav = within(screen.getByRole('navigation', { name: 'Navegação financeira' }))
    await user.click(nav.getByRole('button', { name: 'Configurações' }))
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    await user.type(screen.getByLabelText('Descrição'), 'Rascunho')
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(signOut).not.toHaveBeenCalled()
    const confirm = screen.getByRole('dialog', { name: 'Sair da conta?' })
    await user.click(within(confirm).getByRole('button', { name: /Sair/ }))
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('abrir Registrar mantém o manual como padrão', async () => {
    const user = userEvent.setup()
    api()
    renderScreen()
    await screen.findByRole('button', { name: /Almoço/ })
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    const dialog = screen.getByRole('dialog', { name: 'Novo lançamento' })
    expect(within(dialog).getByRole('button', { name: 'Importar extrato' })).toBeTruthy()
    expect(document.activeElement).toBe(within(dialog).getByLabelText('Quanto foi?'))
  })

  it('alternar para importar preserva o rascunho manual', async () => {
    const user = userEvent.setup()
    api()
    renderScreen()
    await screen.findByRole('button', { name: /Almoço/ })
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    const dialog = screen.getByRole('dialog', { name: 'Novo lançamento' })
    await user.type(within(dialog).getByLabelText('Descrição'), 'Rascunho')
    await user.click(within(dialog).getByRole('button', { name: 'Importar extrato' }))
    expect(within(dialog).queryByLabelText('Descrição')).toBeNull()
    expect(within(dialog).getByLabelText('Escolha o arquivo do extrato')).toBeTruthy()
    expect(dialog.className).toContain('sm:w-[28.75rem]')
    expect(dialog.className).not.toContain('sm:min-w-')
    await user.click(within(dialog).getByRole('button', { name: 'Digitar lançamento' }))
    expect(within(dialog).getByLabelText<HTMLInputElement>('Descrição').value).toBe('Rascunho')
    expect(dialog.className).toContain('sm:w-[28.75rem]')
    expect(dialog.className).not.toContain('sm:min-w-')
  })

  it('importa extrato pelo diálogo Registrar', async () => {
    const user = userEvent.setup()
    const { calls } = api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    const dialog = await openImport(user)
    await user.selectOptions(within(dialog).getByLabelText('Categoria de Farmácia Bem'), 'expense-health')
    await user.click(within(dialog).getByRole('button', { name: 'Importar 2 lançamentos' }))
    await screen.findByText('2 lançamentos importados.')
    expect((document.getElementById('transaction-dialog') as HTMLDialogElement | null)?.open).toBe(false)
    await waitFor(() => expect(entry('Padaria Central')).toBeTruthy())
    expect(entry('Farmácia Bem')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Registrar' }))
    const posts = calls.filter(call => call.method === 'POST')
    expect(posts).toHaveLength(2)
    expect(posts[1]?.body).toMatchObject({ description: 'Farmácia Bem', categoryId: 'expense-health' })
  })

  it('reimportar mostra tudo como já importado', async () => {
    const user = userEvent.setup()
    const { calls } = api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    await user.click(within(await openImport(user)).getByRole('button', { name: 'Importar 2 lançamentos' }))
    await screen.findByText('2 lançamentos importados.')
    await waitFor(() => expect(entry('Farmácia Bem')).toBeTruthy())

    const dialog = await openImport(user)
    expect(within(dialog).getAllByText('já importado')).toHaveLength(2)
    expect(within(dialog).getByText('Tudo deste extrato já está no Ez Finance.')).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: /^(Importar \d|Marque)/ })).toBeNull()
    expect(calls.filter(call => call.method === 'POST')).toHaveLength(2)

    // Sem nada a perder, fecha direto.
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    expect((document.getElementById('transaction-dialog') as HTMLDialogElement | null)?.open).toBe(false)
  })

  it('protege as linhas ajustadas ao fechar', async () => {
    const user = userEvent.setup()
    const { calls } = api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    const dialog = await openImport(user)
    await user.click(within(dialog).getByRole('checkbox', { name: 'Farmácia Bem' }))
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    const confirm = question()
    expect(confirm.textContent).toContain('A prévia do extrato será descartada. Nenhum lançamento foi importado.')
    await user.click(within(confirm).getByRole('button', { name: 'Continuar' }))
    const adjusted = within(dialog).getByRole<HTMLInputElement>('checkbox', { name: 'Farmácia Bem' })
    expect(adjusted.checked).toBe(false)
    await user.click(adjusted)

    const release = holdPosts()
    await user.click(within(dialog).getByRole('button', { name: 'Importar 2 lançamentos' }))
    await within(dialog).findByRole('button', { name: 'Importando 0 de 2' })
    expect(document.activeElement).toBe(within(dialog).getByRole('heading', { name: 'Importar extrato' }))
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Fechar' }).disabled).toBe(true)
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('button', { name: 'Descartar' })).toBeNull()
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Digitar lançamento' }).disabled).toBe(true)
    release()
    await within(dialog).findByRole('button', { name: 'Importando 1 de 2' })
    release()
    await screen.findByText('2 lançamentos importados.')
    expect(calls.filter(call => call.method === 'POST')).toHaveLength(2)
  })

  it('fechar sem prévia descarta a importação e volta ao manual', async () => {
    const user = userEvent.setup()
    api()
    renderScreen()
    await screen.findByRole('button', { name: /Almoço/ })
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    await user.click(screen.getByRole('button', { name: 'Importar extrato' }))
    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('button', { name: 'Descartar' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    expect(screen.getByRole('dialog', { name: 'Novo lançamento' })).toBeTruthy()
    expect(screen.getByLabelText('Quanto foi?')).toBeTruthy()
  })

  it('concluir uma importação em que tudo falhou fecha sem anunciar', async () => {
    const user = userEvent.setup()
    const { calls } = api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    const dialog = await openImport(user)
    const { fetch, serve } = servedFetch()
    fetch.mockImplementation((input, init) =>
      init?.method === 'POST' ? Promise.resolve(json(409, { code: 'conflict' })) : serve(input, init),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Importar 2 lançamentos' }))
    await within(dialog).findByText('2 lançamentos não foram importados.')
    const reads = calls.length
    await user.click(within(dialog).getByRole('button', { name: 'Concluir' }))
    expect((document.getElementById('transaction-dialog') as HTMLDialogElement | null)?.open).toBe(false)
    await waitFor(() => expect(calls.length).toBeGreaterThan(reads))
    expect(screen.queryByText(/importad/)).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Registrar' }))
  })

  it('salvar manualmente com uma prévia carregada fecha sem proteção oculta', async () => {
    const user = userEvent.setup()
    const { calls } = api([])
    const { signOut } = renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    const dialog = await openImport(user)
    await user.click(within(dialog).getByRole('button', { name: 'Digitar lançamento' }))
    await user.type(within(dialog).getByLabelText('Descrição'), 'Mercado')
    await user.type(within(dialog).getByLabelText('Quanto foi?'), '4250')
    await user.click(within(dialog).getByRole('radio', { name: 'Alimentação' }))
    await user.click(within(dialog).getByRole('button', { name: 'Salvar despesa' }))
    await screen.findByText('Despesa salva.')
    expect((document.getElementById('transaction-dialog') as HTMLDialogElement | null)?.open).toBe(false)
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(false)

    await user.click(await screen.findByRole('button', { name: /Mercado/ }))
    expect(screen.queryByRole('button', { name: 'Descartar' })).toBeNull()
    await screen.findByRole('dialog', { name: 'Editar lançamento' })
    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    await user.click(screen.getByRole('button', { name: 'Importar extrato' }))
    expect(screen.queryByRole('checkbox', { name: 'Farmácia Bem' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    await user.click(screen.getByRole('button', { name: 'Configurações' }))
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(signOut).toHaveBeenCalledOnce()
    expect(calls.filter(call => call.method === 'POST')).toHaveLength(1)
  })

  it('fechar a revisão relê o mês e anuncia o que já foi importado', async () => {
    const user = userEvent.setup()
    api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    const dialog = await openImport(user)
    const { fetch, serve } = servedFetch()
    let posts = 0
    fetch.mockImplementation((input, init) =>
      init?.method === 'POST' && ++posts === 1 ? Promise.resolve(json(409, { code: 'conflict' })) : serve(input, init),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Importar 2 lançamentos' }))
    await within(dialog).findByText('1 lançamento não foi importado.')
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Concluir' }))
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    expect((document.getElementById('transaction-dialog') as HTMLDialogElement | null)?.open).toBe(false)
    await screen.findByText('1 lançamento importado.')
    await waitFor(() => expect(entry('Farmácia Bem')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /Padaria Central/ })).toBeNull()
  })

  it('fechar depois de uma parada pergunta pela linha ajustada e anuncia o que já foi importado', async () => {
    const user = userEvent.setup()
    api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    const dialog = await openImport(user)
    for (const name of ['Farmácia Bem', 'Padaria Central'])
      await user.selectOptions(within(dialog).getByLabelText(`Categoria de ${name}`), 'expense-health')
    const { fetch, serve } = servedFetch()
    let posts = 0
    fetch.mockImplementation((input, init) =>
      init?.method === 'POST' && ++posts === 2 ? Promise.resolve(json(503, {})) : serve(input, init),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Importar 2 lançamentos' }))
    await within(dialog).findByText('1 entrou, 1 não. Tente de novo: não duplica.')
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Tentar de novo' }))
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    const confirm = question()
    expect(confirm.textContent).toContain('O lançamento já importado continua salvo.')
    expect(confirm.textContent).not.toContain('formulário')
    await user.click(within(confirm).getByRole('button', { name: 'Descartar' }))
    await screen.findByText('1 lançamento importado.')
    await waitFor(() => expect(entry('Padaria Central')).toBeTruthy())
  })

  it('fechar uma prévia sem ajustes não pergunta, não relê e não anuncia', async () => {
    const user = userEvent.setup()
    const { calls } = api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    const dialog = await openImport(user)
    // A comparação sai 400 ms depois do resumo e não pode cair no meio da contagem. Espera-se por ela,
    // e não por um total de chamadas: a prévia também lê o mês do extrato.
    const comparison = `/v1/monthly?month=${moveMonth(day.slice(0, 7), -1)}`
    await waitFor(() => expect(calls.map(call => call.path)).toContain(comparison))
    const reads = calls.length
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    expect((document.getElementById('transaction-dialog') as HTMLDialogElement | null)?.open).toBe(false)
    expect(screen.queryByText(/importad/)).toBeNull()
    expect(calls).toHaveLength(reads)
  })

  it('descartar no modo manual mantém o texto do formulário', async () => {
    const user = userEvent.setup()
    api([])
    renderScreen()
    await screen.findByText(/^Nada em .+ ainda$/)
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    await user.type(screen.getByLabelText('Descrição'), 'Rascunho')
    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    const confirm = question()
    expect(confirm.textContent).toContain('Descartar o que você mudou?')
    await user.click(within(confirm).getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText<HTMLInputElement>('Descrição').value).toBe('Rascunho')
  })
})
