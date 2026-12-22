// Trava dos deploys: o SHA exato precisa de uma execução do check.yml concluída com sucesso, por
// push ou disparo manual na main, com o job ci-ok verde nela. O nome do check sozinho não basta:
// uma execução agendada (que só audita dependências) não prova nada sobre o commit.
// Falha fechado: qualquer erro da API recusa o deploy.
// Uso: GH_TOKEN=<token com actions: read> SHA=<commit> node scripts/require-ci-ok.mjs
import { pathToFileURL } from 'node:url'

const events = ['push', 'workflow_dispatch']

// Devolve o id da execução que libera o commit; lança se não houver nenhuma.
export async function requireCiOk({ repo, sha, token, api = 'https://api.github.com', fetch = globalThis.fetch }) {
  if (!repo || !token) throw new Error('Informe o repositório e o token.')
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) throw new Error('Informe o SHA completo do commit.')

  const get = async path => {
    const res = await fetch(`${api}/repos/${repo}/actions/${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) throw new Error(`A API do GitHub respondeu ${res.status}; deploy recusado.`)
    return res.json()
  }

  const { workflow_runs: runs } = await get(`workflows/check.yml/runs?head_sha=${sha}&per_page=100`)
  const candidates = runs.filter(
    run =>
      run.head_sha === sha &&
      run.head_branch === 'main' &&
      run.head_repository?.full_name === repo &&
      events.includes(run.event) &&
      run.status === 'completed' &&
      run.conclusion === 'success',
  )
  for (const run of candidates) {
    const { jobs } = await get(`runs/${run.id}/jobs?filter=latest&per_page=100`)
    if (jobs.some(job => job.name === 'ci-ok' && job.conclusion === 'success')) return run.id
  }
  throw new Error(`O commit ${sha} não tem ci-ok verde de um push ou disparo manual na main.`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { GITHUB_REPOSITORY: repo, GITHUB_API_URL: api, GH_TOKEN: token, SHA: sha } = process.env
  requireCiOk({ repo, sha, token, api: api || undefined }).then(
    id => console.log(`Check ${id} liberou o commit ${sha}.`),
    error => {
      console.error(error.message)
      process.exit(1)
    },
  )
}
