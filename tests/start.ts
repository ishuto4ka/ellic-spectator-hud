import { fork } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'

export async function start(env: Record<string, string> = {}) {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const addr = probe.address()
  if (!addr || typeof addr === 'string') throw Error('Cannot reserve a port')
  await new Promise<void>((resolve) => probe.close(() => resolve()))
  const server = fork(fileURLToPath(new URL('../server/index.ts', import.meta.url)), [], {
    execArgv: ['--import', 'tsx'],
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
    env: {
      ...process.env,
      PORT: String(addr.port),
      OBS_ENABLED: 'false',
      DELAY_MS: '0',
      MODE: 'mock',
      REHEARSAL_FILE: '',
      ...env,
    },
  })
  const base = 'http://127.0.0.1:' + addr.port
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      server.kill()
      reject(Error('Start timeout'))
    }, 15000)
    server.once('exit', () => {
      clearTimeout(timer)
      reject(Error('Server exited'))
    })
    server.stdout!.once('data', () => {
      clearTimeout(timer)
      resolve()
    })
  })
  return { base, ws: base.replace('http', 'ws'), close: () => server.kill() }
}
