import { render, screen, waitFor, within } from '@testing-library/react'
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
    await user.type(screen.getByLabelText('E-mail'), 'pessoa@exemplo.test')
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
    await user.type(screen.getByLabelText('E-mail'), 'pessoa@exemplo.test')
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
    await user.type(screen.getByLabelText('E-mail'), 'pessoa@exemplo.test')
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

  it('marca os requisitos enquanto a pessoa digita, sem acusar erro antes do envio', async () => {
    const user = userEvent.setup()
    renderAccess(true)
    await user.type(screen.getByLabelText('Senha'), 'fraca')
    expect(checklist()).toEqual([
      '8 caracteres: pendente',
      'Maiúscula: pendente',
      'Minúscula: atendido',
      'Número: pendente',
      'Símbolo: pendente',
      'Senhas iguais: pendente',
    ])
    expect(screen.getByText('1 de 6 requisitos da senha atendidos.')).toBeTruthy()
    expect(screen.getByLabelText('Senha').getAttribute('aria-invalid')).toBeNull()
    await user.clear(screen.getByLabelText('Senha'))
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), 'Outra#123')
    expect(checklist().filter(item => item?.endsWith(': pendente'))).toEqual(['Senhas iguais: pendente'])
    await user.clear(screen.getByLabelText('Confirme a senha'))
    await user.type(screen.getByLabelText('Confirme a senha'), strong)
    expect(checklist().every(item => item?.endsWith(': atendido'))).toBe(true)
  })

  it.each([
    {
      case: 'tudo vazio',
      typed: ['', '', ''],
      alert: 'Falta: e-mail válido, 8 caracteres, maiúscula, minúscula, número, símbolo, senhas iguais.',
      focus: 'E-mail',
      invalid: ['E-mail', 'Senha', 'Confirme a senha'],
    },
    {
      case: 'e-mail incompleto',
      typed: ['pessoa', strong, strong],
      alert: 'Falta: e-mail válido.',
      focus: 'E-mail',
      invalid: ['E-mail'],
    },
    {
      case: 'senha fraca',
      typed: ['nova@exemplo.test', 'fraca', 'fraca'],
      alert: 'Falta: 8 caracteres, maiúscula, número, símbolo.',
      focus: 'Senha',
      invalid: ['Senha'],
    },
    {
      case: 'confirmação diferente',
      typed: ['nova@exemplo.test', strong, 'Outra#123'],
      alert: 'Falta: senhas iguais.',
      focus: 'Confirme a senha',
      invalid: ['Confirme a senha'],
    },
  ])('com $case, não envia, diz o que falta e foca o campo a corrigir', async ({ typed, alert, focus, invalid }) => {
    const user = userEvent.setup()
    const props = renderAccess(true)
    const labels = ['E-mail', 'Senha', 'Confirme a senha']
    for (const [index, name] of labels.entries())
      if (typed[index]) await user.type(screen.getByLabelText(name), typed[index])
    const submit = screen.getByRole('button', { name: 'Criar conta' })
    expect(submit).toHaveProperty('disabled', false)
    await user.click(submit)
    expect(props.signUp).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe(alert)
    expect(document.activeElement).toBe(screen.getByLabelText(focus))
    expect(labels.filter(name => screen.getByLabelText(name).getAttribute('aria-invalid') === 'true')).toEqual(invalid)
    // Só o que falta fica em vermelho.
    const red = Array.from(screen.getByRole('list', { name: 'Requisitos da senha' }).children)
      .filter(item => item.className.includes('--text-danger'))
      .map(item => item.textContent)
    expect(red).toEqual(checklist().filter(item => item?.endsWith(': pendente')))
    expect(screen.queryByText('Informe um e-mail válido.') !== null).toBe(invalid.includes('E-mail'))
  })

  it('corrigir o que faltava tira os avisos e libera o envio', async () => {
    const user = userEvent.setup()
    const props = renderAccess(true)
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    const first = screen.getByRole('alert')
    // Insistir sem corrigir repete o alerta: um elemento novo volta a ser lido.
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(screen.getByRole('alert')).not.toBe(first)
    await user.type(screen.getByLabelText('E-mail'), 'nova@exemplo.test')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText('Informe um e-mail válido.')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(props.signUp).toHaveBeenCalledExactlyOnceWith('nova@exemplo.test', strong)
  })

  it('cada requisito é marcado por conta própria e a lista descreve o campo', async () => {
    const user = userEvent.setup()
    renderAccess(true)
    const input = screen.getByLabelText('Senha')
    const list = screen.getByRole('list', { name: 'Requisitos da senha' })
    expect(input.getAttribute('aria-describedby')).toBe(list.id)
    for (const [value, met] of [
      ['        ', '8 caracteres'],
      ['A', 'Maiúscula'],
      ['a', 'Minúscula'],
      ['7', 'Número'],
      ['~', 'Símbolo'],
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
    await user.type(screen.getByLabelText('E-mail'), ' nova@exemplo.test ')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(props.signUp).toHaveBeenCalledWith('nova@exemplo.test', strong)
    expect(await screen.findByRole('heading', { name: 'Verifique seu e-mail' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('para nova@exemplo.test')
    // O formulário continua atrás do aviso só para manter a altura do cartão: fora do foco e da leitura.
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Verifique seu e-mail' }))
    expect(document.querySelector('.auth-access')?.hasAttribute('inert')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Criar conta' })).toBeNull()
  })

  it('resposta neutra não revela se o e-mail já existe', async () => {
    const user = userEvent.setup()
    renderAccess(true, { signUp: vi.fn(() => Promise.resolve<AuthResult>({ kind: 'verified', neutral: true })) })
    await user.type(screen.getByLabelText('E-mail'), 'existente@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe(
      'Se os dados corresponderem a um cadastro elegível, você receberá instruções para continuar.',
    )
    expect(status.textContent).not.toContain('existente@exemplo.test')
  })

  it('mostra o erro do cadastro no lugar dos requisitos, que voltam quando a pessoa digita', async () => {
    const user = userEvent.setup()
    renderAccess(true, { signUp: vi.fn(() => Promise.resolve<AuthResult>({ kind: 'error', message: 'Falhou.' })) })
    await user.type(screen.getByLabelText('E-mail'), 'nova@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.type(screen.getByLabelText('Confirme a senha'), strong)
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Falhou.')
    expect(screen.queryByRole('list', { name: 'Requisitos da senha' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Vamos começar' })).toBeTruthy()
    await user.type(screen.getByLabelText('E-mail'), 'x')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(checklist()).toHaveLength(6)
  })
})

describe('mostrar a senha', () => {
  const types = (...labels: string[]) => labels.map(name => screen.getByLabelText<HTMLInputElement>(name).type)

  it('ao entrar, alterna o campo e volta a ocultar no envio', async () => {
    const user = userEvent.setup()
    renderAccess(false, { signIn: vi.fn(() => Promise.resolve('Não foi possível entrar.')) })
    await user.type(screen.getByLabelText('E-mail'), 'pessoa@exemplo.test')
    await user.type(screen.getByLabelText('Senha'), strong)
    const show = screen.getByRole('button', { name: 'Mostrar senha' })
    expect(show.getAttribute('aria-pressed')).toBe('false')
    await user.click(show)
    expect(types('Senha')).toEqual(['text'])
    expect(screen.getByLabelText('Senha')).toHaveProperty('value', strong)
    expect(screen.getByRole('button', { name: 'Ocultar senha' }).getAttribute('aria-pressed')).toBe('true')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByRole('alert')
    expect(types('Senha')).toEqual(['password'])
  })

  it('ao criar conta, um botão vale para os dois campos, e trocar de aba oculta de novo', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/?acesso=cadastro')
    render(<AccessSwitch />)
    await user.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(types('Senha', 'Confirme a senha')).toEqual(['text', 'text'])
    await user.click(screen.getByRole('button', { name: 'Ocultar senha' }))
    expect(types('Senha', 'Confirme a senha')).toEqual(['password', 'password'])
    await user.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    await user.click(screen.getByRole('link', { name: 'Entrar' }))
    expect(types('Senha')).toEqual(['password'])
    await user.click(screen.getByRole('link', { name: 'Criar conta' }))
    expect(types('Senha', 'Confirme a senha')).toEqual(['password', 'password'])
  })
})

describe('troca entre entrar e criar conta', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  it('muda a tela e a URL sem recarregar, foca o título e volta pelo histórico', async () => {
    const user = userEvent.setup()
    render(<AccessSwitch />)
    await user.type(screen.getByLabelText('Senha'), strong)
    await user.click(screen.getByRole('link', { name: 'Criar conta' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Vamos começar' }))
    expect(window.location.search).toBe('?acesso=cadastro')
    // A senha digitada na entrada não passa para o cadastro.
    expect(screen.getByLabelText('Senha')).toHaveProperty('value', '')
    window.history.back()
    expect(await screen.findByRole('heading', { name: 'Bom te ver de novo' })).toBeTruthy()
    expect(window.location.search).toBe('')
  })

  it('as abas são links num grupo com nome, com a atual marcada', async () => {
    const user = userEvent.setup()
    const props = renderAccess(false)
    const tabs = within(screen.getByRole('group', { name: 'Entrar ou criar conta' })).getAllByRole('link')
    expect(tabs.map(tab => [tab.textContent, tab.getAttribute('href'), tab.getAttribute('aria-current')])).toEqual([
      ['Entrar', '/', 'page'],
      ['Criar conta', '/?acesso=cadastro', null],
    ])
    // A aba atual não faz nada; com Ctrl, abrir em outra aba fica com o navegador.
    await user.click(screen.getByRole('link', { name: 'Entrar' }))
    await user.keyboard('{Control>}')
    await user.click(screen.getByRole('link', { name: 'Criar conta' }))
    await user.keyboard('{/Control}')
    expect(props.onSwitch).not.toHaveBeenCalled()
    await user.click(screen.getByRole('link', { name: 'Criar conta' }))
    expect(props.onSwitch).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('só a troca marca a tela para animar; a primeira visita aparece pronta', async () => {
    const user = userEvent.setup()
    render(<AccessSwitch />)
    const animated = () => document.querySelectorAll('.auth-switched').length
    expect(animated()).toBe(0)
    await user.click(screen.getByRole('link', { name: 'Criar conta' }))
    expect(animated()).toBe(1)
    window.history.back()
    await screen.findByRole('heading', { name: 'Bom te ver de novo' })
    expect(animated()).toBe(1)
  })

  it('não troca de tela enquanto a entrada está em andamento', async () => {
    const user = userEvent.setup()
    const props = renderAccess(false, { signIn: vi.fn(() => new Promise<string>(() => undefined)) })
    await user.type(screen.getByLabelText('E-mail'), 'pessoa@exemplo.test')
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
