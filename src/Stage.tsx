import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import {
  Activity,
  BatteryMedium,
  Crosshair,
  Gauge,
  RadioTower,
  SignalZero,
  Skull,
  Trophy,
  WifiOff,
  Zap,
} from 'lucide-react'
import type { GameEvent, Player, Snapshot, View } from '../shared/protocol'
import { layout, titles, type Scene } from '../shared/scenes'

import { Reel } from './Reel'
const Arena = lazy(() => import('./Arena'))
const states = {
  live: 'В бою',
  paused: 'Пауза',
  break: 'Перерыв',
  finished: 'Завершён',
  waiting: 'Ожидание',
}
export const healthLabel = {
  ok: 'В норме',
  offline: 'Нет связи',
  syncing: 'Синхронизация',
  waiting: 'Нет данных',
  stale: 'Данные устарели',
}
export const pad = (n: number) => String(n).padStart(2, '0')
export function clock(ms: number) {
  const seconds = Math.ceil(ms / 1000)
  return pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60)
}
export function eventText(e: GameEvent, m: Snapshot) {
  const name = (id: string) => m.players.find((p) => p.id === id)?.name ?? '—'
  const action = e.event
  switch (action.kind) {
    case 'hit':
      return name(action.actor) + '　→　' + name(action.target) + '　−' + action.damage + ' HP'
    case 'elimination':
      return name(action.actor) + '　 /　 Уничтожение　 /　 ' + name(action.target)
    case 'round_start':
      return 'Начало раунда'
    case 'round_end':
      return 'Раунд завершён　 /　 ' + (action.winner ? name(action.winner) : 'Ничья')
    case 'match_end':
      return 'Матч завершён　 /　 ' + (action.winner ? name(action.winner) : 'Ничья')
  }
}
function Avatar({ player: p, side }: { player: Player; side: number }) {
  const [failed, setFailed] = useState('')
  if (p.avatar && failed !== p.avatar)
    return <img className="avatar" alt="" src={p.avatar} onError={() => setFailed(p.avatar!)} />
  return (
    <svg className="avatar" viewBox="0 0 100 100" fill="currentColor" aria-hidden>
      <path d="M0 0H100V100H0Z" opacity=".14" />
      <path d="M-5 75L68 0H87L0 90ZM13 100L100 10V19L22 100Z" opacity=".18" />
      <g transform={side ? 'translate(100) scale(-1 1)' : undefined}>
        <path
          d="M4 100L12 87L32 78L32 69L19 51L19 33L33 13L59 8L78 15L88 36L83 65L70 78L73 84L94 96L96 100"
          fill="#060d17"
        />
        <path d="M23 33L34 16L57 11L76 18L84 31L56 30L42 36Z" />
        <path d="M31 26L39 18L59 14L67 17L46 20Z" fill="white" />
        <path d="M48 38L58 34L85 35L81 48L63 53Z" fill="#defaff" />
        <path d="M49 40L80 41L77 46L61 49Z" />
        <path d="M24 39L39 39L55 57L48 68L29 59L23 51ZM55 69L62 58L80 53L77 64L69 73Z" />
        <path d="M29 43H36L43 51L39 56L30 53Z" fill="#162435" />
        <path d="M9 99L18 89L34 83L60 100ZM74 99L72 88L87 99Z" opacity=".75" />
        <path d="M37 68L65 80L64 88L38 78Z" fill="#a4bdcf" />
      </g>
    </svg>
  )
}
function Pilot({ p, i }: { p: Player; i: number }) {
  return (
    <section className={'pilot plate side' + i}>
      <Avatar player={p} side={i} />
      <div className="detail">
        <div className="who">
          <b>{p.name}</b>
          <span>0{i + 1}</span>
        </div>
        <div className="stats">
          <strong>{p.points} ОЧК.</strong>
          <i /> K {p.kills} <i /> D {p.deaths}
        </div>
        <div className={'hp' + (p.hp <= p.max_hp * 0.2 ? ' low' : '')}>
          <div style={{ width: (100 * p.hp) / p.max_hp + '%' }} />
        </div>
        <div className="bars">
          <span>
            HP <b>{p.hp}</b> / {p.max_hp}
          </span>
          <span>
            AMMO <b>{p.ammo}</b> / {p.max_ammo}
          </span>
        </div>
      </div>
    </section>
  )
}
function Telemetry({ p, i }: { p: Player; i: number }) {
  const t = p.telemetry
  return (
    <div className={'tele plate side' + i}>
      <div>
        <small>
          <Gauge /> КМ/Ч
        </small>
        {t?.speed_kmh?.toFixed(1) ?? '—'}
      </div>
      <div>
        <small>
          <BatteryMedium /> ЗАРЯД
        </small>
        {t?.battery_pct == null ? '—' : t.battery_pct + '%'}
      </div>
      <div>
        <small>
          <Activity /> ПИНГ
        </small>
        {t?.ping_ms == null ? '—' : t.ping_ms + ' мс'}
      </div>
    </div>
  )
}
function Board({ m }: { m: Snapshot }) {
  return (
    <>
      {m.players.map((p, i) => (
        <Pilot key={p.id} p={p} i={i} />
      ))}
      <section className="score plate">
        <div className="league">
          <img src="/mark.svg" alt="" /> ELLIC ROBOTICS
        </div>
        <div className="digits">
          <b>{m.score[0]}</b>
          <span className={m.remaining_ms <= 10000 && m.state === 'live' ? 'urgent' : ''}>
            {clock(m.remaining_ms)}
          </span>
          <b>{m.score[1]}</b>
        </div>
        <div className="phase">
          РАУНД {pad(m.round)} <i /> <em>{states[m.state]}</em>
        </div>
      </section>
    </>
  )
}
function Slate({ results, m }: { results: boolean; m: Snapshot | null }) {
  const done = m?.state === 'finished'
  const winner = !m || m.score[0] === m.score[1] ? -1 : m.score[0] > m.score[1] ? 0 : 1
  return (
    <section className="slate">
      <div className="league">
        <img src="/mark.svg" alt="" /> ELLIC ROBOTICS
      </div>
      {results && m ? (
        <>
          <h1>{done ? 'Итоги матча' : 'Текущий счёт'}</h1>
          <div className="ranking">
            {m.players.map((p, i) => (
              <div key={i} className={'side' + i}>
                <Avatar player={p} side={i} />
                <b>{p.name}</b>
                <strong>{m.score[i]}</strong>
                <div>
                  {p.points} ОЧК.　 /　 K {p.kills}　 /　 D {p.deaths}
                </div>
              </div>
            ))}
          </div>
          <div className={'verdict side' + winner}>
            {done ? (
              <>
                <Trophy />
                {winner === -1 ? 'Ничья' : 'Победитель　 /　 ' + m.players[winner].name}
              </>
            ) : (
              'Матч продолжается'
            )}
          </div>
        </>
      ) : (
        <>
          <h1>
            ELLIC<span> / </span>MECH SPORT
          </h1>
          <div className="waiting">
            <RadioTower /> {results ? 'Ждём данные матча' : 'Скоро в эфире'}
          </div>
          {m && (
            <div className="duel">
              <b>{m.players[0].name}</b> VS <b>{m.players[1].name}</b>
            </div>
          )}
        </>
      )}
      <div className="sign">SPECTATOR　 /　 ROBOTICS LEAGUE</div>
    </section>
  )
}
export function Stage({
  scene,
  view: v,
  online,
  preview,
  recording = false,
}: {
  scene: Scene
  view: View
  online: boolean
  preview: boolean
  recording?: boolean
}) {
  const m = v.match
  const mock = v.mode === 'mock'
  const reel = recording && v.rehearsal && mock && preview
  const slate = !layout[scene].length
  const health = online ? v.health : 'offline'
  const cue = v.cue
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const scale = () => el.style.setProperty('--scale', String(el.getBoundingClientRect().width / 1920))
    const observer = new ResizeObserver(scale)
    observer.observe(el)
    scale()
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={ref} className="viewport">
      <div
        className="stage"
        data-scene={scene}
        data-health={health}
        data-reel={reel && !slate ? 'true' : undefined}
      >
        {slate ? (
          <Slate m={m} results={scene === 'MATCH_RESULTS'} />
        ) : (
          <>
            {reel && <Reel scene={scene} />}
            {preview && mock && !reel && (
              <Suspense fallback={null}>
                <Arena scene={scene} live={m?.state === 'live' && health === 'ok'} />
              </Suspense>
            )}
            {layout[scene].map(({ source, x, y, width, height }) => {
              const i = source === 'HMD_02' ? 1 : 0
              const pip = height < 1080
              const status = v.obs.inputs[source]
              const missing = status === 'missing' || status === 'stopped'
              return (
                <div
                  key={source}
                  className={'slot side' + i + (pip ? ' inset' : '')}
                  style={{ left: x, top: y, width, height }}
                >
                  {missing && !(preview && mock) ? (
                    <div className="missing">
                      <SignalZero /> {source}　 /　 Нет сигнала
                    </div>
                  ) : (
                    preview && !mock && <div className="technical">{source}　 /　 Видео в OBS</div>
                  )}
                  {pip && (
                    <div className="pov">
                      <Crosshair size={17} /> POV　 /　 0{i + 1}
                    </div>
                  )}
                  {preview && mock && !reel && source.startsWith('HMD') && (
                    <div className="reticle">
                      <Crosshair size={pip ? 45 : 82} strokeWidth={1} />
                    </div>
                  )}
                </div>
              )
            })}
            {scene === 'SPLIT_REALITY' && (
              <div className="split">
                <span>CAM 01</span>
                <span>UE　/　AR</span>
              </div>
            )}
            {m && (
              <>
                <Board m={m} />
                {m.players.map((p, i) => (
                  <Telemetry key={p.id} p={p} i={i} />
                ))}
              </>
            )}
            <div className="camera plate">
              <span /> {titles[scene]}
            </div>
            {cue && m && health === 'ok' && (
              <div key={cue.sequence} className="cue plate">
                {cue.event.kind === 'elimination' ? <Skull /> : <Zap />}
                {eventText(cue, m)}
              </div>
            )}
            <div className="brand">
              <img src="/mark.svg" alt="" /> ELLIC <i /> MECH SPORT
            </div>
          </>
        )}
        {health !== 'ok' && (
          <div className="warning">
            <WifiOff />
            {healthLabel[health]}
          </div>
        )}
        {mock && (
          <div className="demo-tag">
            {reel && !slate
              ? 'ЗАПИСЬ　 /　 MOCK'
              : preview && !slate
                ? 'ДЕМО　 /　 3D-МАКЕТ'
                : 'ДЕМО　 /　 MOCK'}
          </div>
        )}
      </div>
    </div>
  )
}
