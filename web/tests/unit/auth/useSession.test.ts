import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Listener = (event: string, session: unknown) => void
const fake = vi.hoisted(() => {
  const listeners: Listener[] = []
  const auth = {
    onAuthStateChange: vi.fn((listener: Listener) => {
      listeners.push(listener)
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }),
    getUser: vi.fn(),
    getSession: vi.fn(),
    signOut: vi.fn(),
    signInWithPassword: vi.fn(),
  }
  const signupAuth = { signUp: vi.fn(), signOut: vi.fn(), verifyOtp: vi.fn() }
  return {
    listeners,
    auth,
    signupAuth,
    emit: (event: string, session: unknown) => listeners.forEach(listener => listener(event, session)),
  }
})

vi.mock('../../../src/auth/client', () => ({
  client: { auth: fake.auth },
  signupClient: { auth: fake.signupAuth },
  storageKey: 'ez-finance-local-auth-v1',
  configurationError: undefined,
}))

const { containing, including } = await import('../support/matchers')
const { useSession } = await import('../../../src/auth/useSession')

const session = (id = 'user-a', token = 'token-a') => ({
  access_token: token,
  user: { id, email: `${id}@exemplo.test` },
})
const user = (id = 'user-a') => ({ data: { user: { id } }, error: null })

function setup() {
  const hook = renderHook(() => useSession())
  return () => hook.result.current
}

beforeEach(() => {
  fake.listeners.length = 0
  localStorage.clear()
  fake.auth.signOut.mockResolvedValue({ error: null })
  fake.auth.getSession.mockResolvedValue({ data: { session: null } })
})

