import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import {
  isLocalDockerEndpoint,
  saveBrowserFailure,
  spawnLocalBrowserProcess,
  stopLocalBrowserProcess,
} from './browser-local.mjs'

test('browser runner accepts only the native local Docker endpoint and rejects overrides', () => {
  const pipe = 'npipe:////./pipe/docker_engine'
  const socket = 'unix:///var/run/docker.sock'
  assert.equal(isLocalDockerEndpoint(pipe, {}, 'win32'), true)
  assert.equal(isLocalDockerEndpoint('npipe:////./pipe/dockerDesktopLinuxEngine', {}, 'win32'), true)
  assert.equal(isLocalDockerEndpoint(socket, {}, 'linux'), true)
  assert.equal(isLocalDockerEndpoint(socket, {}, 'win32'), false)
  assert.equal(isLocalDockerEndpoint(pipe, {}, 'linux'), false)
  assert.equal(isLocalDockerEndpoint('unix:///tmp/docker.sock', {}, 'linux'), false)
  assert.equal(isLocalDockerEndpoint('tcp://127.0.0.1:2375', {}, 'linux'), false)
  assert.equal(isLocalDockerEndpoint('ssh://remote', {}, 'linux'), false)
  for (const override of ['DOCKER_HOST', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) {
    assert.equal(isLocalDockerEndpoint(socket, { [override]: 'configured' }, 'linux'), false)
  }
})

test('browser runner terminates and reaps its child process', async () => {
  const child = spawnLocalBrowserProcess(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  await once(child, 'spawn')
  await stopLocalBrowserProcess(child)
  assert.ok(child.exitCode !== null || child.signalCode !== null)
  await stopLocalBrowserProcess(child)
})

test('saveBrowserFailure uses default temp directory and logs absolute paths when directory is omitted', async () => {
  const screenshotPaths = []
  let tracePath
  const logged = []
  const originalError = console.error
  console.error = (...args) => logged.push(args.join(' '))
  try {
    const fakeContext = {
      pages: () => [
        {
          screenshot: async ({ path }) => {
            screenshotPaths.push(path)
          },
        },
      ],
      tracing: {
        stop: async ({ path }) => {
          tracePath = path
        },
      },
    }
    await saveBrowserFailure(fakeContext, undefined, 'default-dir-test')
  } finally {
    console.error = originalError
  }
  const expectedDir = resolve(join(tmpdir(), 'ez-finance-e2e-failures'))
  const expectedScreenshot = join(expectedDir, 'default-dir-test-1.png')
  const expectedTrace = join(expectedDir, 'default-dir-test-trace.zip')
  assert.deepEqual(screenshotPaths, [expectedScreenshot], 'Screenshot deve ser salvo no diretório temporário padrão.')
  assert.equal(tracePath, expectedTrace, 'Trace deve ser salvo no diretório temporário padrão.')
  assert.equal(
    logged.some(line => line.includes(expectedScreenshot)),
    true,
    'Caminho absoluto do screenshot deve ser impresso no stderr.',
  )
  assert.equal(
    logged.some(line => line.includes(expectedTrace)),
    true,
    'Caminho absoluto do trace deve ser impresso no stderr.',
  )
})

test('saveBrowserFailure uses provided directory and logs only fulfilled artifacts', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'ez-browser-local-test-'))
  const logged = []
  const originalError = console.error
  console.error = (...args) => logged.push(args.join(' '))
  try {
    const fakeContext = {
      pages: () => [
        {
          screenshot: async () => {},
        },
      ],
      tracing: {
        stop: async () => {
          throw new Error('tracing not started')
        },
      },
    }
    await saveBrowserFailure(fakeContext, tempDir, 'explicit-dir')
  } finally {
    console.error = originalError
    await rm(tempDir, { recursive: true, force: true })
  }
  const expectedScreenshot = join(resolve(tempDir), 'explicit-dir-1.png')
  const rejectedTrace = join(resolve(tempDir), 'explicit-dir-trace.zip')
  assert.equal(
    logged.some(line => line.includes(expectedScreenshot)),
    true,
    'Artefato salvo com sucesso deve ser registrado no stderr.',
  )
  assert.equal(
    logged.some(line => line.includes(rejectedTrace)),
    false,
    'Artefato que falhou não deve ser anunciado como salvo.',
  )
})

test('saveBrowserFailure is a no-op when context is missing', async () => {
  await saveBrowserFailure(null, undefined, 'no-context')
  await saveBrowserFailure(undefined, undefined, 'no-context')
})
