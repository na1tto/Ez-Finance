import { render } from '@testing-library/react'
import { useLayoutEffect, useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useReloadFocus } from '../../../src/finance/useRetryFocus'

type Step = { query: { month: string; revision: number }; loading: boolean; failed: boolean }

// Tenta de novo no instante em que a falha aparece, antes de rodarem os efeitos daquela tela.
function Impatient({ step, restore }: { step: Step; restore: (failed: boolean) => void }) {
  const button = useRef<HTMLButtonElement>(null)
  const tried = useRef(false)
  const reload = useReloadFocus({ reading: { ...step, reload: () => undefined }, view: 'planning' })
  useLayoutEffect(() => {
    if (!step.failed || tried.current || !button.current) return
    tried.current = true
    reload(button.current, restore)
  })
  return (
    <button ref={button} type="button">
      Tentar de novo
    </button>
  )
}

describe('foco ao tentar de novo', () => {
  it('não se perde quando o clique chega antes dos efeitos da falha', () => {
    const restore = vi.fn()
    const first = { month: '2026-07', revision: 0 }
    const second = { month: '2026-07', revision: 1 }
    const { rerender } = render(<Impatient step={{ query: first, loading: false, failed: true }} restore={restore} />)
    rerender(<Impatient step={{ query: second, loading: true, failed: false }} restore={restore} />)
    expect(restore).not.toHaveBeenCalled()
    rerender(<Impatient step={{ query: second, loading: false, failed: true }} restore={restore} />)
    expect(restore).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('é descartado quando a pessoa troca de mês no meio', () => {
    const restore = vi.fn()
    const first = { month: '2026-07', revision: 0 }
    const { rerender } = render(<Impatient step={{ query: first, loading: false, failed: true }} restore={restore} />)
    const other = { month: '2026-06', revision: 1 }
    rerender(<Impatient step={{ query: other, loading: true, failed: false }} restore={restore} />)
    rerender(<Impatient step={{ query: other, loading: false, failed: false }} restore={restore} />)
    expect(restore).not.toHaveBeenCalled()
  })
})
