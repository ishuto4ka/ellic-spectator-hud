import { existsSync } from 'node:fs'
import OBSWebSocket from 'obs-websocket-js/json'
import { plan, provision } from './provision'

if (existsSync('.env')) process.loadEnvFile('.env')
const port = Number(process.env.PORT || 4173)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid PORT')
const base = 'http://127.0.0.1:' + port
if (process.argv.includes('--apply')) {
  if (!process.env.OBS_PASSWORD) throw Error('Set OBS_PASSWORD in .env')
  const obs = new OBSWebSocket()
  try {
    await obs.connect(process.env.OBS_URL || 'ws://127.0.0.1:4455', process.env.OBS_PASSWORD, {
      rpcVersion: 1,
    })
    await provision(obs, base)
    console.log('Created 8 ELLIC scenes')
  } finally {
    await obs.disconnect()
  }
} else {
  console.log(JSON.stringify(plan(base), null, 2))
  console.log('Dry run. To add scenes to the active OBS collection use --apply.')
}
