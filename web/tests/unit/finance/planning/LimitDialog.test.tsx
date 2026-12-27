import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FinanceScreen } from '../../../../src/finance/FinanceScreen'
import type { Budget } from '../../../../src/finance/model/budget'
import { budgetNow, limits, spending, usualSpending } from '../../support/budget'
import { monthly } from '../../support/fixtures'
import { json, limited, lost, serveFetch, type Call } from '../../support/http'

type Reply = Response | Error | Promise<Response>
type Write = (apply: () => Response, call: Call) => Reply

const month = '2026-12'
const food = 'Alimentação, perto do limite, restam R$ 87,60, gasto de R$ 712,40 de R$ 800,00'
const refused = 'Não foi possível salvar o limite. O valor anterior continua valendo.'
const unconfirmed = 'Não foi possível confirmar se o limite foi salvo. Você pode tentar de novo: repetir não duplica.'

// Servidor falso com estado: a leitura reflete as gravações aplicadas. `write` e `read` trocam a próxima resposta.
function setup(initial: Budget['limits'] = limits) {
  window.history.replaceState(null, '', '/?area=planejamento')
  let stored = [...initial]
  const next: { write: Write[]; read: Reply[] } = { write: [], read: [] }
  const server = serveFetch(call => {
    const url = new URL(call.path, 'http://localhost')
    const asked = url.searchParams.get('month') ?? ''
    if (url.pathname === '/v1/monthly') return json(200, monthly(spending(asked, usualSpending), asked))
    if (call.method === 'GET') return next.read.shift() ?? json(200, { month: asked, limits: stored })
    const categoryId = url.pathname.split('/').at(-1) as Budget['limits'][number]['categoryId']
    const limitCents = call.method === 'PUT' ? (call.body as { limitCents: number }).limitCents : null
    const apply = () => {
      stored = stored.filter(limit => limit.categoryId !== categoryId)
      if (limitCents !== null) stored.push({ categoryId, limitCents })
      return json(200, { month, categoryId, limitCents })
    }
    return next.write.shift()?.(apply, call) ?? apply()
  })
  const lifetime = new AbortController()
  const expire = vi.fn()
  const signOut = vi.fn()
  const shown = (token: string) => (
    <FinanceScreen token={token} userId="pessoa-1" lifetime={lifetime.signal} expire={expire} signOut={signOut} />
  )
  const { unmount, rerender } = render(shown('token-a'))
  const writes = () => server.calls.filter(call => call.method !== 'GET')
  const reads = () => server.calls.filter(call => call.method === 'GET' && call.path.startsWith('/v1/budgets'))
  return {
    next,
    writes,
    reads,
    lifetime,
    expire,
    unmount,
    /** Token renovado da mesma pessoa: a sessão (`lifetime`) continua. */
    renew: () => rerender(shown('token-b')),
    user: userEvent.setup({ delay: null, pointerEventsCheck: 0 }),
  }
}

const plain = (value: string) => value.replace(/\s/g, ' ')
// Busca direta: papel e nome da linha têm teste em PlanningWorkspace, e a busca por papel percorre a tela inteira.
const row = (name: string) =>
  waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('button[aria-label]')].find(
      button => plain(button.getAttribute('aria-label') ?? '') === name,
    )
    if (!found) throw new Error(`Linha ausente: ${name}`)
    return found
  })
const opened = () => document.querySelector<HTMLDialogElement>('dialog[open]')
const dialog = () => {
  const found = opened()
  if (!found) throw new Error('Nenhum diálogo aberto')
  return found
}
const input = () => screen.getByLabelText<HTMLInputElement>('Quanto por mês?')
const press = (name: string) => within(dialog()).getByRole('button', { name })
const alertText = async () => plain((await within(dialog()).findByRole('alert')).textContent ?? '')
const closed = () => waitFor(() => expect(opened()).toBeNull())
const focused = (id: string) => waitFor(() => expect(document.activeElement?.id).toBe(id))

// Como no navegador: Escape só vira `cancel` se ninguém impediu a tecla.
function escape() {
  const target = dialog()
  const key = createEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
  fireEvent(document.activeElement ?? document.body, key)
  if (!key.defaultPrevented) fireEvent(target, new Event('cancel', { cancelable: true }))
  return key.defaultPrevented
}

async function edit(context: ReturnType<typeof setup>, value?: string) {
  await context.user.click(await row(food))
  if (value === undefined) return
  await context.user.clear(input())
  if (value) await context.user.type(input(), value)
}

