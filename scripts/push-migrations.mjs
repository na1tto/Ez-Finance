// Aplica as migrations no banco de MIGRATIONS_DATABASE_URL sem pôr a senha em argumento de comando:
// o CLI recebe a URL sem senha em --db-url e a senha em PGPASSWORD (testado com o CLI 2.120.0).
// Uso: node scripts/push-migrations.mjs --dry-run | --yes
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '../node_modules/supabase/dist/supabase.js')

// Os erros nunca citam a URL: ela é o segredo.
export function splitCredential(value = '') {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('MIGRATIONS_DATABASE_URL não é uma URL válida; a senha precisa estar codificada (percent-encoding).')
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.password || url.hash) {
    throw new Error('MIGRATIONS_DATABASE_URL deve ter a forma postgres://usuário:senha@host/banco, com a senha codificada.')
  }
  if ([...url.searchParams.keys()].some(name => name.toLowerCase() === 'password')) {
    throw new Error('MIGRATIONS_DATABASE_URL não pode ter a senha na query.')
  }
  const encoded = url.password
  let password
  try {
    password = decodeURIComponent(encoded)
  } catch {
    throw new Error('A senha de MIGRATIONS_DATABASE_URL não está codificada corretamente (percent-encoding).')
  }
  if (/[\0\r\n]/.test(password)) throw new Error('A senha de MIGRATIONS_DATABASE_URL tem quebra de linha ou NUL.')
  // Conferido antes de conectar: com outro sslmode, ou repetido, o servidor poderia não ser verificado.
  const values = name => [...url.searchParams].filter(([key]) => key.toLowerCase() === name).map(([, value]) => value)
  const [sslmode, rootCert] = [values('sslmode'), values('sslrootcert')]
  if (sslmode.length !== 1 || sslmode[0] !== 'verify-full' || rootCert.length !== 1 || !rootCert[0].trim()) {
    throw new Error('MIGRATIONS_DATABASE_URL precisa de exatamente um sslmode=verify-full e um sslrootcert com o caminho da CA.')
  }
  url.password = ''
  return { url: url.href, password, encoded }
}

// O GitHub só oculta a URL inteira; a senha separada precisa da própria máscara.
export const maskCommands = secrets =>
  [...new Set(secrets)].map(secret => `::add-mask::${secret.replaceAll('%', '%25')}\n`).join('')

export function pushArguments(url, mode) {
  if (!['--dry-run', '--yes'].includes(mode)) throw new Error('Uso: node scripts/push-migrations.mjs --dry-run | --yes')
  return ['db', 'push', '--db-url', url, mode]
}

function main([mode]) {
  const { MIGRATIONS_DATABASE_URL, ...env } = process.env
  const { url, password, encoded } = splitCredential(MIGRATIONS_DATABASE_URL)
  const args = pushArguments(url, mode)
  // Fora do Actions a máscara não existe, e o comando mostraria a senha no terminal.
  if (env.GITHUB_ACTIONS === 'true') process.stdout.write(maskCommands([password, encoded]))
  const result = spawnSync(process.execPath, [cli, ...args], {
    stdio: 'inherit',
    env: { ...env, PGPASSWORD: password },
  })
  if (result.error) throw new Error('Não foi possível executar o CLI do Supabase.')
  process.exitCode = result.status ?? 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
