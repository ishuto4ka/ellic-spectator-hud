import { useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  Aperture,
  Clapperboard,
  Play,
  Pause,
  Flag,
  RotateCcw,
  Unplug,
  Zap,
  Radio,
  MonitorPlay,
  Video,
  Crosshair,
  Columns2,
  Trophy,
  Box,
  Clock3,
  CircleDot,
} from 'lucide-react'
import type { Command, DemoOp, View } from '../shared/protocol'
import { type Scene, scenes, titles, sources } from '../shared/scenes'
import { Stage, eventText, healthLabel, clock } from './Stage'

const icons = [Video, Video, Crosshair, Crosshair, Box, Columns2, Trophy, Clock3]
const obsText = {
  connected: 'Подключена',
  connecting: 'Подключение',
  offline: 'Нет связи',
  off: 'Выключена',
}
const videoText = {
  playing: 'Идёт видео',
  stopped: 'Остановлен',
  unknown: 'Нет данных',
  missing: 'Отсутствует',
}
export function Director({
  view: v,
  online,
  send,
}: {
  view: View
  online: boolean
  send: (c: Command) => void
}) {
  const [picked, pick] = useState<Scene | null>(null)
  const [recording, setRecording] = useState(false)
  const scene = picked ?? v.scene
  const mock = v.mode === 'mock'
  const m = v.match
  const health = online ? v.health : 'offline'
  const demo = (op: DemoOp) => send({ action: 'demo', op })
  const disabled = !online || health !== 'ok'
  const onProgram = v.obs.status === 'off' || v.obs.program === v.scene
  return (
    <main className="console">
      <div className="wrap">
        <header>
          <img src="/mark.svg" alt="" />
          <b>ELLIC</b>
          <span>Spectator HUD</span>
          <div className={'chip ' + (mock ? 'yellow' : 'green')}>
            {mock ? 'Демо-матч' : 'Внешние данные'}
          </div>
          <nav>
            <a href={recording ? '/demo?reel=1' : '/demo'} target="_blank" rel="noreferrer">
              Просмотр <ArrowUpRight />
            </a>
            <a href="/hud" target="_blank" rel="noreferrer">
              HUD для OBS <ArrowUpRight />
            </a>
          </nav>
        </header>
        <div className="columns">
          <div>
            <div className="strip">
              <h2>
                <MonitorPlay /> Предпросмотр
              </h2>
              {v.rehearsal ? (
                <label>
                  <input
                    type="checkbox"
                    checked={recording}
                    onChange={(e) => setRecording(e.target.checked)}
                  />
                  Локальная запись
                </label>
              ) : (
                <span className="mono">{scene}　 /　 1080p</span>
              )}
            </div>
            <div className="monitor">
              <Stage preview recording={recording} scene={scene} view={v} online={online} />
            </div>
            <div className="takebar">
              <div className="program">
                <span />
                <div>
                  <small>{v.obs.status === 'off' ? 'ВЫХОД HUD' : 'ПРОГРАММА OBS'}</small>
                  <b>{onProgram ? titles[v.scene] : (v.obs.program ?? 'Не подтверждена')}</b>
                </div>
              </div>
              <button
                className="primary"
                disabled={
                  !online ||
                  (onProgram && scene === v.scene) ||
                  !['off', 'connected'].includes(v.obs.status)
                }
                onClick={() => {
                  send({ action: 'take', scene })
                  pick(null)
                }}
              >
                Переключить <ArrowRight />
              </button>
            </div>
            <div className="strip">
              <h2>
                <Clapperboard /> Сцены
              </h2>
              <label>
                <input
                  type="checkbox"
                  checked={v.auto}
                  disabled={!online}
                  onChange={(e) => send({ action: 'auto', enabled: e.target.checked })}
                />
                Автопереходы
              </label>
            </div>
            <div className="scenes">
              {scenes.map((s, i) => {
                const Icon = icons[i]
                return (
                  <button
                    key={s}
                    data-pick={s}
                    className={s === scene ? 'picked' : ''}
                    onClick={() => pick(s === v.scene ? null : s)}
                  >
                    <div>
                      <Icon />
                      {onProgram && s === v.scene ? (
                        <span className="program-dot" />
                      ) : (
                        <small>0{i + 1}</small>
                      )}
                    </div>
                    {titles[s]}
                  </button>
                )
              })}
            </div>
          </div>
          <aside>
            <div className="strip">
              <h2>
                <Radio /> Состояние
              </h2>
              <span className={'dot ' + (health === 'ok' ? 'green' : 'yellow')}>
                {healthLabel[health]}
              </span>
            </div>
            <div className="panel readout">
              <div>
                Источник <b>{mock ? 'Mock Server' : 'Внешний WS'}</b>
              </div>
              <div>
                Снимок <b>#{m?.sequence ?? '—'}</b>
              </div>
              <div>
                Отклонено <b>{v.rejected}</b>
              </div>
              <div>
                Задержка HUD <b>{v.delay} мс</b>
              </div>
              <div>
                OBS WebSocket <b>{obsText[v.obs.status]}</b>
              </div>
              {v.obs.error && <p className="yellow">{v.obs.error}</p>}
            </div>
            {mock && (
              <>
                <div className="strip">
                  <h2>
                    <Aperture /> Демо-матч
                  </h2>
                  <span className="mono">{m ? clock(m.remaining_ms) : '—'}</span>
                </div>
                <div className="panel controls">
                  <button
                    disabled={disabled || !['live', 'paused'].includes(m?.state ?? '')}
                    onClick={() => demo(m?.state === 'paused' ? 'resume' : 'pause')}
                  >
                    {m?.state === 'paused' ? (
                      <>
                        <Play />
                        Продолжить
                      </>
                    ) : (
                      <>
                        <Pause />
                        Пауза
                      </>
                    )}
                  </button>
                  <button disabled={!online} onClick={() => demo('reset')}>
                    <RotateCcw />
                    Новый матч
                  </button>
                  <button
                    className="cyan"
                    disabled={disabled || m?.state !== 'live'}
                    onClick={() => demo('hit1')}
                  >
                    <Zap />
                    Выстрел 01
                  </button>
                  <button
                    className="pink"
                    disabled={disabled || m?.state !== 'live'}
                    onClick={() => demo('hit2')}
                  >
                    <Zap />
                    Выстрел 02
                  </button>
                  <button disabled={disabled || m?.state !== 'live'} onClick={() => demo('endRound')}>
                    <Flag />
                    Конец раунда
                  </button>
                  <button disabled={disabled || m?.state === 'finished'} onClick={() => demo('finish')}>
                    <Trophy />
                    Завершить
                  </button>
                  <button
                    disabled={!online}
                    onClick={() => demo(health === 'offline' ? 'restore' : 'drop')}
                  >
                    <Unplug />
                    {health === 'offline' ? 'Восстановить связь' : 'Оборвать связь на 5 с'}
                  </button>
                </div>
              </>
            )}
            <div className="strip">
              <h2>
                <Video /> Видеоисточники
              </h2>
              <span className="mono">OBS</span>
            </div>
            <div className="panel readout">
              {sources.map((s) => {
                const state = v.obs.inputs[s] ?? 'unknown'
                return (
                  <div key={s}>
                    <b>{s}</b>
                    <span
                      className={
                        'dot ' + (state === 'unknown' ? '' : state === 'playing' ? 'green' : 'yellow')
                      }
                    >
                      {videoText[state]}
                    </span>
                  </div>
                )
              })}
            </div>
            <div className="strip">
              <h2>
                <CircleDot /> События
              </h2>
            </div>
            <div className="panel log">
              {m && v.events.length
                ? v.events.slice(0, 5).map((e) => (
                    <div key={e.sequence}>
                      <small>#{e.sequence}</small> {eventText(e, m)}
                    </div>
                  ))
                : 'Пока нет событий'}
            </div>
          </aside>
        </div>
      </div>
    </main>
  )
}
