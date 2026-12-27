import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useTransactionEditor } from '../../../../src/finance/editor/useTransactionEditor'
import { expense } from '../../support/fixtures'
import { json, lost, stubFetch, type Call } from '../../support/http'

function setup(initial = { guarded: false }) {
  const lifetime = new AbortController()
  const expire = vi.fn()
  const signOut = vi.fn()
  const onSaved = vi.fn()
  const onClose = vi.fn()
  const hook = renderHook(
    ({ guarded }) =>
      useTransactionEditor({ token: 'token-a', lifetime: lifetime.signal, expire, signOut, onSaved, guarded, onClose }),
    { initialProps: initial },
  )
  const editor = () => hook.result.current
  return { lifetime, expire, signOut, onSaved, onClose, editor, rerender: hook.rerender }
}

function fillExpense(editor: () => ReturnType<typeof useTransactionEditor>) {
  act(() => {
    editor().change('description', 'Almoço')
    editor().change('amount', '35,90')
    editor().change('date', '2026-12-01')
    editor().change('category', 'expense-food')
  })
}

async function openForEdit(editor: () => ReturnType<typeof useTransactionEditor>) {
  act(() => editor().choose({ action: 'open', id: expense.id }))
  await waitFor(() => expect(editor().editor.mode).toBe('edit'))
}

const receiptFor = (call: Call | undefined) =>
  json(200, {
    id: expense.id,
    operationId: call?.headers['x-operation-id'],
    method: call?.method,
  })

