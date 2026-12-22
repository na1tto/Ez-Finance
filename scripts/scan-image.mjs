// Varredura de vulnerabilidades da imagem: falha em HIGH ou CRITICAL que já tenha correção.
// O Grype roda como container fixado por digest (atualizar à mão) e lê a imagem exportada,
// sem acesso ao socket do Docker. Uso: node scripts/scan-image.mjs <imagem>
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const scanner = 'anchore/grype:v0.124.0@sha256:4a04a5aa499cf7b31034a7a64adc098d642ab35b76535db878503dfacf8e9a77'

const docker = args => spawnSync('docker', args, { stdio: 'inherit' })

export function scanImage(image, run = docker) {
  const dir = mkdtempSync(join(tmpdir(), 'ez-scan-'))
  try {
    if (run(['save', '--output', join(dir, 'image.tar'), image]).status !== 0) {
      throw new Error(`Não foi possível exportar a imagem ${image}.`)
    }
    const scan = run([
      'run', '--rm', '--volume', `${dir}:/scan:ro`, scanner,
      'docker-archive:/scan/image.tar', '--only-fixed', '--fail-on', 'high',
    ])
    if (scan.status !== 0) throw new Error('Vulnerabilidade HIGH ou CRITICAL com correção na imagem (ou o scanner falhou).')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    if (!process.argv[2]) throw new Error('Informe a imagem.')
    scanImage(process.argv[2])
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
