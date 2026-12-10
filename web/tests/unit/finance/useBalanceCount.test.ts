import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FinanceView } from '../../../src/finance/shell/FinanceShell'
import { money } from '../../../src/finance/model/money'
import { useBalanceCount } from '../../../src/finance/useBalanceCount'
import { monthly } from '../support/fixtures'
import { media } from '../setup'

type Display = Parameters<typeof useBalanceCount>[0]['display']

const display = (balanceCents: number, category: '' | 'expense-food' = ''): Display => {
  const data = monthly([])
  return {
    query: { month: data.month, category, revision: 0 },
    data: { ...data, totals: { incomeCents: Math.max(balanceCents, 0), expenseCents: 0, balanceCents } },
  }
}

let frames: FrameRequestCallback[] = []
const runFrame = (time: number) => {
  const pending = frames
  frames = []
  pending.forEach(frame => frame(time))
}

function setup(initial: { display: Display; failed?: boolean; view?: FinanceView }) {
  const surface = document.createElement('div')
  surface.className = 'balance-surface'
  const visual = document.createElement('span')
  surface.append(visual)
  const visualRef = { current: visual }
  const hook = renderHook(
    (props: { display: Display; failed: boolean; view: FinanceView }) => useBalanceCount({ ...props, visualRef }),
    { initialProps: { failed: false, view: 'wallet' as FinanceView, ...initial } },
  )
  return { hook, visual, surface }
}

describe('useBalanceCount', () => {
  beforeEach(() => {
    frames = []
    media.matches = new Set(['(prefers-reduced-motion: no-preference)'])
    vi.spyOn(performance, 'now').mockReturnValue(0)
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  it('ao entrar na Carteira, conta do zero até o saldo confirmado', () => {
    const first = display(5000)
    const { hook, visual, surface } = setup({ display: first })
    expect(visual.textContent).toBe(money(0))
    expect(visual.dataset.counting).toBe('true')
    expect(surface.dataset.balanceTone).toBe('zero')
    expect(hook.result.current.current).toBe(first)

    runFrame(150)
    expect(visual.textContent).not.toBe(money(0))
    expect(surface.dataset.balanceTone).toBeUndefined()
    runFrame(10000)
    expect(visual.textContent).toBe(money(5000))
    expect(visual.dataset.counting).toBeUndefined()
  })

  it('no mesmo recorte, conta a partir do saldo anterior', () => {
    const { hook, visual } = setup({ display: display(5000) })
    runFrame(10000)
    hook.rerender({ display: display(7000), failed: false, view: 'wallet' })
    expect(visual.textContent).toBe(money(5000))
    runFrame(10000)
    expect(visual.textContent).toBe(money(7000))
  })

  it('em outro recorte, não conta: o valor aparece direto', () => {
    const { hook } = setup({ display: display(5000) })
    runFrame(10000)
    const other = display(100, 'expense-food')
    hook.rerender({ display: other, failed: false, view: 'wallet' })
    expect(frames).toHaveLength(0)
    expect(hook.result.current.current).not.toBe(other)
  })

  it('variação de até 10 centavos avança de um em um', () => {
    const { hook, visual } = setup({ display: display(3590) })
    runFrame(10000)
    hook.rerender({ display: display(3600), failed: false, view: 'wallet' })
    const seen = [visual.textContent]
    for (let time = 30; time < 300; time += 30) {
      runFrame(time)
      seen.push(visual.textContent)
    }
    expect(seen.slice(0, 3)).toEqual([money(3590), money(3591), money(3592)])
  })

  it('marca a travessia de sinal entre negativo e positivo', () => {
    const { hook, surface } = setup({ display: display(-500) })
    runFrame(10000)
    hook.rerender({ display: display(500), failed: false, view: 'wallet' })
    expect(surface.dataset.balanceTone).toBe('negative')
    runFrame(500)
    expect(surface.dataset.balanceCrossing).toBe('negative')
  })

  it('com movimento reduzido, falha ou fora das áreas de saldo, não anima', () => {
    media.matches = new Set(['(prefers-reduced-motion: reduce)'])
    const reduced = setup({ display: display(5000) })
    expect(reduced.visual.textContent).toBe('')
    media.matches = new Set()
    expect(setup({ display: display(5000), failed: true }).visual.textContent).toBe('')
    expect(setup({ display: display(5000), view: 'transactions' }).visual.textContent).toBe('')
    expect(frames).toHaveLength(0)
  })

  it('interrompida por um novo resultado, a contagem seguinte não reanima', () => {
    const { hook, visual } = setup({ display: display(5000) })
    hook.rerender({ display: display(6000), failed: false, view: 'wallet' })
    expect(visual.textContent).toBe(money(5000))
    expect(visual.dataset.counting).toBeUndefined()
  })
})
