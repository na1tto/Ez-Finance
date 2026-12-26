const passwordSymbols = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~'

// Mesma política do Supabase Auth (`minimum_password_length` e `password_requirements`).
const requirements = [
  { label: '8 caracteres', test: (password: string) => password.length >= 8 },
  { label: 'Maiúscula', test: (password: string) => /[A-Z]/.test(password) },
  { label: 'Minúscula', test: (password: string) => /[a-z]/.test(password) },
  { label: 'Número', test: (password: string) => /\d/.test(password) },
  {
    label: 'Símbolo',
    test: (password: string) => Array.from(passwordSymbols).some(symbol => password.includes(symbol)),
  },
]

// O último item não é da política: confere a confirmação, na mesma lista.
export const passwordChecklist = (password: string, confirmation: string) => [
  ...requirements.map(({ label, test }) => ({ label, met: test(password) })),
  { label: 'Senhas iguais', met: password !== '' && password === confirmation },
]
export const passwordRequirements = (password: string) => requirements.every(({ test }) => test(password))
