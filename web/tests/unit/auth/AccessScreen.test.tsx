import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccessScreen } from '../../../src/auth/AccessScreen'
import { CallbackScreen } from '../../../src/auth/CallbackScreen'
import type { AuthResult } from '../../../src/auth/useSession'

const strong = 'Senha#123'

function renderAccess(signup: boolean, overrides: Partial<Parameters<typeof AccessScreen>[0]> = {}) {
  window.history.replaceState(null, '', signup ? '/?acesso=cadastro' : '/')
  const props = {
    signIn: vi.fn(() => Promise.resolve('')),
    signUp: vi.fn((): Promise<AuthResult> => Promise.resolve({ kind: 'verified' })),
    message: '',
    ...overrides,
  }
  render(<AccessScreen {...props} />)
  return props
}

describe('AccessScreen: entrada', () => {
  it('envia email e senha e limpa a senha depois da tentativa', async () => {
    const user = userEvent.setup()
    const props = renderAccess(false, { signIn: vi.fn(() => Promise.resolve('Não foi possível entrar.')) })
    await user.type(screen.getByLabelText('Email'), 'pessoa@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(props.signIn).toHaveBeenCalledWith('pessoa@exemplo.test', strong)
    expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível entrar.')
    expect(screen.getByLabelText<HTMLInputElement>('Senha').value).toBe('')
  })

  it('mostra a mensagem da sessão e trata falha inesperada do serviço', async () => {
    const user = userEvent.setup()
    renderAccess(false, { message: 'Sua sessão expirou.', signIn: vi.fn(() => Promise.reject(new Error('x'))) })
    expect(screen.getByRole('alert').textContent).toBe('Sua sessão expirou.')
    await user.type(screen.getByLabelText('Email'), 'pessoa@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('O serviço de entrada está indisponível. Tente novamente.'),
    )
  })

  it('não envia duas vezes enquanto a primeira tentativa está em andamento', async () => {
    const user = userEvent.setup()
    let finish: (message: string) => void = () => undefined
    const signIn = vi.fn(() => new Promise<string>(resolve => (finish = resolve)))
    renderAccess(false, { signIn })
    await user.type(screen.getByLabelText('Email'), 'pessoa@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(screen.getByRole('button', { name: 'Entrando…' })).toHaveProperty('disabled', true)
    finish('')
    await screen.findByRole('button', { name: 'Entrar' })
    expect(signIn).toHaveBeenCalledOnce()
  })
})

describe('AccessScreen: cadastro', () => {
  beforeEach(() => window.history.replaceState(null, '', '/?acesso=cadastro'))

  it('orienta a senha fraca e a confirmação diferente antes de enviar', async () => {
    const user = userEvent.setup()
    const props = renderAccess(true)
    await user.type(screen.getByLabelText('Senha'), 'fraca')
    expect(screen.getByText('Use 8 ou mais caracteres, com maiúscula, minúscula, número e símbolo.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Criar conta' })).toHaveProperty('disabled', true)
    await user.clear(screen.getByLabelText('Senha'))
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), 'Outra#123')
    expect(screen.getByText('As senhas não coincidem.')).toBeTruthy()
    expect(props.signUp).not.toHaveBeenCalled()
  })

  it('confirma o envio citando o e-mail informado', async () => {
    const user = userEvent.setup()
    const props = renderAccess(true)
    await user.type(screen.getByLabelText('Email'), ' nova@exemplo.test ')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(props.signUp).toHaveBeenCalledWith('nova@exemplo.test', strong)
    expect(await screen.findByRole('heading', { name: 'Verifique seu e-mail' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('para nova@exemplo.test')
  })

  it('resposta neutra não revela se o e-mail já existe', async () => {
    const user = userEvent.setup()
    renderAccess(true, { signUp: vi.fn(() => Promise.resolve<AuthResult>({ kind: 'verified', neutral: true })) })
    await user.type(screen.getByLabelText('Email'), 'existente@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe(
      'Se os dados corresponderem a um cadastro elegível, você receberá instruções para continuar.',
    )
    expect(status.textContent).not.toContain('existente@exemplo.test')
  })

  it('mostra o erro do cadastro e permanece no formulário', async () => {
    const user = userEvent.setup()
    renderAccess(true, { signUp: vi.fn(() => Promise.resolve<AuthResult>({ kind: 'error', message: 'Falhou.' })) })
    await user.type(screen.getByLabelText('Email'), 'nova@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Falhou.')
    expect(screen.getByRole('heading', { name: 'Crie sua conta' })).toBeTruthy()
  })
})

describe('CallbackScreen', () => {
  it('só verifica o link quando a pessoa confirma e remove o token da barra de endereço', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/auth/callback?token_hash=abc&type=email')
    const verify = vi.fn(() => Promise.resolve<AuthResult>({ kind: 'verified' }))
    render(<CallbackScreen verify={verify} message="" />)
    expect(window.location.search).toBe('')
    expect(verify).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Confirmar e-mail' }))
    expect(verify).toHaveBeenCalledWith('abc', 'email')
    expect(await screen.findByRole('heading', { name: 'E-mail confirmado' })).toBeTruthy()
  })

  it('link inválido desabilita a confirmação; erro de verificação aparece como alerta', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/auth/callback?token_hash=abc&type=email')
    render(
      <CallbackScreen
        verify={vi.fn(() => Promise.resolve<AuthResult>({ kind: 'error', message: 'Link expirado.' }))}
        message=""
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Confirmar e-mail' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Link expirado.')

    window.history.replaceState(null, '', '/auth/callback')
    render(<CallbackScreen verify={vi.fn()} message="" />)
    expect(screen.getByText('Link inválido. Solicite um novo e-mail de confirmação.')).toBeTruthy()
  })
})