// Segura a gravação até o teste responder.
function hold(context: ReturnType<typeof setup>) {
  let resolve: (reply: Response) => void = () => {}
  let reply = () => json(500, {})
  context.next.write.push(apply => {
    reply = apply
    return new Promise(done => (resolve = done))
  })
  return () =>
    act(async () => {
      resolve(reply())
      await new Promise(done => setTimeout(done))
    })
}

describe('limite da categoria', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(budgetNow) }))
  afterEach(() => void vi.useRealTimers())

  it('troca o limite: abre no campo, grava, anuncia, relê e devolve o foco à linha', async () => {
    const context = setup()
    await edit(context)
    const shown = screen.getByRole('dialog', { name: 'Limite de Alimentação' })
    expect(document.activeElement).toBe(input())
    expect(input().value).toBe('800,00')
    expect(shown.textContent).toContain('Vale a partir de dezembro. Os meses anteriores não mudam.')
    expect(
      within(shown)
        .getAllByRole('button')
        .map(button => button.getAttribute('aria-label') ?? button.textContent),
    ).toEqual(['Fechar', 'Remover limite', 'Salvar limite'])

    await context.user.keyboard('90000{Enter}')
    await closed()
    expect(context.writes()).toMatchObject([
      { method: 'PUT', path: '/v1/budgets/expense-food', body: { month, limitCents: 90000 } },
    ])
    expect(screen.getByText('Limite salvo.')).toBeTruthy()
    const changed = await row('Alimentação, restam R$ 187,60, gasto de R$ 712,40 de R$ 900,00')
    await waitFor(() => expect(document.activeElement).toBe(changed))
    expect(context.reads()).toHaveLength(2)
  })

  it('define o primeiro limite da categoria e leva o foco ao cartão dela', async () => {
    const { user, writes } = setup()
    await user.click(await screen.findByRole('button', { name: 'Definir limite de Outros' }))
    expect(screen.getByRole('dialog', { name: 'Limite de Outros' })).toBeTruthy()
    expect(input().value).toBe('')
    expect(input().placeholder).toBe('0,00')
    expect(screen.queryByRole('button', { name: 'Remover limite' })).toBeNull()
    await user.keyboard('150000')
    expect(input().value).toBe('1.500,00')
    await user.click(press('Salvar limite'))
    await closed()
    expect(writes()).toMatchObject([{ path: '/v1/budgets/expense-other', body: { month, limitCents: 150000 } }])
    await focused('limit-expense-other')
    expect(document.getElementById('budget-line-expense-other')?.classList).toContain('go-to-target')
  })

  it.each([
    ['entre outras', limits],
    ['quando era o único', limits.slice(1, 2)],
  ])('remove sem confirmação %s, com foco e destaque na linha em que a categoria ficou', async (_, initial) => {
    const context = setup(initial)
    await edit(context)
    await context.user.click(press('Remover limite'))
    await closed()
    expect(context.writes()).toMatchObject([{ method: 'DELETE', path: `/v1/budgets/expense-food?month=${month}` }])
    expect(screen.getByText('Limite removido.')).toBeTruthy()
    await focused('define-limit-expense-food')
    expect(document.getElementById('budget-line-expense-food')?.classList).toContain('go-to-target')
  })

  it.each([
    ['', 'Informe um valor.'],
    ['0', 'Informe um valor.'],
    ['100000000', 'Até 999.999,99.'],
    ['abc', 'Até 999.999,99.'],
  ])('valor "%s" não é enviado e o erro fica no campo', async (value, message) => {
    const context = setup()
    await edit(context, value)
    await context.user.click(press('Salvar limite'))
    expect(await alertText()).toBe(message)
    expect(document.activeElement).toBe(input())
    expect(input().getAttribute('aria-invalid')).toBe('true')
    expect(input().getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id)
    expect(context.writes()).toHaveLength(0)
    await context.user.type(input(), '5')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(input().hasAttribute('aria-invalid')).toBe(false)
  })

  it('aceita o valor máximo', async () => {
    const context = setup()
    await edit(context, '99999999')
    await context.user.click(press('Salvar limite'))
    await closed()
    expect(context.writes()[0]?.body).toEqual({ month, limitCents: 99999999 })
  })

  it.each(['Fechar', 'Escape'])('%s fecha sem gravar nem reler e devolve o foco à linha', async way => {
    const context = setup()
    await edit(context, '1')
    if (way === 'Escape') escape()
    else await context.user.click(press('Fechar'))
    await closed()
    expect(document.activeElement).toBe(await row(food))
    expect(context.writes()).toHaveLength(0)
    expect(context.reads()).toHaveLength(1)
    await edit(context)
    expect(input().value).toBe('800,00')
  })

  it('uma frase acompanha o valor digitado, na mesma região', async () => {
    const context = setup()
    await edit(context)
    const reading = document.getElementById('limit-reading')
    const says = () => plain(reading?.textContent ?? '')
    expect(reading?.getAttribute('aria-live')).toBe('polite')
    expect(says()).toBe('Restam R$ 87,60 em dezembro, R$ 8,76 por dia.')
    await context.user.clear(input())
    expect(says()).toBe('Em dezembro, R$ 712,40 até aqui.')
    await context.user.type(input(), '71240')
    expect(says()).toBe('Dezembro já usou esse valor inteiro.')
    await context.user.clear(input())
    await context.user.type(input(), '70740')
    expect(says()).toBe('Dezembro já passou R$ 5,00 desse valor.')
  })

  it('clicar fora não fecha e Tab não sai do diálogo', async () => {
    const context = setup()
    await edit(context)
    fireEvent.click(dialog())
    expect(dialog()).toBeTruthy()
    press('Fechar').focus()
    await context.user.tab({ shift: true })
    expect(document.activeElement).toBe(press('Salvar limite'))
    await context.user.tab()
    expect(document.activeElement).toBe(press('Fechar'))
  })

  it.each([
    ['Salvar limite', 'Salvando…'],
    ['Remover limite', 'Removendo…'],
  ])('"%s" mostra "%s" e bloqueia reenvio, Fechar e Escape até a resposta', async (action, label) => {
    const context = setup()
    const release = hold(context)
    await edit(context, '90000')
    await context.user.click(press(action))
    expect(press(label)).toBeTruthy()
    const buttons = within(dialog()).getAllByRole('button')
    expect(buttons.every(button => button.matches(':disabled'))).toBe(true)
    expect(input().matches(':disabled')).toBe(true)
    fireEvent.submit(input())
    // Sem impedir a tecla, o segundo Escape fecharia o diálogo no Chromium.
    expect(escape()).toBe(true)
    fireEvent(dialog(), new Event('cancel', { cancelable: true }))
    expect(dialog()).toBeTruthy()
    expect(context.writes()).toHaveLength(1)
    await release()
    await closed()
  })

  it.each([
    [400, json(400, { code: 'invalid_input' }), refused],
    [429, limited('1'), refused],
    [409, json(409, { code: 'conflict' }), 'O mês mudou. Feche e abra o orçamento do mês atual.'],
  ])('recusa %i explica sem reler e mantém o valor digitado', async (_, reply, message) => {
    const context = setup()
    context.next.write.push(() => reply)
    await edit(context, '90000')
    await context.user.click(press('Salvar limite'))
    expect(await alertText()).toBe(message)
    expect(input().value).toBe('900,00')
    expect(document.activeElement).toBe(input())
    expect(context.reads()).toHaveLength(1)
    expect(screen.queryByText('Limite salvo.')).toBeNull()
  })

  it('depois do 409, fechar relê o orçamento: o mês pode ter encerrado', async () => {
    const context = setup()
    context.next.write.push(() => json(409, { code: 'conflict' }))
    await edit(context)
    await context.user.click(press('Salvar limite'))
    await alertText()
    vi.setSystemTime(new Date('2027-01-01T15:00:00Z'))
    await context.user.click(press('Fechar'))
    await focused('budget-summary')
    expect(context.reads()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Definir limite|gasto de/ })).toBeNull()
  })

  it('grava no mês em que o diálogo abriu, mesmo se o mês virar antes de salvar', async () => {
    const context = setup()
    await edit(context, '90000')
    vi.setSystemTime(new Date('2027-01-01T15:00:00Z'))
    await context.user.click(press('Salvar limite'))
    await closed()
    expect(context.writes().map(call => call.body)).toEqual([{ month, limitCents: 90000 }])
  })

  it('remoção recusada mantém o limite e o botão de remover', async () => {
    const context = setup()
    context.next.write.push(() => json(400, { code: 'invalid_input' }))
    await edit(context)
    await context.user.click(press('Remover limite'))
    expect(await alertText()).toBe(refused)
    expect(context.writes().map(call => call.method)).toEqual(['DELETE'])
    expect(context.reads()).toHaveLength(1)
    expect(press('Remover limite').matches(':enabled')).toBe(true)
    expect(screen.queryByText('Limite removido.')).toBeNull()
  })

  it('token renovado durante o envio não interrompe a gravação nem o anúncio', async () => {
    const context = setup()
    const release = hold(context)
    await edit(context, '90000')
    await context.user.click(press('Salvar limite'))
    context.renew()
    expect(context.writes()[0]?.init.signal?.aborted).toBe(false)
    await release()
    await closed()
    expect(screen.getByText('Limite salvo.')).toBeTruthy()
    await row('Alimentação, restam R$ 187,60, gasto de R$ 712,40 de R$ 900,00')
    expect(context.writes()).toHaveLength(1)
  })

  it('401 na gravação expira a sessão, sem reler; com o token renovado, repetir funciona', async () => {
    const context = setup()
    context.next.write.push(() => json(401, {}))
    await edit(context)
    await context.user.click(press('Salvar limite'))
    await waitFor(() => expect(context.expire).toHaveBeenCalledExactlyOnceWith('token-a'))
    expect(await alertText()).toBe('A sessão mudou. Tente novamente.')
    expect(context.reads()).toHaveLength(1)
    context.renew()
    await context.user.click(press('Salvar limite'))
    await closed()
    expect(screen.getByText('Limite salvo.')).toBeTruthy()
    expect(context.writes().map(call => call.headers.authorization)).toEqual(['Bearer token-a', 'Bearer token-b'])
  })

  describe('resultado incerto', () => {
    const answers: [string, () => Reply][] = [
      ['rede', lost],
      ['tempo esgotado', () => new DOMException('tempo', 'TimeoutError')],
      ['503', () => json(503, { code: 'unavailable' })],
      ['resposta inesperada', () => json(200, { month, categoryId: 'expense-food', limitCents: 1 })],
    ]

    it.each(answers)('%s: se a releitura já traz o valor pedido, vale como salvo', async (_, answer) => {
      const context = setup()
      context.next.write.push(apply => {
        apply()
        return answer()
      })
      await edit(context, '90000')
      await context.user.click(press('Salvar limite'))
      await closed()
      expect(screen.getByText('Limite salvo.')).toBeTruthy()
      expect(context.writes()).toHaveLength(1)
      await row('Alimentação, restam R$ 187,60, gasto de R$ 712,40 de R$ 900,00')
    })

    it.each(answers)('%s: se não traz, diz o limite salvo agora e permite repetir', async (_, answer) => {
      const context = setup()
      context.next.write.push(answer)
      await edit(context, '90000')
      await context.user.click(press('Salvar limite'))
      expect(await alertText()).toBe('Não foi possível confirmar. O limite salvo agora é R$ 800,00.')
      expect(input().value).toBe('900,00')
      await context.user.click(press('Salvar limite'))
      await closed()
      expect(context.writes()).toHaveLength(2)
    })

    it('remoção perdida mas aplicada vale como removida', async () => {
      const context = setup()
      context.next.write.push(apply => {
        apply()
        return lost()
      })
      await edit(context)
      await context.user.click(press('Remover limite'))
      await closed()
      expect(screen.getByText('Limite removido.')).toBeTruthy()
    })

    it('sem limite salvo, diz isso e não oferece remover', async () => {
      const context = setup()
      context.next.write.push(lost)
      await edit(context)
      context.next.read.push(json(200, { month, limits: [] }))
      await context.user.click(press('Salvar limite'))
      expect(await alertText()).toBe('Não foi possível confirmar. Esta categoria está sem limite agora.')
      expect(screen.queryByRole('button', { name: 'Remover limite' })).toBeNull()
    })

    it('releitura que falha não afirma nada, e uma recusa seguinte também não', async () => {
      const context = setup()
      context.next.write.push(lost, () => limited('1'))
      await edit(context, '90000')
      context.next.read.push(json(503, {}), json(503, {}))
      await context.user.click(press('Salvar limite'))
      expect(await alertText()).toBe(unconfirmed)
      // A primeira gravação pode ter valido: o 429 da segunda não prova que o valor anterior continua.
      await context.user.click(press('Salvar limite'))
      await waitFor(() => expect(context.writes()).toHaveLength(2))
      expect(await alertText()).toBe(unconfirmed)
      expect(context.reads()).toHaveLength(3)
    })

    it('remoção que não valeu diz o limite salvo agora e permite repetir', async () => {
      const context = setup()
      context.next.write.push(lost)
      await edit(context)
      await context.user.click(press('Remover limite'))
      expect(await alertText()).toBe('Não foi possível confirmar. O limite salvo agora é R$ 800,00.')
      expect(screen.queryByText('Limite removido.')).toBeNull()
      await context.user.click(press('Remover limite'))
      await closed()
      expect(screen.getByText('Limite removido.')).toBeTruthy()
      expect(context.writes().map(call => call.method)).toEqual(['DELETE', 'DELETE'])
    })

    it.each([
      ['o primeiro limite', 'define-limit-expense-other', 'Salvar limite', 'limit-expense-other'],
      ['a remoção', 'limit-expense-food', 'Remover limite', 'define-limit-expense-food'],
    ])(
      'se %s valeu sem confirmação, fechar leva o foco ao lugar atual da categoria',
      async (_, opener, action, place) => {
        const context = setup()
        context.next.write.push(apply => {
          apply()
          return lost()
        })
        const trigger = await waitFor(() => {
          const found = document.getElementById(opener)
          if (!found) throw new Error(`Botão ausente: ${opener}`)
          return found
        })
        await context.user.click(trigger)
        await context.user.clear(input())
        await context.user.type(input(), '150000')
        context.next.read.push(json(503, {}))
        await context.user.click(press(action))
        expect(await alertText()).toBe(unconfirmed)
        await context.user.click(press('Fechar'))
        await focused(place)
      },
    )

    it('fechar sem confirmação relê o orçamento e devolve o foco à linha', async () => {
      const context = setup()
      context.next.write.push(apply => {
        apply()
        return lost()
      })
      await edit(context, '90000')
      context.next.read.push(json(503, {}))
      await context.user.click(press('Salvar limite'))
      await alertText()
      await context.user.click(press('Fechar'))
      const changed = await row('Alimentação, restam R$ 187,60, gasto de R$ 712,40 de R$ 900,00')
      await waitFor(() => expect(document.activeElement).toBe(changed))
      expect(screen.queryByText('Limite salvo.')).toBeNull()
    })

    it('401 na releitura expira a sessão', async () => {
      const context = setup()
      context.next.write.push(lost)
      await edit(context)
      context.next.read.push(json(401, {}))
      await context.user.click(press('Salvar limite'))
      await waitFor(() => expect(context.expire).toHaveBeenCalledExactlyOnceWith('token-a'))
    })
  })

  it('falha ao reler depois de salvar é falha de leitura: tentar de novo não repete a gravação', async () => {
    const context = setup()
    await edit(context, '90000')
    context.next.read.push(json(503, {}))
    await context.user.click(press('Salvar limite'))
    await closed()
    expect(screen.getByText('Limite salvo.')).toBeTruthy()
    const failure = plain((await screen.findByRole('alert')).textContent ?? '')
    expect(failure).toContain('Limite salvo. Não deu para atualizar a tela')
    expect(failure).toContain('Esta é a última versão de dezembro que chegou.')
    const again = screen.getByRole('button', { name: 'Tentar de novo' })
    await waitFor(() => expect(document.activeElement).toBe(again))
    await context.user.click(again)
    await row('Alimentação, restam R$ 187,60, gasto de R$ 712,40 de R$ 900,00')
    expect(context.writes()).toHaveLength(1)
  })

  it('não rouba o foco de quem foi para outro controle durante a releitura', async () => {
    const context = setup()
    await edit(context, '90000')
    let resolve: (reply: Response) => void = () => {}
    context.next.read.push(new Promise(done => (resolve = done)))
    await context.user.click(press('Salvar limite'))
    await closed()
    const other = screen.getByRole('button', { name: 'Mês anterior' })
    act(() => other.focus())
    resolve(json(200, { month, limits }))
    await row(food)
    expect(document.activeElement).toBe(other)
  })

  it.each(['desmontar', 'encerrar a sessão'])('%s durante o envio não relê nem anuncia', async way => {
    const context = setup()
    const release = hold(context)
    await edit(context, '90000')
    await context.user.click(press('Salvar limite'))
    if (way === 'desmontar') context.unmount()
    else act(() => context.lifetime.abort())
    expect(context.writes()[0]?.init.signal?.aborted).toBe(true)
    await release()
    expect(screen.queryByText('Limite salvo.')).toBeNull()
    expect(context.reads()).toHaveLength(1)
    expect(context.expire).not.toHaveBeenCalled()
  })
})
