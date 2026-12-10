const passwordSymbols = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~'
export const passwordRequirements = (password: string) =>
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password) &&
  Array.from(passwordSymbols).some(symbol => password.includes(symbol))
