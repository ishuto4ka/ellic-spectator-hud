import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Feed, autoScene } from '../server/feed'
import { Simulation } from '../server/simulation'
import { message, type Frame, type GameEvent } from '../shared/protocol'

const snapshot = new Simulation(() => {}).match
const now = snapshot.timestamp
test('published JSON examples match the executable v1 schema', () => {
  const markdown = readFileSync(new URL('../docs/api.md', import.meta.url), 'utf8')
  const frames = [...markdown.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) =>
    message.parse(JSON.parse(m[1])),
  )
  assert.deepEqual(
    frames.map((f) => f.type),
    ['snapshot', 'event'],
  )
})
const event: GameEvent = {
  match_id: snapshot.match_id,
  sequence: 1,
  timestamp: now,
  version: 1,
  type: 'event',
  event: { kind: 'hit', actor: 'p1', target: 'p2', damage: 10 },
}
test('strict validation of identity, version, values, names and local avatar paths', () => {
  const [a, b] = snapshot.players
  assert.ok(message.safeParse(snapshot).success)
  for (const partial of [
    { players: [a, a] },
    { version: 2 },
    { timestamp: 'now' },
    { players: [a] },
    { players: [{ ...a, hp: 101 }, b] },
    { players: [a, { ...b, avatar: 'https://remote.test/avatar' }] },
    { players: [a, { ...b, ammo: -5 }] },
    { players: [a, { ...b, name: ' ' }] },
    { command: 'changeSpeed' },
  ]) {
    assert.equal(message.safeParse({ ...snapshot, ...partial }).success, false)
  }
  assert.ok(message.safeParse({ ...snapshot, players: [{ ...a, telemetry: undefined }, b] }).success)
})
test('delay applies equally to score, cues and automation', () => {
  const out: Frame[] = []
  const f = new Feed(750, (m) => out.push(m))
  f.connect(true)
  assert.ok(f.receive(JSON.stringify(snapshot), now))
  assert.ok(f.receive(JSON.stringify(event), now + 10))
  f.tick(now + 749)
  assert.equal(f.match, null)
  f.tick(now + 750)
  assert.equal(out.length, 1)
  assert.equal(f.cue(now + 750), null)
  f.tick(now + 760)
  assert.deepEqual(f.cue(now + 760), event)
  assert.equal(f.cue(now + 3000), null)
  assert.equal(f.health(now + 3001), 'stale')
  assert.deepEqual(out, [snapshot, event])
})
test('sequence gaps, stale data and reconnect require a fresh authoritative snapshot', () => {
  const f = new Feed(0, () => {})
  const send = (data: unknown, t = now) => f.receive(JSON.stringify(data), t)
  f.connect(true)
  assert.equal(send(event), false)
  assert.ok(send(snapshot))
  f.tick(now)
  assert.equal(send(snapshot), false)
  assert.equal(send({ ...event, event: { ...event.event, actor: 'alien' } }), false)
  assert.equal(send({ ...event, sequence: 9 }), false)
  assert.equal(f.health(now), 'syncing')
  assert.ok(send({ ...snapshot, sequence: 10 }))
  f.tick(now)
  assert.equal(f.health(now), 'ok')
  assert.equal(send({ ...snapshot, sequence: 11 }, now + 3100), false)
  assert.equal(send({ ...snapshot, sequence: 11, timestamp: now + 1200 }), false)
  f.connect(false)
  assert.equal(f.health(now), 'offline')
  assert.equal(f.match?.sequence, 10)
  f.connect(true)
  assert.equal(send({ ...event, sequence: 11 }), false)
  assert.ok(send({ ...snapshot, sequence: 20 }))
  f.tick(now)
  assert.ok(send({ ...snapshot, match_id: 'next' }))
  f.tick(now)
  assert.equal(send({ ...snapshot, sequence: 21 }), false)
  assert.equal(f.match?.match_id, 'next')
})
test('simulator finishes a best-of-three match unaided, with all cues and no mutation by events', () => {
  const frames: Frame[] = []
  const sim = new Simulation((m) => frames.push(m))
  sim.operate('reset')
  for (let n = 0; n < 450; n++) sim.tick()
  assert.equal(sim.match.state, 'finished')
  assert.deepEqual(sim.match.score, [2, 1])
  assert.equal(sim.match.round, 3)
  assert.equal(sim.match.players[0].kills, 2)
  assert.equal(sim.match.players[1].deaths, 2)
  assert.ok(frames.every((m, i) => message.safeParse(m).success && m.sequence === i + 1))
  assert.equal(autoScene(sim.match), 'MATCH_RESULTS')
  assert.deepEqual(
    new Set(frames.flatMap((m) => (m.type === 'event' ? [m.event.kind] : []))),
    new Set(['round_start', 'hit', 'elimination', 'round_end', 'match_end']),
  )
  assert.ok(frames.some((m) => autoScene(m) === 'AR_SPECTATOR'))
  assert.ok(frames.some((m) => autoScene(m) === 'SPLIT_REALITY'))
})
