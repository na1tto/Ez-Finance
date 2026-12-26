import { render } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import type { Saved } from '../../../src/finance/editor/mutation'
import type { useMonthly } from '../../../src/finance/useMonthly'
import { useReportMotion } from '../../../src/finance/useReportMotion'

type Props = { saved: Saved | null; loading?: boolean; failed?: boolean; view?: string; ids?: string[] }

// Só o que o hook lê da leitura mensal; o resultado muda de identidade a cada leitura.
const results = [{ data: {} }, { data: {} }]
function Report({ saved, loading = false, failed = false, view = 'wallet', ids = ['a', 'b'] }: Props) {
  const display = results[loading ? 0 : 1]
  const monthly = { display, loading, failed } as unknown as ReturnType<typeof useMonthly>
  const report = useReportMotion({
    monthly,
    view,
    showEditor: view === 'wallet',
    saved,
    countedResult: { current: undefined },
  })
  return view === 'wallet' ? (
    <div ref={report}>
      {ids.map(id => (
        <button key={id} type="button">
          <span id={`entry-${id}`}>{id}</span>
        </button>
      ))}
    </div>
  ) : null
}

const highlighted = () => [...document.querySelectorAll('.go-to-target')].map(node => node.textContent)
const saved: Saved = { message: 'Despesa salva.', highlightId: 'b' }

beforeEach(() => {
  document.body.replaceChildren()
})

it('destaca a linha salva quando a releitura confirma, uma vez só', () => {
  const { rerender } = render(<Report saved={null} />)
  expect(highlighted()).toEqual([])
  rerender(<Report saved={saved} loading />)
  expect(highlighted()).toEqual([])
  rerender(<Report saved={saved} />)
  expect(highlighted()).toEqual(['b'])
  // Ir a outra tela e voltar não repete.
  rerender(<Report saved={saved} view="planning" />)
  rerender(<Report saved={saved} />)
  expect(highlighted()).toEqual([])
})

it('com falha de leitura não destaca; depois de recuperar, sim', () => {
  const { rerender } = render(<Report saved={saved} failed />)
  expect(highlighted()).toEqual([])
  rerender(<Report saved={saved} />)
  expect(highlighted()).toEqual(['b'])
})

it('linha fora do recorte ou do relatório não é destacada', () => {
  const outside = document.body.appendChild(document.createElement('button'))
  outside.innerHTML = '<span id="entry-b">b</span>'
  render(<Report saved={saved} ids={['a']} />)
  expect(highlighted()).toEqual([])
})
