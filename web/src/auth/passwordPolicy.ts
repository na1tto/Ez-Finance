const passwordSymbols = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~'

// Mesma política do Supabase Auth (`minimum_password_length` e `password_requirements`).
const requirements = [
  { label: '8 ou mais caracteres', test: (password: string) => password.length >= 8 },
  { label: 'Letra maiúscula', test: (password: string) => /[A-Z]/.test(password) },
  { label: 'Letra minúscula', test: (password: string) => /[a-z]/.test(password) },
  { label: 'Número', test: (password: string) => /\d/.test(password) },
  {
    label: 'Símbolo, como ! @ #',
    test: (password: string) => Array.from(passwordSymbols).some(symbol => password.includes(symbol)),
  },
]

export const passwordChecklist = (password: string) =>
  requirements.map(({ label, test }) => ({ label, met: test(password) }))
export const passwordRequirements = (password: string) => requirements.every(({ test }) => test(password))
