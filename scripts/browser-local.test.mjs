import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { isLocalDockerEndpoint, spawnLocalBrowserProcess, stopLocalBrowserProcess } from './browser-local.mjs'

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
