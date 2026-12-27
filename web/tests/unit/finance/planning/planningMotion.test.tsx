import { render } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { buildBudget, type Budget } from '../../../../src/finance/model/budget'
import { PlanningWorkspace } from '../../../../src/finance/planning/PlanningWorkspace'
import { media } from '../../setup'
import { spending } from '../../support/budget'
import { monthly } from '../../support/fixtures'

const month = '2026-12'
let frames: FrameRequestCallback[] = []
const runFrame = (time: number) => {
  const pending = frames
  frames = []
  pending.forEach(frame => frame(time))
}

const limit = (limitCents: number): Budget['limits'] => [{ categoryId: 'expense-food', limitCents }]
const screenOf = (limits?: Budget['limits']) => (
  <PlanningWorkspace
    budget={{
      query: { month, revision: 0, enabled: true },
      view:
        limits &&
        buildBudget(monthly(spending(month, { 'expense-food': 5000 }), month), { month, limits }, '2026-12-22'),
      month: limits && month,
      loading: !limits,
      failed: false,
      stale: false,
      wrote: undefined,
      reload: vi.fn(),
    }}
    openCategory={vi.fn()}
  />
)
const visual = () => document.querySelector<HTMLElement>('[data-budget-total] [aria-hidden]')
const shown = () => visual()?.textContent?.replace(/\s/g, ' ')
const starts = () =>
  [...document.querySelectorAll<SVGElement>('[data-ring-share]')].map(ring =>
    ring.style.getPropertyValue('--ring-from'),
  )

beforeEach(() => {
  frames = []
  media.matches = new Set()
  vi.spyOn(performance, 'now').mockReturnValue(0)
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})

it('ao entrar, valor e anéis partem de zero; depois da releitura, do que estava na tela', () => {
  const { rerender } = render(screenOf(limit(10000)))
  expect(shown()).toBe('R$ 0,00')
  expect(starts()).toEqual(['0 100', '0 100'])
  runFrame(10000)
  expect(shown()).toBe('R$ 50,00')

  rerender(screenOf())
  expect(visual()).toBeNull()
  rerender(screenOf(limit(20000)))
  expect(shown()).toBe('R$ 50,00')
  expect(visual()?.dataset.counting).toBe('true')
  expect(starts()).toEqual(['50 100', '50 100'])
  runFrame(10000)
  expect(shown()).toBe('R$ 150,00')
  expect(visual()?.dataset.counting).toBeUndefined()
})

it('com menos movimento, o valor aparece pronto', () => {
  media.matches = new Set(['(prefers-reduced-motion: reduce)'])
  render(screenOf(limit(10000)))
  expect(shown()).toBe('R$ 50,00')
  expect(frames).toEqual([])
})
