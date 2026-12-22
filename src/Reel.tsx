import { useEffect, useRef, useState } from 'react'
import { layout, type Source, type Scene } from '../shared/scenes'
import './reel.css'

// Time ranges refer to the supplied portrait montage, excluding pans, fades and CAD.
const clips: Partial<Record<Source, [number, number]>> = {
  CAM_01: [0.15, 11.5],
  HMD_01: [13, 18.5],
  UE_AR: [19.2, 24.8],
}
function Clip({ source, url }: { source: Source; url: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const backdrop = useRef<HTMLCanvasElement>(null)
  const [failed, fail] = useState(false)
  const segment = clips[source]
  useEffect(() => {
    const video = ref.current
    const ctx = backdrop.current?.getContext('2d')
    if (!video || !ctx || !segment) return
    const [start, end] = segment
    let frame = 0,
      stopped = false
    function render() {
      if (stopped || !video || !ctx) return
      if (video.currentTime >= end) video.currentTime = start
      if (
        video.readyState >= 2 &&
        !video.seeking &&
        video.currentTime >= start &&
        video.currentTime < end
      ) {
        ctx.drawImage(video, 0, 0, 160, 90)
        video.style.visibility = 'visible'
      }
      frame = video.requestVideoFrameCallback(render)
    }
    video.onloadedmetadata = () => {
      if (video.duration < end) {
        fail(true)
        return
      }
      video.currentTime = start
      video.play().catch(() => {
        if (!stopped) fail(true)
      })
      frame = video.requestVideoFrameCallback(render)
    }
    video.onerror = () => fail(true)
    video.src = url
    return () => {
      stopped = true
      video.onloadedmetadata = null
      video.onerror = null
      video.cancelVideoFrameCallback(frame)
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }, [url, segment])
  if (!segment || failed)
    return (
      <div className="technical">
        {source}　 /　 {failed ? 'Ошибка видео' : 'Нет записи'}
      </div>
    )
  return (
    <div className={'recording ' + source}>
      <canvas width={160} height={90} ref={backdrop} />
      <video muted playsInline ref={ref} />
    </div>
  )
}
export function Reel({ scene }: { scene: Scene }) {
  const [url, setURL] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let objectURL = ''
    fetch('/rehearsal.mp4', { headers: { 'X-ELLIC-Preview': '1' }, signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw Error()
        return res.blob()
      })
      .then((blob) => {
        if (!controller.signal.aborted) {
          objectURL = URL.createObjectURL(blob)
          setURL(objectURL)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setURL('error')
      })
    return () => {
      controller.abort()
      if (objectURL) URL.revokeObjectURL(objectURL)
    }
  }, [])
  return (
    <>
      {layout[scene].map((s) => (
        <div key={s.source} style={{ left: s.x, top: s.y, width: s.width, height: s.height }}>
          {url && url !== 'error' ? (
            <Clip url={url} source={s.source} />
          ) : (
            <div className="technical">{url ? 'Ошибка записи' : 'Загрузка…'}</div>
          )}
        </div>
      ))}
    </>
  )
}
