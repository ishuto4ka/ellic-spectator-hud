import { WebSocket } from 'ws'
import type { DemoOp } from '../shared/protocol'
import { Simulation } from './simulation'

// A real local publisher. Only the demo process accepts simulation commands over IPC.
let socket: WebSocket | undefined
let blockedUntil = 0
let first = true
const sim = new Simulation((frame) => {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame))
})
function connect() {
  if (socket || blockedUntil > Date.now()) return
  const ws = (socket = new WebSocket(process.env.MOCK_ENDPOINT!, {
    headers: { Authorization: 'Bearer ' + process.env.MOCK_TOKEN },
  }))
  ws.on('open', () => {
    if (first) sim.operate('reset')
    else sim.snapshot()
    first = false
  })
  ws.on('error', () => ws.terminate())
  ws.on('close', () => {
    socket = undefined
  })
}
process.on('message', (op: DemoOp) => {
  if (op === 'drop') {
    blockedUntil = Date.now() + 5000
    socket?.terminate()
  } else if (op === 'restore') {
    blockedUntil = 0
    connect()
  } else sim.operate(op)
})
process.on('disconnect', () => process.exit(0))
connect()
setInterval(() => {
  connect()
  sim.tick()
}, 500)
