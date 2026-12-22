import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { fork, type ChildProcess } from 'node:child_process'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import sirv from 'sirv'
import { z } from 'zod'
import { command, type View } from '../shared/protocol'
import type { Scene } from '../shared/scenes'
import { autoScene, Feed } from './feed'
import { Obs } from './obs'

if (existsSync('.env')) process.loadEnvFile('.env')
const env = process.env
const port = z.coerce
  .number()
  .int()
  .min(1024)
  .max(65535)
  .parse(env.PORT ?? 4173)
const mode = z.enum(['mock', 'external']).parse(env.MODE ?? 'mock')
const reel = mode === 'mock' ? env.REHEARSAL_FILE : undefined
const rehearsal = !!reel && /\.mp4$/i.test(reel) && !!statSync(reel, { throwIfNoEntry: false })?.isFile()
const delay = z.coerce
  .number()
  .int()
  .min(0)
  .max(10000)
  .parse(env.DELAY_MS ?? 0)
const obsEnabled = z.enum(['true', 'false']).parse(env.OBS_ENABLED ?? 'false') === 'true'
const token = mode === 'mock' ? randomBytes(32).toString('hex') : env.INGEST_TOKEN
if (!token || !/^[a-zA-Z0-9_-]{32,128}$/.test(token))
  throw Error('Set a random INGEST_TOKEN (32-128 URL-safe characters)')
if (obsEnabled && !env.OBS_PASSWORD) throw Error('OBS_PASSWORD is required')
const host = '127.0.0.1'
const permitted = new Set([host + ':' + port, 'localhost:' + port])
const dev = process.argv.includes('--dev')
if (!dev && !existsSync('dist/index.html')) throw Error('Run pnpm build first')
const vite = dev
  ? await import('vite').then((v) =>
      v.createServer({
        server: {
          middlewareMode: true,
          hmr: false,
          fs: { deny: ['.env', '.env.*', '**/*.pem', '**/*.key', '**/.git/**', '**/server/**'] },
        },
      }),
    )
  : null
const serve = vite?.middlewares ?? sirv('dist', { single: true, dev: true })
const server = createServer((req, res) => {
  if (!permitted.has(req.headers.host ?? '')) {
    res.writeHead(403).end()
    return
  }
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  if (req.url === '/rehearsal.mp4') {
    // Only the configured local file can be requested by our own preview.
    if (
      !rehearsal ||
      !reel ||
      req.method !== 'GET' ||
      req.headers['x-ellic-preview'] !== '1' ||
      req.headers['sec-fetch-site'] !== 'same-origin'
    ) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', 'video/mp4')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const stream = createReadStream(reel)
    stream.on('error', () => res.destroy())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
    return
  }
  if (!dev)
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' ws://127.0.0.1:" +
        port +
        ' ws://localhost:' +
        port +
        "; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'",
    )
  serve(req, res)
})
let scene: Scene = 'ARENA_CAM_01',
  auto = false
