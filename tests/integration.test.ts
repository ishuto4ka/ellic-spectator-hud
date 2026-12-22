import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import test from 'node:test'
import { WebSocket, WebSocketServer } from 'ws'
import OBSWebSocket from 'obs-websocket-js/json'
import { start } from './start'
import type { View } from '../shared/protocol'
import { sources } from '../shared/scenes'
import { Simulation } from '../server/simulation'
import { provision } from '../server/provision'
import { Obs } from '../server/obs'

async function waitFor(fn: () => boolean) {
  for (let n = 0; n < 150; n++) {
    if (fn()) return
    await sleep(30)
  }
  assert.fail('Timed out waiting for state')
}
test('external mode isolates the publisher, rejects browser origins and never sends game commands', async (t) => {
  const token = randomBytes(32).toString('hex')
  const app = await start({
    MODE: 'external',
    INGEST_TOKEN: token,
    OBS_PASSWORD: token,
    DELAY_MS: '120',
  })
  t.after(() => {
    app.close()
  })
  for (const path of ['/ingest', '/control', '/watch']) {
    const client = new WebSocket(app.ws + path, { origin: 'https://elsewhere.test' })
    const [error] = await once(client, 'error')
    assert.match(error.message, /403/)
  }
  const control = new WebSocket(app.ws + '/control', { origin: app.base })
  let view: View | undefined
  const get = () => view
  control.on('message', (raw) => {
    assert.ok(!raw.toString().includes(token))
    view = JSON.parse(raw.toString())
  })
  t.after(() => control.terminate())
  await waitFor(() => get()?.mode === 'external')
  const publisher = new WebSocket(app.ws + '/ingest', { headers: { authorization: 'Bearer ' + token } })
  t.after(() => publisher.terminate())
  let received = 0
  publisher.on('message', () => received++)
  await once(publisher, 'open')
  const sim = new Simulation((frame) => publisher.send(JSON.stringify(frame)))
  publisher.send('{bad')
  sim.snapshot()
  await waitFor(() => get()?.health === 'ok')
  assert.equal(get()?.rejected, 1)
  control.send(JSON.stringify({ action: 'demo', op: 'finish' }))
  control.send(JSON.stringify({ action: 'take', scene: 'PILOT_02_POV' }))
  await waitFor(() => get()?.scene === 'PILOT_02_POV')
  assert.equal(get()?.match?.state, 'live')
  assert.equal(received, 0)
  await waitFor(() => get()?.health === 'stale')
  sim.snapshot()
  await waitFor(() => get()?.health === 'ok')
  assert.equal(get()?.match?.sequence, 2)
  control.send(JSON.stringify({ action: 'auto', enabled: true }))
  await waitFor(() => get()?.auto === true)
  sim.operate('finish')
  await waitFor(() => get()?.events[0]?.event.kind === 'match_end')
  await sleep(250)
  assert.equal(get()?.scene, 'MATCH_RESULTS')
  publisher.close()
  await waitFor(() => get()?.health === 'offline')
  const watch = new WebSocket(app.ws + '/watch', { origin: app.base })
  await once(watch, 'open')
  watch.send(JSON.stringify({ action: 'take', scene: 'STANDBY' }))
  assert.equal((await once(watch, 'close'))[0], 1008)
  assert.equal(get()?.scene, 'MATCH_RESULTS')
})
test('OBS v5 protocol fixture handles creation, program switching and incomplete media feedback', async (t) => {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await once(wss, 'listening')
  const address = wss.address()
  if (typeof address === 'string' || !address) throw Error()
  const url = 'ws://127.0.0.1:' + address.port
  const requests: { type: string; data: Record<string, unknown> }[] = []
  const names: string[] = []
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.0.0', rpcVersion: 1 } }))
    ws.on('message', (raw) => {
      const { op, d } = JSON.parse(raw.toString())
      if (op === 1) return ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }))
      const { requestType: type, requestId, requestData: data } = d
      requests.push({ type, data })
      const responses: Record<string, unknown> = {
        GetVideoSettings: { baseWidth: 1920, baseHeight: 1080 },
        GetInputList: { inputs: sources.map((inputName) => ({ inputName })) },
        GetSceneList: { scenes: names.map((sceneName) => ({ sceneName })) },
        GetInputKindList: { inputKinds: ['browser_source'] },
        GetCurrentProgramScene: { currentProgramSceneName: 'STANDBY' },
        CreateSceneItem: { sceneItemId: 42 },
        GetMediaInputStatus: {
          mediaState: data?.inputName === 'CAM_01' ? 'OBS_MEDIA_STATE_PLAYING' : 'OBS_MEDIA_STATE_NONE',
        },
      }
      if (type === 'CreateScene') names.push(data.sceneName)
      ws.send(
        JSON.stringify({
          op: 7,
          d: {
            requestType: type,
            requestId,
            requestStatus: { result: true, code: 100 },
            responseData: responses[type] ?? {},
          },
        }),
      )
    })
  })
  const client = new OBSWebSocket()
  let current = ''
  const bridge = new Obs(url, '', (s) => {
    current = s
  })
  t.after(async () => {
    bridge.stop()
    await client.disconnect()
    for (const ws of wss.clients) ws.terminate()
    wss.close()
  })
  await client.connect(url)
  await provision(client, 'http://127.0.0.1:4173')
  assert.equal(names.length, 8)
  assert.equal(requests.filter((r) => r.type === 'CreateInput').length, 8)
  assert.equal(requests.filter((r) => r.type === 'SetSceneItemTransform').length, 13)
  await assert.rejects(provision(client, 'http://127.0.0.1:4173'), /collision/)
  bridge.start()
  await waitFor(() => bridge.state.inputs.CAM_01 === 'playing')
  assert.equal(bridge.state.inputs.UE_AR, 'unknown')
  assert.equal(current, 'STANDBY')
  await bridge.take('ARENA_CAM_01')
  assert.equal(current, 'ARENA_CAM_01')
  assert.equal(requests.at(-1)?.type, 'SetCurrentProgramScene')
  assert.equal(requests.at(-1)?.data.sceneName, 'ARENA_CAM_01')
})
