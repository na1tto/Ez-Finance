const passwordSymbols = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~'
export const passwordRequirements = (password: string) =>
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password) &&
  [...password].some(character => passwordSymbols.includes(character))