const obs = new Obs(env.OBS_URL || 'ws://127.0.0.1:4455', env.OBS_PASSWORD ?? '', (s) => {
  scene = s
})
let target: Scene | undefined
let switching = false
async function take(next: Scene) {
  target = next
  if (switching) return
  switching = true
  while (target) {
    const queued = target
    target = undefined
    await obs.take(queued)
  }
  switching = false
}
// Resolve the complete playout tick before requesting one OBS transition.
let suggested: Scene | undefined
const feed = new Feed(delay, (frame) => {
  if (auto) suggested = autoScene(frame) ?? suggested
})
let publisher: WebSocket | undefined, mock: ChildProcess | undefined
const sockets = new WebSocketServer({ noServer: true, maxPayload: 16384, perMessageDeflate: false })
const viewers = new Set<WebSocket>()
function current(now: number): View {
  return {
    rehearsal,
    scene,
    auto,
    mode,
    delay,
    match: feed.match,
    events: feed.events,
    cue: feed.cue(now),
    health: feed.health(now),
    rejected: feed.rejected,
    obs: obs.state,
  }
}
server.on('upgrade', (req, socket, head) => {
  const path = req.url,
    authority = req.headers.host ?? ''
  const deny = () => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  if (!permitted.has(authority)) return void deny()
  if (path === '/ingest') {
    const auth = Buffer.from(req.headers.authorization ?? '')
    const expected = Buffer.from('Bearer ' + token)
    if (
      req.headers.origin ||
      publisher ||
      auth.length !== expected.length ||
      !timingSafeEqual(auth, expected)
    )
      return void deny()
  } else if ((path !== '/watch' && path !== '/control') || req.headers.origin !== 'http://' + authority)
    return void deny()
  sockets.handleUpgrade(req, socket, head, (ws) => {
    ws.on('error', () => ws.terminate())
    if (path === '/ingest') {
      publisher = ws
      feed.connect(true)
      ws.on('message', (data, binary) => {
        if (!binary) feed.receive(data.toString(), Date.now())
        else feed.rejected++
      })
      ws.on('close', () => {
        publisher = undefined
        feed.connect(false)
      })
      return
    }
    viewers.add(ws)
    ws.send(JSON.stringify(current(Date.now())))
    ws.on('close', () => viewers.delete(ws))
    ws.on('message', (data, binary) => {
      if (path !== '/control' || binary) return ws.close(1008)
      let raw: unknown
      try {
        raw = JSON.parse(data.toString())
      } catch {
        return
      }
      const parsed = command.safeParse(raw)
      if (!parsed.success) return
      const cmd = parsed.data
      if (cmd.action === 'take') {
        auto = false
        void take(cmd.scene)
      } else if (cmd.action === 'auto') auto = cmd.enabled
      else if (mode === 'mock' && mock?.connected) mock.send(cmd.op)
    })
  })
})
let last = '',
  touched = 0
const timer = setInterval(() => {
  const now = Date.now()
  suggested = undefined
  feed.tick(now)
  if (suggested && feed.health(now) === 'ok') {
    const next = feed.match?.state === 'finished' ? 'MATCH_RESULTS' : suggested
    if (next !== scene || switching) void take(next)
  }
  const state = JSON.stringify(current(now))
  if (last === state && now - touched < 1000) return
  last = state
  touched = now
  for (const ws of viewers) {
    if (ws.bufferedAmount > 131072) ws.terminate()
    else if (ws.readyState === WebSocket.OPEN) ws.send(state)
  }
}, 50)
const alive = new WeakSet<WebSocket>()
const heartbeat = setInterval(() => {
  for (const ws of sockets.clients) {
    if (alive.has(ws)) {
      ws.terminate()
      continue
    }
    alive.add(ws)
    ws.ping()
    ws.once('pong', () => alive.delete(ws))
  }
}, 5000)
server.listen(port, host, () => {
  console.log('ELLIC Spectator HUD · ' + mode + ' · http://' + host + ':' + port)
  if (obsEnabled) obs.start()
  if (mode === 'mock') {
    mock = fork(fileURLToPath(new URL('./mock.ts', import.meta.url)), [], {
      execArgv: ['--import', 'tsx'],
      env: {
        PATH: env.PATH,
        SystemRoot: env.SystemRoot,
        TEMP: env.TEMP,
        TMP: env.TMP,
        MOCK_TOKEN: token,
        MOCK_ENDPOINT: 'ws://' + host + ':' + port + '/ingest',
      },
    })
    mock.on('error', () => console.error('Mock publisher unavailable'))
  }
})
function stop() {
  clearInterval(timer)
  clearInterval(heartbeat)
  mock?.kill()
  obs.stop()
  for (const ws of sockets.clients) ws.terminate()
  server.close()
  void vite?.close()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
process.on('disconnect', stop)
