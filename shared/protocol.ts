import { z } from 'zod'
import { scenes, type Scene, type Source } from './scenes'

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
const count = z.int().min(0).max(999999)
const player = z
  .strictObject({
    id,
    name: z.string().trim().min(1).max(32),
    avatar: z
      .string()
      .regex(/^\/avatars\/[a-zA-Z0-9_-]{1,64}\.(png|webp|jpg)$/)
      .nullable(),
    points: count,
    hp: count,
    max_hp: count.min(1),
    ammo: count,
    max_ammo: count.min(1),
    kills: count,
    deaths: count,
    telemetry: z
      .strictObject({
        speed_kmh: z.number().min(0).max(999).optional(),
        battery_pct: z.int().min(0).max(100).optional(),
        ping_ms: count.optional(),
      })
      .optional(),
  })
  .refine((p) => p.hp <= p.max_hp && p.ammo <= p.max_ammo)
const envelope = {
  version: z.literal(1),
  match_id: id,
  timestamp: z.int().positive(),
  sequence: z.int().nonnegative(),
}
const snapshot = z
  .strictObject({
    ...envelope,
    type: z.literal('snapshot'),
    state: z.enum(['waiting', 'live', 'paused', 'break', 'finished']),
    round: count.min(1).max(99),
    remaining_ms: z.int().min(0).max(5999000),
    score: z.tuple([count.max(99), count.max(99)]),
    players: z.tuple([player, player]),
  })
  .refine((m) => m.players[0].id !== m.players[1].id)
const event = z.strictObject({
  ...envelope,
  type: z.literal('event'),
  event: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('hit'), actor: id, target: id, damage: count.min(1) }),
    z.strictObject({ kind: z.literal('elimination'), actor: id, target: id }),
    z.strictObject({ kind: z.literal('round_start') }),
    z.strictObject({ kind: z.literal('round_end'), winner: id.nullable() }),
    z.strictObject({ kind: z.literal('match_end'), winner: id.nullable() }),
  ]),
})
export const message = z.discriminatedUnion('type', [snapshot, event])
export type Snapshot = z.infer<typeof snapshot>
export type Player = Snapshot['players'][number]
export type GameEvent = z.infer<typeof event>
export type Frame = z.infer<typeof message>
export const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('take'), scene: z.enum(scenes) }),
  z.strictObject({ action: z.literal('auto'), enabled: z.boolean() }),
  z.strictObject({
    action: z.literal('demo'),
    op: z.enum(['reset', 'pause', 'resume', 'hit1', 'hit2', 'endRound', 'finish', 'drop', 'restore']),
  }),
])
export type Command = z.infer<typeof command>
export type DemoOp = Extract<Command, { action: 'demo' }>['op']
export type VideoStatus = 'unknown' | 'missing' | 'playing' | 'stopped'
export type ObsState = {
  status: 'off' | 'connecting' | 'connected' | 'offline'
  program: string | null
  error: string | null
  inputs: Partial<Record<Source, VideoStatus>>
}
export interface View {
  rehearsal: boolean
  mode: 'mock' | 'external'
  scene: Scene
  auto: boolean
  health: 'waiting' | 'ok' | 'offline' | 'stale' | 'syncing'
  match: Snapshot | null
  events: GameEvent[]
  cue: GameEvent | null
  rejected: number
  delay: number
  obs: ObsState
}
