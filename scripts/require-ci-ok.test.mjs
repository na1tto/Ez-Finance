import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { requireCiOk } from './require-ci-ok.mjs'

const repo = 'dono/projeto'
const sha = 'a'.repeat(40)

const run = (id, overrides = {}) => ({
  id,
  event: 'push',
  head_branch: 'main',
  head_sha: sha,
  status: 'completed',
  conclusion: 'success',
  head_repository: { full_name: repo },
  ...overrides,
})

const json = body => new Response(JSON.stringify(body), { status: 200 })

// API do GitHub simulada: a lista de execuções do check.yml e os jobs de cada uma.
function fakeApi(runs, jobs = {}) {
  return async url => {
    const { pathname, searchParams } = new URL(url)
    if (pathname === `/repos/${repo}/actions/workflows/check.yml/runs`) {
      assert.equal(searchParams.get('head_sha'), sha)
      return json({ workflow_runs: runs })
    }
    const id = /\/actions\/runs\/(\d+)\/jobs$/.exec(pathname)?.[1]
    if (id) return json({ jobs: [{ name: 'ci-ok', conclusion: jobs[id] ?? 'success' }] })
    return new Response('', { status: 404 })
  }
}

const check = fetch => requireCiOk({ repo, sha, token: 'fixture', fetch })

test('aceita push na main com ci-ok verde', async () => {
  assert.equal(await check(fakeApi([run(1)])), 1)
})

test('aceita disparo manual na main com ci-ok verde', async () => {
  assert.equal(await check(fakeApi([run(2, { event: 'workflow_dispatch' })])), 2)
})

test('push vermelho com agendamento verde é recusado', async () => {
  const runs = [run(1, { conclusion: 'failure' }), run(2, { event: 'schedule' })]
  await assert.rejects(check(fakeApi(runs)), /ci-ok verde/)
})

for (const [name, overrides] of Object.entries({
  'evento pull_request': { event: 'pull_request' },
  'outra branch': { head_branch: 'feature' },
  'outro SHA': { head_sha: 'b'.repeat(40) },
  'execução em andamento': { status: 'in_progress', conclusion: null },
  'execução cancelada': { conclusion: 'cancelled' },
  'repositório de fork': { head_repository: { full_name: 'outro/projeto' } },
})) {
  test(`recusa ${name}`, async () => {
    await assert.rejects(check(fakeApi([run(1, overrides)])), /ci-ok verde/)
  })
}

test('recusa execução cujo ci-ok não está verde ou não existe', async () => {
  for (const conclusion of ['failure', 'skipped']) {
    await assert.rejects(check(fakeApi([run(1)], { 1: conclusion })), /ci-ok verde/, conclusion)
  }
  const semJob = async url => (url.includes('/jobs') ? json({ jobs: [] }) : json({ workflow_runs: [run(1)] }))
  await assert.rejects(check(semJob), /ci-ok verde/)
})

test('recusa sem execução alguma', async () => {
  await assert.rejects(check(fakeApi([])), /ci-ok verde/)
})

test('falha fechado quando a API falha', async () => {
  const erro = async () => new Response('', { status: 500 })
  await assert.rejects(check(erro), /500/)
  const semRede = async () => {
    throw new Error('rede caiu')
  }
  await assert.rejects(check(semRede), /rede caiu/)
  const jobsComErro = async url =>
    url.includes('/jobs') ? new Response('', { status: 403 }) : json({ workflow_runs: [run(1)] })
  await assert.rejects(check(jobsComErro), /403/)
  const corpoEstranho = async () => json({ message: 'sem a lista esperada' })
  await assert.rejects(check(corpoEstranho))
})

test('exige repositório, SHA completo e token', async () => {
  for (const args of [
    { repo: '', sha, token: 't' },
    { repo, sha: 'abc', token: 't' },
    { repo, sha, token: '' },
  ]) {
    await assert.rejects(requireCiOk({ ...args, fetch: fakeApi([run(1)]) }))
  }
})

// Os workflows precisam usar o script, e o ci-ok não pode existir no agendamento.
const workflow = name => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8')

test('ci-ok não roda no agendamento', () => {
  const job = workflow('check.yml').split(/^ {2}ci-ok:$/m)[1]
  assert.match(job, /^ {4}if: always\(\) && github\.event_name != 'schedule'$/m)
})

test('os dois deploys exigem o Check pelo script', () => {
  for (const name of ['deploy-staging.yml', 'deploy-production.yml']) {
    const text = workflow(name)
    assert.match(text, /node scripts\/require-ci-ok\.mjs/, name)
    assert.doesNotMatch(text, /check-runs/, name)
    assert.match(text, /^ {6}actions: read$/m, name)
    assert.doesNotMatch(text, /checks: read/, name)
  }
})
