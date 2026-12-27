import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ImportFooter } from '../../../../src/finance/import/ImportFooter'
import { period, shortFileName } from '../../../../src/finance/import/importText'
import { StatementImport } from '../../../../src/finance/import/StatementImport'
import type { PreviewRow, useStatementImport } from '../../../../src/finance/import/useStatementImport'

type Importer = ReturnType<typeof useStatementImport>

const row = (patch: Partial<PreviewRow> & Pick<PreviewRow, 'id' | 'description'>): PreviewRow => ({
  kind: 'expense',
  amountCents: 1000,
  occurredOn: '2026-12-01',
  categoryId: 'expense-other',
  selected: true,
  existing: false,
  repeated: false,
  ...patch,
})

const rows: PreviewRow[] = [
  row({ id: 'a', description: 'Padaria', amountCents: 1250 }),
  row({
    id: 'b',
    description: 'Salário',
    kind: 'income',
    amountCents: 500000,
    occurredOn: '2026-12-05',
    categoryId: 'income-other',
  }),
  row({ id: 'c', description: 'Mercado', selected: false, existing: true, occurredOn: '2026-12-02' }),
  row({ id: 'd', description: 'Compra futura', selected: false, blocked: 'future', occurredOn: '2026-12-20' }),
]

function importerOf(patch: Partial<Importer> = {}): Importer {
  return {
    mode: 'import',
    setMode: vi.fn(),
    phase: 'preview',
    rows,
    fileName: 'extrato.ofx',
    account: { bankId: '0033', accountId: '01002345-6' },
    error: null,
    progress: { done: 0, total: 2 },
    selectedCount: 2,
    guarded: true,
    saving: false,
    chooseFile: vi.fn(),
    toggle: vi.fn(),
    setCategory: vi.fn(),
    confirm: vi.fn(),
    finish: vi.fn(),
    reset: vi.fn(),
    discard: vi.fn(),
    created: 0,
    ...patch,
  }
}

// O meio do painel e o rodapé, como o editor os monta.
const panel = (importer: Importer) => (
  <>
    <StatementImport importer={importer} titleRef={{ current: null }} />
    <ImportFooter importer={importer} action="" />
  </>
)
const empty: Partial<Importer> = { phase: 'idle', rows: [], account: null, fileName: '' }
const group = (name: string) => screen.getByRole('region', { name })
const checkbox = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name })

