import { signupClient } from './client'

export type AuthResult = { kind: 'verified'; neutral?: boolean } | { kind: 'error'; message: string }

// Cadastro local com confirmação por e-mail. A resposta é neutra quando o e-mail já existe,
// e uma sessão devolvida sem confirmação é descartada.
export async function signUpWithConfirmation(email: string, password: string): Promise<AuthResult> {
  if (!signupClient) return { kind: 'error', message: 'O cadastro local não está disponível.' }
  try {
    const { data, error } = await signupClient.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error) {
      if (error.code === 'user_already_exists' || error.code === 'email_exists')
        return { kind: 'verified', neutral: true }
      return {
        kind: 'error',
        message:
          error.code === 'weak_password'
            ? 'A senha não atende aos requisitos configurados. Use 8 ou mais caracteres, com maiúscula, minúscula, número e símbolo.'
            : 'Não foi possível concluir o cadastro. Verifique os dados e tente novamente.',
      }
    }
    if (data.session) {
      await signupClient.auth.signOut({ scope: 'local' })
      return {
        kind: 'error',
        message:
          'O provedor concluiu o cadastro sem exigir confirmação. O acesso foi bloqueado; revise a configuração local de confirmação.',
      }
    }
    return { kind: 'verified', neutral: true }
  } catch {
    return {
      kind: 'error',
      message: 'Não foi possível concluir o cadastro. Verifique sua conexão e tente novamente.',
    }
  }
}
