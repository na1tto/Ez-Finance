import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export function isLocalDockerEndpoint(endpoint, env = process.env, platform = process.platform) {
  if (env.DOCKER_HOST || env.DOCKER_TLS_VERIFY || env.DOCKER_CERT_PATH) return false
  if (platform === 'win32') {
    return ['npipe:////./pipe/docker_engine', 'npipe:////./pipe/dockerDesktopLinuxEngine'].includes(endpoint)
  }
  return endpoint === 'unix:///var/run/docker.sock'
}

export function spawnLocalBrowserProcess(command, args, options) {
  return spawn(command, args, { ...options, detached: process.platform !== 'win32', windowsHide: true })
}

export async function stopLocalBrowserProcess(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  const signal = name => {
    try {
      if (process.platform === 'win32') child.kill(name)
      else process.kill(-child.pid, name)
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
    }
  }
  signal('SIGTERM')
  try {
    await once(child, 'exit', { signal: AbortSignal.timeout(5000) })
  } catch (error) {
    if (error.name !== 'AbortError') throw error
    signal('SIGKILL')
    await once(child, 'exit', { signal: AbortSignal.timeout(5000) })
  } finally {
    // A Vite subprocess can outlive its Node parent. Signal only the group we spawned.
    if (process.platform !== 'win32') signal('SIGKILL')
  }
}

export async function startBrowserTrace(context, directory) {
  if (directory) await context.tracing.start({ screenshots: true, snapshots: true })
}

export async function saveBrowserFailure(context, directory, name) {
  if (!context) return
  const targetDirectory = resolve(directory || join(tmpdir(), 'ez-finance-e2e-failures'))
  try {
    await mkdir(targetDirectory, { recursive: true })
    const captures = [
      ...context.pages().map((page, index) => {
        const path = join(targetDirectory, `${name}-${index + 1}.png`)
        return { path, task: page.screenshot({ path, timeout: 5000 }) }
      }),
      ...(() => {
        const path = join(targetDirectory, `${name}-trace.zip`)
        return [{ path, task: context.tracing.stop({ path }) }]
      })(),
    ]
    const results = await Promise.allSettled(captures.map(item => item.task))
    for (let index = 0; index < results.length; index++) {
      if (results[index].status === 'fulfilled') {
        console.error(`Artefato de falha E2E salvo: ${captures[index].path}`)
      }
    }
  } catch {
    // Diagnostic capture must preserve the original failure and allow fixture cleanup.
    console.warn(`Could not capture browser diagnostics for ${name}.`)
  }
}