describe('StatementImport', () => {
  it('separa o que entra do que fica de fora, com contagem, motivo em texto e categorias do tipo', () => {
    render(panel(importerOf()))

    expect(screen.getByText(/^extrato\.ofx, de 1 a 20 de dezembro/)).toBeTruthy()
    expect(screen.getByText('Conta 0033 · ••••45-6')).toBeTruthy()

    const ready = within(group('Para importar 2')).getAllByRole('listitem')
    expect(ready).toHaveLength(2)
    expect(within(ready[0] as HTMLElement).getByText(/^-R\$\s12,50$/)).toBeTruthy()
    expect(within(ready[1] as HTMLElement).getByText(/^\+R\$\s5\.000,00$/)).toBeTruthy()
    expect(within(ready[1] as HTMLElement).getByText(/^5 dez/)).toBeTruthy()

    const out = group('Ficam de fora 2')
    const left = within(out).getAllByRole('listitem')
    expect(within(left[0] as HTMLElement).getByText('já importado')).toBeTruthy()
    expect(within(left[1] as HTMLElement).getByText('data futura')).toBeTruthy()
    expect(within(out).queryByRole('checkbox')).toBeNull()
    expect(within(out).queryByRole('combobox')).toBeNull()

    const expenseOptions = within(screen.getByLabelText('Categoria de Padaria')).getAllByRole('option')
    expect(expenseOptions.map(option => option.textContent)).toContain('Alimentação')
    expect(expenseOptions.map(option => option.textContent)).not.toContain('Salário')
    const incomeOptions = within(screen.getByLabelText('Categoria de Salário')).getAllByRole('option')
    expect(incomeOptions.map(option => option.textContent)).toContain('Salário')
  })

  it('alterna seleção e categoria', async () => {
    const importer = importerOf()
    render(panel(importer))

    await userEvent.click(checkbox('Padaria'))
    expect(importer.toggle).toHaveBeenCalledWith('a')
    await userEvent.selectOptions(screen.getByLabelText('Categoria de Padaria'), 'expense-food')
    expect(importer.setCategory).toHaveBeenCalledWith('a', 'expense-food')
  })

  it.each<[string, Partial<Importer>]>([
    ['Escolha o arquivo do extrato', empty],
    ['Trocar arquivo', {}],
  ])('envia o arquivo escolhido em "%s"', async (label, patch) => {
    const importer = importerOf(patch)
    render(panel(importer))

    const input = screen.getByLabelText(label)
    expect(input.getAttribute('accept')).toBe('.ofx')
    const file = new File(['x'], 'extrato.ofx')
    await userEvent.upload(input, file)
    expect(importer.chooseFile).toHaveBeenCalledWith(file)
  })

  it('o erro do arquivo entra no lugar de "Formato OFX" e descreve a entrada', () => {
    const { rerender } = render(panel(importerOf(empty)))
    const help = screen.getByText('Formato OFX')

    rerender(panel(importerOf({ ...empty, error: 'O arquivo passa de 2 MB.' })))
    expect(screen.queryByText('Formato OFX')).toBeNull()
    expect(help.contains(within(help).getByRole('alert'))).toBe(true)
    const input = screen.getByLabelText('Escolha o arquivo do extrato')
    expect(input.getAttribute('aria-describedby')).toContain(help.id)
    expect(input.getAttribute('aria-invalid')).toBe('true')
  })

  it('arquivo recusado depois da conferência devolve o foco à escolha', () => {
    const { rerender } = render(panel(importerOf({ ...empty, phase: 'reading', fileName: 'extrato.ofx' })))
    rerender(panel(importerOf({ ...empty, error: 'Não foi possível conferir.' })))
    expect(document.activeElement).toBe(screen.getByLabelText('Escolha o arquivo do extrato'))
  })

  it('rótulo do botão segue a seleção e o progresso', () => {
    const { rerender } = render(panel(importerOf({ selectedCount: 1 })))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Importar 1 lançamento' }).disabled).toBe(false)

    rerender(panel(importerOf({ selectedCount: 0 })))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Marque ao menos um' }).disabled).toBe(true)

    rerender(panel(importerOf({ phase: 'saving', saving: true, progress: { done: 1, total: 4 } })))
    const sending = screen.getByRole<HTMLButtonElement>('button', { name: 'Importando 1 de 4' })
    expect(sending.disabled).toBe(true)
    expect(sending.querySelector<HTMLElement>('[data-import-progress]')?.style.width).toBe('25%')
    expect(checkbox('Padaria').disabled).toBe(true)
  })

  it('chama confirm ao importar', async () => {
    const importer = importerOf()
    render(panel(importer))
    await userEvent.click(screen.getByRole('button', { name: 'Importar 2 lançamentos' }))
    expect(importer.confirm).toHaveBeenCalledTimes(1)
  })

  it('mostra erro e "Tentar de novo"', async () => {
    const importer = importerOf({ error: '1 entrou, 1 não. Tente de novo: não duplica.' })
    render(panel(importer))

    expect(screen.getByRole('alert').textContent).toBe('1 entrou, 1 não. Tente de novo: não duplica.')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(importer.confirm).toHaveBeenCalledTimes(1)
  })

  it('avisa a conferência em andamento com o nome do arquivo', () => {
    render(
      <StatementImport
        importer={importerOf({ ...empty, phase: 'reading', fileName: 'dezembro.ofx' })}
        titleRef={{ current: null }}
      />,
    )
    const status = screen.getByRole('status').textContent
    expect(status).toContain('dezembro.ofx')
    expect(status).toContain('Conferindo o que você já importou…')
    expect(screen.queryByLabelText('Escolha o arquivo do extrato')).toBeNull()
  })

  it('na revisão, mostra as falhas e conclui', async () => {
    const reviewed = [
      row({ id: 'a', description: 'Padaria', selected: true, outcome: 'created' }),
      row({ id: 'b', description: 'Mercado', selected: true, outcome: 'failed' }),
    ]
    const importer = importerOf({ phase: 'review', rows: reviewed, selectedCount: 0 })
    render(panel(importer))

    expect(within(group('Resultado 2')).getByText('não importado')).toBeTruthy()
    expect(screen.getByText('1 lançamento não foi importado.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    expect(importer.finish).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('Trocar arquivo')).toBeNull()
  })

  it('a repetida no extrato fica de fora com motivo próprio', () => {
    const repeated = [
      row({ id: 'x', description: 'Café' }),
      row({ id: 'x', description: 'Café de novo', selected: false, repeated: true }),
    ]
    render(panel(importerOf({ rows: repeated, selectedCount: 1 })))
    expect(group('Para importar 1')).toBeTruthy()
    expect(within(group('Ficam de fora 1')).getByText('repetido no extrato')).toBeTruthy()
    expect(screen.queryByText('já importado')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Café de novo' })).toBeNull()
  })

  it('só diz que tudo já está no app quando nada ficou de fora por outro motivo', () => {
    const existing = row({ id: 'c', description: 'Mercado', selected: false, existing: true })
    const future = row({ id: 'd', description: 'Futura', selected: false, blocked: 'future' })
    const { rerender } = render(panel(importerOf({ rows: [existing], selectedCount: 0 })))
    expect(screen.getByText('Tudo deste extrato já está no Ez Finance.')).toBeTruthy()

    rerender(panel(importerOf({ rows: [existing, future], selectedCount: 0 })))
    expect(screen.queryByText('Tudo deste extrato já está no Ez Finance.')).toBeNull()
    expect(screen.getByText('Nada novo para importar neste extrato.')).toBeTruthy()
  })

  it('valor e data que não deu para ler não aparecem como dado', () => {
    const unread = [
      row({ id: 'a', description: 'Sem valor', selected: false, blocked: 'amount', amountCents: 0 }),
      row({ id: 'b', description: 'Sem data', selected: false, blocked: 'date', occurredOn: '' }),
    ]
    render(panel(importerOf({ rows: unread, selectedCount: 0 })))
    const [amount, date] = within(group('Ficam de fora 2')).getAllByRole('listitem')
    expect(amount?.textContent).not.toContain('R$')
    expect(amount?.textContent).toContain('valor inválido')
    expect(date?.querySelector('time')).toBeNull()
    expect(date?.textContent).toContain('data inválida')
  })

  it('não repete a chave de linhas com o mesmo FITID', () => {
    const duplicated = [row({ id: 'x', description: 'Café' }), row({ id: 'x', description: 'Café', existing: true })]
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      render(panel(importerOf({ rows: duplicated })))
      expect(error).not.toHaveBeenCalled()
      expect(screen.getAllByRole('listitem')).toHaveLength(2)
    } finally {
      error.mockRestore()
    }
  })

  it('mantém a seleção visível, desabilitada, durante a gravação e a revisão', () => {
    const { rerender } = render(panel(importerOf({ phase: 'saving', saving: true })))
    expect([checkbox('Padaria').checked, checkbox('Padaria').disabled]).toEqual([true, true])
    expect([checkbox('Salário').checked, checkbox('Salário').disabled]).toEqual([true, true])

    const reviewed = [
      row({ id: 'a', description: 'Padaria', outcome: 'created' }),
      row({ id: 'b', description: 'Pão', outcome: 'failed' }),
      row({ id: 'e', description: 'Feira', selected: false }),
    ]
    rerender(panel(importerOf({ phase: 'review', rows: reviewed, selectedCount: 0 })))
    expect([checkbox('Padaria').checked, checkbox('Pão').checked, checkbox('Feira').checked]).toEqual([
      true,
      true,
      false,
    ])
    expect(checkbox('Pão').disabled).toBe(true)
  })
})

describe('textos da importação', () => {
  const between = (...days: string[]) =>
    period(
      days.map((occurredOn, index) => row({ id: String(index), description: 'x', occurredOn })),
      '2026-12-27',
    )

  it('período no mesmo mês, entre meses, entre anos e de um dia só', () => {
    expect(between('2026-12-30', '2026-12-11')).toBe('de 11 a 30 de dezembro')
    expect(between('2025-12-01', '2025-12-09')).toBe('de 1 a 9 de dezembro de 2025')
    expect(between('2026-11-28', '2026-12-03')).toBe('de 28 nov a 3 dez')
    expect(between('2025-12-28', '2026-01-03')).toBe('de 28 dez 2025 a 3 jan')
    expect(between('2026-12-11')).toBe('11 dez')
    expect(between()).toBe('')
  })

  it('encurta só o nome longo, guardando o começo e o fim', () => {
    expect(shortFileName('extrato.ofx')).toBe('extrato.ofx')
    const short = shortFileName(`extrato-${'x'.repeat(200)}-dezembro.ofx`)
    expect(short.length).toBeLessThan(41)
    expect(short).toMatch(/^extrato-.+…dezembro\.ofx$/)
  })
})
