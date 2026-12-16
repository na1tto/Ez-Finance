import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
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

describe('StatementImport', () => {
  it('mostra contagens, estados em texto e categorias do tipo', () => {
    render(<StatementImport importer={importerOf()} />)

    expect(screen.getByLabelText('Arquivo OFX').getAttribute('accept')).toBe('.ofx')
    expect(screen.getByText('Conta 0033 · ••••45-6')).toBeTruthy()
    expect(screen.getByText('4 transações · 1 já importada · 1 bloqueada')).toBeTruthy()
    expect(screen.getByText('01/12/2026 – 20/12/2026')).toBeTruthy()

    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    expect(within(items[2] as HTMLElement).getByText('Já importado')).toBeTruthy()
    expect(within(items[3] as HTMLElement).getByText('Data futura')).toBeTruthy()
    expect(within(items[0] as HTMLElement).getByText(/^-R\$\s12,50$/)).toBeTruthy()
    expect(within(items[1] as HTMLElement).getByText(/^R\$\s5\.000,00$/)).toBeTruthy()

    const expenseOptions = within(screen.getByLabelText('Categoria de Padaria')).getAllByRole('option')
    expect(expenseOptions.map(option => option.textContent)).toContain('Alimentação')
    expect(expenseOptions.map(option => option.textContent)).not.toContain('Salário')
    const incomeOptions = within(screen.getByLabelText('Categoria de Salário')).getAllByRole('option')
    expect(incomeOptions.map(option => option.textContent)).toContain('Salário')
    expect(screen.getByRole<HTMLButtonElement>('checkbox', { name: 'Mercado' }).disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('checkbox', { name: 'Compra futura' }).disabled).toBe(true)
  })

  it('alterna seleção e categoria', async () => {
    const importer = importerOf()
    render(<StatementImport importer={importer} />)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Padaria' }))
    expect(importer.toggle).toHaveBeenCalledWith('a')
    await userEvent.selectOptions(screen.getByLabelText('Categoria de Padaria'), 'expense-food')
    expect(importer.setCategory).toHaveBeenCalledWith('a', 'expense-food')
  })

  it('envia o arquivo escolhido', async () => {
    const importer = importerOf({ phase: 'idle', rows: [], account: null })
    render(<StatementImport importer={importer} />)

    const file = new File(['x'], 'extrato.ofx')
    await userEvent.upload(screen.getByLabelText('Arquivo OFX'), file)
    expect(importer.chooseFile).toHaveBeenCalledWith(file)
  })

  it('rótulo do botão segue a seleção e o progresso', () => {
    const { rerender } = render(<StatementImport importer={importerOf({ selectedCount: 1 })} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Importar 1 lançamento' }).disabled).toBe(false)

    rerender(<StatementImport importer={importerOf({ selectedCount: 0 })} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Importar 0 lançamentos' }).disabled).toBe(true)

    rerender(
      <StatementImport importer={importerOf({ phase: 'saving', saving: true, progress: { done: 1, total: 3 } })} />,
    )
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Importando… 1 de 3' }).disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('checkbox', { name: 'Padaria' }).disabled).toBe(true)
  })

  it('chama confirm ao importar', async () => {
    const importer = importerOf()
    render(<StatementImport importer={importer} />)
    await userEvent.click(screen.getByRole('button', { name: 'Importar 2 lançamentos' }))
    expect(importer.confirm).toHaveBeenCalledTimes(1)
  })

  it('mostra erro e "Tentar de novo"', async () => {
    const importer = importerOf({ error: 'A importação parou: 1 de 2 lançamentos foram importados.' })
    render(<StatementImport importer={importer} />)

    expect(screen.getByRole('alert').textContent).toContain('A importação parou')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(importer.confirm).toHaveBeenCalledTimes(1)
  })

  it('avisa a conferência em andamento', () => {
    render(<StatementImport importer={importerOf({ phase: 'reading', rows: [], account: null })} />)
    expect(screen.getByRole('status').textContent).toContain('Conferindo lançamentos já importados…')
  })

  it('na revisão, mostra as falhas e conclui', async () => {
    const reviewed = [
      row({ id: 'a', description: 'Padaria', selected: true, outcome: 'created' }),
      row({ id: 'b', description: 'Mercado', selected: true, outcome: 'failed' }),
    ]
    const importer = importerOf({ phase: 'review', rows: reviewed, selectedCount: 0 })
    render(<StatementImport importer={importer} />)

    expect(screen.getByText('Não importado')).toBeTruthy()
    expect(screen.getByText('1 lançamento não foi importado.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    expect(importer.finish).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('Arquivo OFX')).toBeNull()
  })

  it('mostra a repetida no extrato com estado e contagem próprios', () => {
    const repeated = [
      row({ id: 'x', description: 'Café' }),
      row({ id: 'x', description: 'Café de novo', selected: false, repeated: true }),
    ]
    render(<StatementImport importer={importerOf({ rows: repeated, selectedCount: 1 })} />)
    expect(screen.getByText('2 transações · 0 já importadas · 0 bloqueadas · 1 repetida')).toBeTruthy()
    expect(screen.getByText('Repetida no extrato')).toBeTruthy()
    expect(screen.queryByText('Já importado')).toBeNull()
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Café de novo' }).disabled).toBe(true)
  })

  it('não repete a chave de linhas com o mesmo FITID', () => {
    const duplicated = [row({ id: 'x', description: 'Café' }), row({ id: 'x', description: 'Café', existing: true })]
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      render(<StatementImport importer={importerOf({ rows: duplicated })} />)
      expect(error).not.toHaveBeenCalled()
      expect(screen.getAllByRole('listitem')).toHaveLength(2)
    } finally {
      error.mockRestore()
    }
  })

  it('mantém a seleção visível, desabilitada, durante a gravação e a revisão', () => {
    const checkbox = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name })
    const { rerender } = render(<StatementImport importer={importerOf({ phase: 'saving', saving: true })} />)
    expect([checkbox('Padaria').checked, checkbox('Padaria').disabled]).toEqual([true, true])
    expect([checkbox('Salário').checked, checkbox('Salário').disabled]).toEqual([true, true])
    expect(checkbox('Mercado').checked).toBe(false)

    const reviewed = [
      row({ id: 'a', description: 'Padaria', outcome: 'created' }),
      row({ id: 'b', description: 'Pão', outcome: 'failed' }),
      row({ id: 'e', description: 'Feira', selected: false }),
    ]
    rerender(<StatementImport importer={importerOf({ phase: 'review', rows: reviewed, selectedCount: 0 })} />)
    expect([checkbox('Padaria').checked, checkbox('Pão').checked, checkbox('Feira').checked]).toEqual([
      true,
      true,
      false,
    ])
    expect(checkbox('Pão').disabled).toBe(true)
  })
})