describe('useTransactionEditor', () => {
  it('valida o rascunho antes de enviar e aponta o campo', () => {
    const { calls } = stubFetch()
    const { editor } = setup()
    act(() => editor().openCreate(document.createElement('button')))
    let invalid: string | undefined
    act(() => {
      invalid = editor().save()
    })
    expect(invalid).toBe('amount')
    expect(editor().error).toBeNull()
    expect(editor().invalid).toEqual({
      amount: 'Informe um valor.',
      description: 'Informe uma descrição.',
      category: 'Escolha uma categoria.',
    })
    act(() => editor().change('amount', '1,00'))
    act(() => editor().changeKind('income'))
    expect(editor().invalid).toEqual({ description: 'Informe uma descrição.' })
    expect(calls).toHaveLength(0)
  })

  it('cria, fecha o editor e avisa quem abriu', async () => {
    const { calls } = stubFetch(call => json(201, { ...(call.body as object), kind: 'expense' }))
    const { editor, onSaved } = setup()
    act(() => editor().openCreate(document.createElement('button')))
    fillExpense(editor)
    expect(editor().dirty).toBe(true)
    act(() => void editor().save())
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(onSaved.mock.calls[0]?.[0]).toMatchObject({ message: 'Despesa salva.' })
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/v1/expenses' })
    // O aviso sai na mesma passada que fecha o editor: o React ainda pode estar aplicando o estado.
    await waitFor(() =>
      expect(editor()).toMatchObject({ visible: false, busy: '', pendingAction: undefined, dirty: false }),
    )
  })

  it('perdida a resposta da criação, repete com o mesmo UUID e corpo, sem gerar outro lançamento', async () => {
    const { calls, push } = stubFetch(lost())
    const { editor, onSaved } = setup()
    act(() => editor().openCreate(document.createElement('button')))
    fillExpense(editor)
    act(() => void editor().save())
    await waitFor(() => expect(editor().pendingAction).toBe('create'))
    expect(editor().error?.message).toContain('Tente novamente com os mesmos dados para não duplicar a despesa')
    expect(onSaved).not.toHaveBeenCalled()

    // Mesmo com o rascunho alterado, a nova tentativa reenvia a intenção original.
    act(() => editor().change('description', 'Outro texto'))
    push(call => json(200, { ...(call.body as object), kind: 'expense' }))
    act(() => void editor().save())
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(calls).toHaveLength(2)
    expect(calls[1]?.body).toEqual(calls[0]?.body)
    expect(calls[0]?.body).toMatchObject({ description: 'Almoço' })
  })

  it('carrega o lançamento para edição e compara o rascunho com ele', async () => {
    stubFetch(json(200, expense))
    const { editor } = setup()
    await openForEdit(editor)
    expect(editor().draft).toMatchObject({ description: 'Almoço', amount: '35,90', category: 'expense-food' })
    expect(editor().dirty).toBe(false)
  })

  it.each([
    [404, true],
    [500, false],
  ])('falha de leitura %i mostra o erro sem tentar gravar', async (status, unavailable) => {
    const { calls } = stubFetch(json(status, {}))
    const { editor } = setup()
    act(() => editor().choose({ action: 'open', id: expense.id }))
    await waitFor(() => expect(editor().editor).toEqual({ mode: 'error', id: expense.id, unavailable }))
    expect(calls.map(call => call.method)).toEqual(['GET'])
  })

  it('401 na leitura expira a sessão do token usado', async () => {
    stubFetch(json(401, {}))
    const { editor, expire } = setup()
    act(() => editor().choose({ action: 'open', id: expense.id }))
    await waitFor(() => expect(expire).toHaveBeenCalledWith('token-a'))
  })

  it('PUT incerto fica pendente; verificar usa GET com a mesma chave e 404 não confirma', async () => {
    const { calls, push } = stubFetch(json(200, expense), lost())
    const { editor, onSaved } = setup()
    await openForEdit(editor)
    act(() => editor().change('amount', '40,00'))
    act(() => void editor().save())
    await waitFor(() => expect(editor().pendingAction).toBe('update'))
    const put = calls[1]
    expect(put).toMatchObject({ method: 'PUT', body: { amountCents: 4000 } })
    expect(editor().error?.message).toBe(
      'Não foi possível confirmar a operação. Verifique o resultado antes de tentar outra alteração.',
    )

    // Com escrita pendente, salvar não reenvia o PUT, e fechar o editor é bloqueado.
    act(() => void editor().save())
    act(() => editor().choose({ action: 'reset' }))
    expect(calls).toHaveLength(2)
    expect(editor().confirmation).toBeNull()

    push(json(404, { code: 'not_found' }))
    act(() => editor().verify())
    await waitFor(() => expect(calls).toHaveLength(3))
    await waitFor(() => expect(editor().busy).toBe(''))
    expect(calls[2]).toMatchObject({ method: 'GET', headers: { 'x-operation-id': put?.headers['x-operation-id'] } })
    expect(editor().pendingAction).toBe('update')
    expect(editor().error?.message).toBe('A operação continua sem confirmação. A consulta não comprovou a alteração.')

    push(json(200, { id: expense.id, operationId: put?.headers['x-operation-id'], method: 'PUT' }))
    act(() => editor().verify())
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(onSaved.mock.calls[0]?.[0]).toMatchObject({ message: 'Lançamento atualizado.', returnId: expense.id })
    expect(calls.filter(call => call.method === 'PUT')).toHaveLength(1)
  })

  it('exclusão pede confirmação e, confirmada, envia DELETE com chave própria', async () => {
    const { calls, push } = stubFetch(json(200, expense))
    const { editor, onSaved } = setup()
    await openForEdit(editor)
    act(() => editor().choose({ action: 'delete' }))
    expect(editor().confirmation).toEqual({ action: 'delete' })
    expect(calls).toHaveLength(1)

    push(call => receiptFor(call))
    act(() => editor().confirm())
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(calls[1]).toMatchObject({ method: 'DELETE', path: `/v1/transactions/${expense.id}` })
    expect(calls[1]?.headers['x-operation-id']).toMatch(/^[0-9a-f-]{36}$/)
    expect(onSaved.mock.calls[0]?.[0]).toMatchObject({ message: 'Lançamento excluído.' })
  })

  it('404 na primeira exclusão descarta a tentativa com aviso, sem pendência', async () => {
    stubFetch(json(200, expense), json(404, { code: 'not_found' }))
    const { editor, onSaved } = setup()
    await openForEdit(editor)
    act(() => editor().choose({ action: 'delete' }))
    act(() => editor().confirm())
    await waitFor(() => expect(editor().error?.message).toBe('Lançamento não encontrado ou indisponível.'))
    expect(editor().pendingAction).toBeUndefined()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('rascunho alterado pede confirmação antes de descartar; limpo, fecha direto', () => {
    stubFetch()
    const { editor } = setup()
    act(() => editor().openCreate(document.createElement('button')))
    act(() => editor().choose({ action: 'reset' }))
    expect(editor().visible).toBe(false)

    act(() => editor().openCreate(document.createElement('button')))
    act(() => editor().change('description', 'x'))
    act(() => editor().choose({ action: 'reset' }))
    expect(editor()).toMatchObject({ visible: true, confirmation: { action: 'reset' } })
    act(() => editor().cancelConfirmation())
    expect(editor()).toMatchObject({ visible: true, confirmation: null, dirty: true })
    act(() => editor().choose({ action: 'reset' }))
    act(() => editor().confirm())
    expect(editor()).toMatchObject({ visible: false, dirty: false })
  })

  it('importação em andamento protege o fechamento e fechar avisa o importador', () => {
    stubFetch()
    const { editor, onClose, rerender } = setup()
    act(() => editor().openCreate(document.createElement('button')))
    rerender({ guarded: true })
    act(() => editor().choose({ action: 'reset' }))
    expect(editor()).toMatchObject({ visible: true, confirmation: { action: 'reset' } })
    expect(onClose).not.toHaveBeenCalled()
    act(() => editor().confirm())
    expect(editor().visible).toBe(false)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('com uma pergunta aberta, salvar não envia nada', () => {
    const { calls } = stubFetch()
    const { editor } = setup()
    act(() => editor().openCreate(document.createElement('button')))
    fillExpense(editor)
    act(() => editor().choose({ action: 'reset' }))
    act(() => void editor().save())
    expect(calls).toHaveLength(0)
    expect(editor().confirmation).toEqual({ action: 'reset' })
  })

  it('closeAfterImport fecha sem pedir confirmação', () => {
    stubFetch()
    const { editor, onClose } = setup({ guarded: true })
    act(() => editor().openCreate(document.createElement('button')))
    act(() => editor().closeAfterImport())
    expect(editor()).toMatchObject({ visible: false, confirmation: null })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('sair com rascunho pede confirmação e só então encerra a sessão', () => {
    stubFetch()
    const { editor, signOut } = setup()
    act(() => editor().choose({ action: 'exit' }))
    expect(signOut).toHaveBeenCalledOnce()
    act(() => editor().openCreate(document.createElement('button')))
    act(() => editor().changeKind('income'))
    expect(editor().draft).toMatchObject({ kind: 'income', category: '' })
    act(() => editor().choose({ action: 'exit' }))
    expect(signOut).toHaveBeenCalledOnce()
    act(() => editor().confirm())
    expect(signOut).toHaveBeenCalledTimes(2)
  })

  it('sessão encerrada ignora novas ações', () => {
    const { calls } = stubFetch()
    const { editor, lifetime } = setup()
    lifetime.abort()
    act(() => editor().openCreate(document.createElement('button')))
    act(() => editor().choose({ action: 'open', id: expense.id }))
    expect(editor().visible).toBe(false)
    expect(calls).toHaveLength(0)
  })
})
