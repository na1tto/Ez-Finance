import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccessScreen } from '../../../src/auth/AccessScreen'
import { CallbackScreen } from '../../../src/auth/CallbackScreen'
import { useAccessMode } from '../../../src/auth/useAccessMode'
import type { AuthResult } from '../../../src/auth/useSession'

const strong = 'Senha#123'

function renderAccess(signup: boolean, overrides: Partial<Parameters<typeof AccessScreen>[0]> = {}) {
  window.history.replaceState(null, '', signup ? '/?acesso=cadastro' : '/')
  const props = {
    signup,
    onSwitch: vi.fn(),
    signIn: vi.fn(() => Promise.resolve('')),
    signUp: vi.fn((): Promise<AuthResult> => Promise.resolve({ kind: 'verified' })),
    message: '',
    ...overrides,
  }
  render(<AccessScreen {...props} />)
  return props
}

function AccessSwitch() {
  const { signup, switchTo } = useAccessMode()
  return (
    <AccessScreen
      key={String(signup)}
      signup={signup}
      onSwitch={switchTo}
      signIn={() => Promise.resolve('')}
      signUp={() => Promise.resolve({ kind: 'verified' })}
      message=""
    />
  )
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

const checklist = () =>
  Array.from(screen.getByRole('list', { name: 'Requisitos da senha' }).children, item => item.textContent)

describe('AccessScreen: cadastro', () => {
  beforeEach(() => window.history.replaceState(null, '', '/?acesso=cadastro'))

  it('orienta a senha fraca e a confirmação diferente antes de enviar', async () => {
    const user = userEvent.setup()
    const props = renderAccess(true)
    await user.type(screen.getByLabelText('Senha'), 'fraca')
    expect(checklist()).toEqual([
      '8 ou mais caracteres: pendente',
      'Letra maiúscula: pendente',
      'Letra minúscula: atendido',
      'Número: pendente',
      'Símbolo, como ! @ #: pendente',
    ])
    expect(screen.getByText('1 de 5 requisitos da senha atendidos.')).toBeTruthy()
    expect(screen.getByLabelText('Senha').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('button', { name: 'Criar conta' })).toHaveProperty('disabled', true)
    await user.clear(screen.getByLabelText('Senha'))
    await user.type(screen.getByLabelText('Senha'), strong)
    expect(checklist().every(item => item?.endsWith(': atendido'))).toBe(true)
    await user.type(screen.getByLabelText('Confirme a senha'), 'Outra#123')
    expect(screen.getByText('As senhas não coincidem.')).toBeTruthy()
    expect(props.signUp).not.toHaveBeenCalled()
  })

  it('cada requisito é marcado por conta própria e a lista descreve o campo', async () => {
    const user = userEvent.setup()
    renderAccess(true)
    const input = screen.getByLabelText('Senha')
    const list = screen.getByRole('list', { name: 'Requisitos da senha' })
    expect(input.getAttribute('aria-describedby')).toBe(list.id)
    for (const [value, met] of [
      ['        ', '8 ou mais caracteres'],
      ['A', 'Letra maiúscula'],
      ['a', 'Letra minúscula'],
      ['7', 'Número'],
      ['~', 'Símbolo, como ! @ #'],
    ] as const) {
      await user.clear(input)
      await user.type(input, value)
      expect(checklist().filter(item => item?.endsWith(': atendido'))).toEqual([`${met}: atendido`])
    }
    // Símbolo fora da lista aceita pelo Supabase não conta.
    await user.clear(input)
    await user.type(input, '§')
    expect(checklist().some(item => item?.endsWith(': atendido'))).toBe(false)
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

describe('troca entre entrar e criar conta', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  it('muda a tela e a URL sem recarregar, foca o título e volta pelo histórico', async () => {
    const user = userEvent.setup()
    render(<AccessSwitch />)
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.click(screen.getByRole('link', { name: 'Criar conta' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Crie sua conta' }))
    expect(window.location.search).toBe('?acesso=cadastro')
    // A senha digitada na entrada não passa para o cadastro.
    expect(screen.getByLabelText('Senha')).toHaveProperty('value', '')
    window.history.back()
    expect(await screen.findByRole('heading', { name: 'Entre na sua conta' })).toBeTruthy()
    expect(window.location.search).toBe('')
  })

  it('anima com View Transitions só quando o movimento é permitido', async () => {
    const user = userEvent.setup()
    const start = vi.fn((update: () => void) => {
      update()
      return { ready: Promise.resolve() }
    })
    const media = vi.fn(() => ({ matches: true }))
    vi.stubGlobal('matchMedia', media)
    Object.assign(document, { startViewTransition: start })
    try {
      render(<AccessSwitch />)
      await user.click(screen.getByRole('link', { name: 'Criar conta' }))
      expect(start).toHaveBeenCalledTimes(1)
      media.mockReturnValue({ matches: false })
      await user.click(screen.getByRole('link', { name: 'Entrar' }))
      expect(start).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('heading', { name: 'Entre na sua conta' })).toBeTruthy()
    } finally {
      Reflect.deleteProperty(document, 'startViewTransition')
      vi.unstubAllGlobals()
    }
  })

  it('não troca de tela enquanto a entrada está em andamento', async () => {
    const user = userEvent.setup()
    const props = renderAccess(false, { signIn: vi.fn(() => new Promise<string>(() => undefined)) })
    await user.type(screen.getByLabelText('Email'), 'pessoa@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await user.click(screen.getByRole('link', { name: 'Criar conta' }))
    expect(props.onSwitch).not.toHaveBeenCalled()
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

  it.each([
    ['no fragmento', '/auth/callback#token_hash=frag&type=email', 'frag'],
    ['na query (formato antigo)', '/auth/callback?token_hash=antigo&type=email', 'antigo'],
    [
      'nos dois, valendo o fragmento',
      '/auth/callback?token_hash=antigo&type=recovery#token_hash=frag&type=email',
      'frag',
    ],
  ])('lê o token %s e limpa a URL', async (_case, url, expected) => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', url)
    const verify = vi.fn(() => Promise.resolve<AuthResult>({ kind: 'verified' }))
    render(<CallbackScreen verify={verify} message="" />)
    expect(window.location.search + window.location.hash).toBe('')
    await user.click(screen.getByRole('button', { name: 'Confirmar e-mail' }))
    expect(verify).toHaveBeenCalledWith(expected, 'email')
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
