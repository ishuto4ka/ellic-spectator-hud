import { message, type Frame, type GameEvent, type Snapshot, type View } from '../shared/protocol'
import type { Scene } from '../shared/scenes'

export function autoScene(frame: Frame): Scene | undefined {
  if (frame.type === 'snapshot') {
    if (frame.state === 'finished') return 'MATCH_RESULTS'
    if (frame.state === 'waiting') return 'STANDBY'
    if (frame.state === 'break') return 'SPLIT_REALITY'
    if (frame.state === 'live') return 'ARENA_CAM_01'
    return
  }
  switch (frame.event.kind) {
    case 'round_start':
      return 'ARENA_CAM_01'
    case 'elimination':
      return 'AR_SPECTATOR'
    case 'round_end':
      return 'SPLIT_REALITY'
    case 'match_end':
      return 'MATCH_RESULTS'
  }
}

export class Feed {
  match: Snapshot | null = null
  events: GameEvent[] = []
  rejected = 0
  private last: Snapshot | null = null
  private retired = new Set<string>()
  private sequence = -1
  private timestamp = 0
  private received = 0
  private connected = false
  private synchronized = false
  private onScreen = false
  private cueUntil = 0
  private pending: { at: number; frame: Frame }[] = []
  constructor(
    readonly delay: number,
    private onAir: (frame: Frame) => void,
  ) {}
  connect(connected: boolean) {
    this.connected = connected
    this.synchronized = false
    this.onScreen = false
    this.pending = []
    this.cueUntil = 0
  }
  health(now: number): View['health'] {
    if (!this.connected) return this.last ? 'offline' : 'waiting'
    if (!this.synchronized) return 'syncing'
    if (now - this.received > 3000) return 'stale'
    return this.onScreen && this.match?.match_id === this.last?.match_id ? 'ok' : 'syncing'
  }
  cue(now: number) {
    return this.health(now) === 'ok' && now < this.cueUntil ? (this.events[0] ?? null) : null
  }
  receive(raw: string, now: number) {
    const reject = () => {
      this.rejected++
      return false
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return reject()
    }
    const result = message.safeParse(parsed)
    if (!result.success || this.pending.length >= 1000) return reject()
    const frame = result.data
    const changed = this.last?.match_id !== frame.match_id
    if (now - frame.timestamp > 3000 || frame.timestamp - now > 1000 || this.retired.has(frame.match_id))
      return reject()
    if (!changed && (frame.sequence <= this.sequence || frame.timestamp < this.timestamp))
      return reject()
    if (frame.type === 'event') {
      if (changed || !this.synchronized || !this.last || now - this.received > 3000) return reject()
      if (frame.sequence !== this.sequence + 1) {
        this.synchronized = false
        this.onScreen = false
        this.pending = []
        return reject()
      }
      const valid = (id: string) => this.last!.players.some((p) => p.id === id)
      const e = frame.event
      if ('actor' in e && (!valid(e.actor) || !valid(e.target) || e.actor === e.target)) return reject()
      if ('winner' in e && e.winner !== null && !valid(e.winner)) return reject()
    } else {
      if (!changed && this.last?.players.some((p, i) => p.id !== frame.players[i].id)) return reject()
      if (changed && this.last) this.retired.add(this.last.match_id)
      this.last = frame
      this.received = now
      this.synchronized = true
    }
    this.sequence = frame.sequence
    this.timestamp = frame.timestamp
    this.pending.push({ at: now + this.delay, frame })
    return true
  }
  tick(now: number) {
    if (now - this.received > 3000) {
      this.pending = []
      this.cueUntil = 0
      this.onScreen = false
    }
    while (this.pending.length && this.pending[0].at <= now) {
      const { frame } = this.pending.shift()!
      if (frame.type === 'snapshot') {
        const changed = frame.match_id !== this.match?.match_id
        const transition = changed || frame.state !== this.match?.state
        if (changed) {
          this.events = []
          this.cueUntil = 0
        }
        this.match = frame
        this.onScreen = true
        if (transition) this.onAir(frame)
      } else {
        this.events = [frame, ...this.events].slice(0, 8)
        this.cueUntil = now + 2200
        this.onAir(frame)
      }
    }
  }
}
