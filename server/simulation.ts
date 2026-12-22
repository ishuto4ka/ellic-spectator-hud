import { randomUUID } from 'node:crypto'
import type { DemoOp, Frame, GameEvent, Player, Snapshot } from '../shared/protocol'

function pilot(id: string, name: string): Player {
  return {
    id,
    name,
    avatar: null,
    hp: 100,
    max_hp: 100,
    ammo: 30,
    max_ammo: 30,
    points: 0,
    kills: 0,
    deaths: 0,
    telemetry: { speed_kmh: 4.8, battery_pct: 94, ping_ms: 18 },
  }
}
function initial(): Snapshot {
  return {
    version: 1,
    type: 'snapshot',
    match_id: randomUUID(),
    timestamp: Date.now(),
    sequence: 0,
    state: 'live',
    round: 1,
    remaining_ms: 60000,
    score: [0, 0],
    players: [pilot('p1', 'VECTOR'), pilot('p2', 'PULSE')],
  }
}
export class Simulation {
  match = initial()
  private sequence = 0
  private ticks = 0
  private intermission = 0
  private knockout = 0
  constructor(private send: (f: Frame) => void) {}
  snapshot() {
    this.match.timestamp = Date.now()
    this.match.sequence = ++this.sequence
    this.send(structuredClone(this.match))
  }
  private event(event: GameEvent['event']) {
    this.send({
      version: 1,
      type: 'event',
      timestamp: Date.now(),
      sequence: ++this.sequence,
      match_id: this.match.match_id,
      event,
    })
  }
  private start() {
    this.ticks = 0
    this.knockout = 0
    const m = this.match
    m.state = 'live'
    m.remaining_ms = 60000
    for (const p of m.players) {
      p.hp = p.max_hp
      p.ammo = p.max_ammo
    }
    this.snapshot()
    this.event({ kind: 'round_start' })
  }
  private end(winner: number) {
    this.knockout = 0
    const m = this.match
    const p = m.players[winner]
    m.score[winner]++
    p.points += 250
    m.remaining_ms = 0
    m.state = m.score[winner] >= 2 ? 'finished' : 'break'
    this.intermission = 10
    this.snapshot()
    this.event({ kind: 'round_end', winner: p.id })
    if (m.state === 'finished') this.event({ kind: 'match_end', winner: p.id })
  }
  private hit(i: number) {
    const m = this.match
    const p = m.players[i],
      t = m.players[1 - i]
    if (!p.ammo) p.ammo = p.max_ammo
    p.ammo--
    const damage = Math.min(t.hp, 10 + (this.ticks % 5))
    t.hp -= damage
    p.points += damage * 5
    if (!t.hp) {
      p.kills++
      t.deaths++
      p.points += 100
    }
    this.snapshot()
    this.event({ kind: 'hit', actor: p.id, target: t.id, damage })
    if (!t.hp) {
      this.event({ kind: 'elimination', actor: p.id, target: t.id })
      this.knockout = 5
    }
  }
  operate(op: DemoOp) {
    const m = this.match
    if (op === 'reset') {
      this.match = initial()
      this.sequence = 0
      this.start()
      return
    }
    if (m.state === 'finished') return
    if (op === 'pause' && m.state === 'live') m.state = 'paused'
    if (op === 'resume' && m.state === 'paused') m.state = 'live'
    if (op === 'finish') {
      const i = m.score[0] >= m.score[1] ? 0 : 1
      m.score[i] = 1
      m.round = m.score[0] + m.score[1] + 1
      this.end(i)
      return
    }
    if (m.state === 'live' && !this.knockout) {
      if (op === 'hit1' || op === 'hit2') {
        this.hit(op === 'hit1' ? 0 : 1)
        return
      }
      if (op === 'endRound') {
        this.end(this.leader())
        return
      }
    }
    this.snapshot()
  }
  private leader() {
    const [a, b] = this.match.players
    return a.hp === b.hp ? (this.match.round === 2 ? 1 : 0) : a.hp > b.hp ? 0 : 1
  }
  tick() {
    const m = this.match
    if (m.state === 'break' && --this.intermission <= 0) {
      m.round++
      this.start()
      return
    }
    if (m.state === 'live' && this.knockout) {
      if (--this.knockout === 0) this.end(this.leader())
      else this.snapshot()
      return
    }
    if (m.state === 'live') {
      this.ticks++
      m.remaining_ms = Math.max(0, m.remaining_ms - 500)
      m.players.forEach((p, i) => {
        p.telemetry = {
          speed_kmh: +(4.5 + Math.sin(this.ticks / 5 + i * 3) * 2.1).toFixed(1),
          battery_pct: 94 - 7 * i - 3 * (m.round - 1) - Math.floor(this.ticks / 40),
          ping_ms: 15 + ((this.ticks + 5 * i) % 12),
        }
      })
      if (!m.remaining_ms) {
        this.end(this.leader())
        return
      }
      if (this.ticks % 5 === 0) {
        const shot = this.ticks / 5
        const favorite = m.round === 2 ? 1 : 0
        this.hit(shot % 5 === 2 || shot % 5 === 4 ? 1 - favorite : favorite)
        return
      }
    }
    this.snapshot()
  }
}