describe('useSession', () => {
  it('sem sessão salva, sai do estado pendente e mostra a entrada', () => {
    const state = setup()
    expect(state().pending).toBe(true)
    act(() => fake.emit('INITIAL_SESSION', null))
    expect(state()).toMatchObject({ pending: false, identity: null, failure: '' })
  })

  it('só libera a identidade depois de confirmar o usuário no Auth', async () => {
    fake.auth.getUser.mockResolvedValue(user())
    const state = setup()
    act(() => fake.emit('SIGNED_IN', session()))
    expect(state()).toMatchObject({ pending: true, identity: null })
    await waitFor(() => expect(state().identity?.session.access_token).toBe('token-a'))
    expect(fake.auth.getUser).toHaveBeenCalledWith('token-a')
    expect(state().identity?.lifetime.signal.aborted).toBe(false)
  })

  it('usuário diferente do da sessão encerra a sessão local', async () => {
    fake.auth.getUser.mockResolvedValue(user('user-b'))
    const state = setup()
    act(() => fake.emit('SIGNED_IN', session()))
    await waitFor(() => expect(state().failure).toBe('Entre novamente para continuar.'))
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(state().identity).toBeNull()
  })

  it.each([
    ['indisponibilidade', { status: 503 }],
    ['limite de requisições', { status: 429 }],
    ['falha de rede', { status: undefined }],
  ])('%s na verificação pede nova tentativa sem sair', async (_case, error) => {
    fake.auth.getUser.mockResolvedValueOnce({ data: { user: null }, error }).mockResolvedValueOnce(user())
    const state = setup()
    act(() => fake.emit('SIGNED_IN', session()))
    await waitFor(() => expect(state().verifyingError).toBe(true))
    expect(state().failure).toBe('Não foi possível verificar a sessão. Tente novamente.')
    expect(fake.auth.signOut).not.toHaveBeenCalled()
    act(() => state().retry())
    await waitFor(() => expect(state().identity).not.toBeNull())
  })

  it('renovação de token mantém o mesmo tempo de vida; troca de usuário encerra o anterior', async () => {
    fake.auth.getUser.mockImplementation((token: string) =>
      Promise.resolve(user(token === 'token-b' ? 'user-b' : 'user-a')),
    )
    const state = setup()
    act(() => fake.emit('SIGNED_IN', session()))
    await waitFor(() => expect(state().identity).not.toBeNull())
    const first = state().identity
    act(() => fake.emit('TOKEN_REFRESHED', session('user-a', 'token-a2')))
    await waitFor(() => expect(state().identity?.session.access_token).toBe('token-a2'))
    expect(state().identity?.lifetime).toBe(first?.lifetime)
    act(() => fake.emit('SIGNED_IN', session('user-b', 'token-b')))
    expect(first?.lifetime.signal.aborted).toBe(true)
    await waitFor(() => expect(state().identity?.session.user.id).toBe('user-b'))
  })

  it('expire só encerra a sessão do token ainda vigente', async () => {
    fake.auth.getUser.mockResolvedValue(user())
    const state = setup()
    act(() => fake.emit('SIGNED_IN', session()))
    await waitFor(() => expect(state().identity).not.toBeNull())
    const lifetime = state().identity?.lifetime
    act(() => state().expire('token-antigo'))
    expect(fake.auth.signOut).not.toHaveBeenCalled()
    act(() => state().expire('token-a'))
    expect(lifetime?.signal.aborted).toBe(true)
    await waitFor(() => expect(state().failure).toBe('Sua sessão expirou. Entre novamente.'))
    expect(localStorage.getItem('ez-finance-local-auth-v1')).toBeNull()
  })

  it('avisa quando a revogação remota não é confirmada', async () => {
    fake.auth.signOut.mockResolvedValue({ error: new Error('offline') })
    const state = setup()
    await act(() => state().signOut('Até logo.'))
    expect(state().failure).toBe('Até logo. A revogação remota não foi confirmada.')
  })

  it.each([
    ['invalid_credentials', 'Não foi possível entrar. Confira o email e a senha da conta de teste.'],
    ['email_not_confirmed', 'Não foi possível entrar. Confira o email e a senha da conta de teste.'],
    ['unexpected_failure', 'O serviço de entrada está indisponível. Tente novamente.'],
  ])('entrada com erro %s mostra mensagem neutra', async (code, message) => {
    fake.auth.signInWithPassword.mockResolvedValue({ error: { code } })
    const state = setup()
    await expect(state().signIn(' pessoa@exemplo.test ', 'Senha#123')).resolves.toBe(message)
    expect(fake.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'pessoa@exemplo.test', password: 'Senha#123' })
  })

  it('entrada aceita devolve mensagem vazia', async () => {
    fake.auth.signInWithPassword.mockResolvedValue({ error: null })
    await expect(setup()().signIn('pessoa@exemplo.test', 'Senha#123')).resolves.toBe('')
  })

  describe('cadastro', () => {
    it('recusa um novo cadastro com uma conta aberta', async () => {
      fake.auth.getUser.mockResolvedValue(user())
      const state = setup()
      act(() => fake.emit('SIGNED_IN', session()))
      await expect(state().signUp('outra@exemplo.test', 'Senha#123')).resolves.toEqual({
        kind: 'error',
        message: 'Saia da conta atual antes de iniciar um novo cadastro.',
      })
      expect(fake.signupAuth.signUp).not.toHaveBeenCalled()
    })

    it.each([
      [
        { data: { session: null }, error: null },
        { kind: 'verified', neutral: true },
      ],
      [
        { data: { session: null }, error: { code: 'email_exists' } },
        { kind: 'verified', neutral: true },
      ],
      [
        { data: { session: null }, error: { code: 'weak_password' } },
        { kind: 'error', message: containing('não atende aos requisitos') },
      ],
      [
        { data: { session: null }, error: { code: 'over_email_send_rate_limit' } },
        { kind: 'error', message: 'Não foi possível concluir o cadastro. Verifique os dados e tente novamente.' },
      ],
    ])('mapeia a resposta do Auth sem revelar se o e-mail existe (%#)', async (response, expected) => {
      fake.signupAuth.signUp.mockResolvedValue(response)
      await expect(setup()().signUp(' nova@exemplo.test ', 'Senha#123')).resolves.toEqual(expected)
      expect(fake.signupAuth.signUp).toHaveBeenCalledWith(including({ email: 'nova@exemplo.test' }))
    })

    it('bloqueia e descarta uma sessão criada sem confirmação de e-mail', async () => {
      fake.signupAuth.signUp.mockResolvedValue({ data: { session: session() }, error: null })
      const outcome = await setup()().signUp('nova@exemplo.test', 'Senha#123')
      expect(outcome).toMatchObject({ kind: 'error', message: containing('sem exigir confirmação') })
      expect(fake.signupAuth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    })

    it('falha de rede vira mensagem de conexão', async () => {
      fake.signupAuth.signUp.mockRejectedValue(new TypeError('offline'))
      await expect(setup()().signUp('nova@exemplo.test', 'Senha#123')).resolves.toMatchObject({
        message: 'Não foi possível concluir o cadastro. Verifique sua conexão e tente novamente.',
      })
    })
  })

  describe('confirmação de e-mail', () => {
    it.each([
      ['tipo inesperado', 'hash', 'recovery'],
      ['sem token', '', 'email'],
    ])('rejeita link com %s sem chamar o Auth', async (_case, hash, type) => {
      await expect(setup()().verify(hash, type)).resolves.toEqual({
        kind: 'error',
        message: 'O link de confirmação é inválido ou expirou.',
      })
      expect(fake.signupAuth.verifyOtp).not.toHaveBeenCalled()
    })

    it('não substitui uma sessão anterior guardada no navegador', async () => {
      localStorage.setItem('ez-finance-local-auth-v1', '{}')
      const outcome = await setup()().verify('hash', 'email')
      expect(outcome).toMatchObject({ kind: 'error', message: containing('sessão anterior') })
      expect(fake.signupAuth.verifyOtp).not.toHaveBeenCalled()
    })

    // Antes a confirmação abria a sessão do dono do link (login CSRF); agora só confirma o endereço.
    it('confirma o e-mail sem abrir sessão e descarta a sessão temporária', async () => {
      fake.signupAuth.verifyOtp.mockResolvedValue({ data: { user: { id: 'user-a' }, session: session() }, error: null })
      fake.signupAuth.signOut.mockResolvedValue({ error: null })
      const state = setup()
      let outcome: unknown
      await act(async () => {
        outcome = await state().verify('hash', 'email')
      })
      expect(outcome).toEqual({ kind: 'verified' })
      expect(fake.signupAuth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'hash', type: 'email' })
      expect(fake.signupAuth.signOut).toHaveBeenCalledWith({ scope: 'local' })
      expect(state().identity).toBeNull()
      expect(localStorage.length).toBe(0)
    })

    it('falha ao encerrar a sessão temporária não desfaz a confirmação', async () => {
      fake.signupAuth.verifyOtp.mockResolvedValue({ data: { user: { id: 'user-a' }, session: session() }, error: null })
      fake.signupAuth.signOut.mockRejectedValue(new TypeError('offline'))
      const state = setup()
      await expect(state().verify('hash', 'email')).resolves.toEqual({ kind: 'verified' })
      expect(state().identity).toBeNull()
    })

    it('link usado ou expirado não confirma', async () => {
      fake.signupAuth.verifyOtp.mockResolvedValue({ data: { user: null, session: null }, error: { status: 403 } })
      const state = setup()
      await expect(state().verify('hash', 'email')).resolves.toMatchObject({
        message: containing('já foi utilizado'),
      })
      expect(state().identity).toBeNull()
    })
  })
})
