import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/exo-2/wght.css'
import '@fontsource/russo-one/latin-400.css'
import '@fontsource/russo-one/cyrillic-400.css'
import type { Command, View } from '../shared/protocol'
import { scenes, type Scene } from '../shared/scenes'
import { Stage } from './Stage'
import { Director } from './Director'
import './styles.css'

const overlay = location.pathname === '/hud',
  preview = location.pathname === '/demo'
const fixed = new URLSearchParams(location.search).get('scene') as Scene | null
const director = !overlay && !preview
if (!director) document.title = 'ELLIC · ' + (overlay ? 'HUD' : 'Preview')

function App() {
  const [view, setView] = useState<View>()
  const [online, setOnline] = useState(false)
  const socket = useRef<WebSocket | null>(null)
  useEffect(() => {
    let disposed = false,
      retry = 250,
      timer: number,
      watchdog: number
    function open() {
      const ws = new WebSocket('ws://' + location.host + (director ? '/control' : '/watch'))
      socket.current = ws
      ws.onmessage = (e) => {
        if (disposed) return
        setView(JSON.parse(e.data))
        setOnline(true)
        retry = 250
        clearTimeout(watchdog)
        watchdog = window.setTimeout(() => {
          setOnline(false)
          ws.close()
        }, 3500)
      }
      ws.onclose = () => {
        clearTimeout(watchdog)
        if (disposed) return
        setOnline(false)
        timer = window.setTimeout(open, retry)
        retry = Math.min(5000, 2 * retry)
      }
    }
    open()
    return () => {
      disposed = true
      clearTimeout(timer)
      clearTimeout(watchdog)
      socket.current?.close()
    }
  }, [])
  function send(cmd: Command) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(cmd))
  }
  if (!view) return overlay ? null : <div className="loading">ELLIC　 /　 Подключение…</div>
  if (director) return <Director view={view} online={online} send={send} />
  return (
    <div className="screen">
      <Stage
        view={view}
        online={online}
        preview={preview}
        recording={preview && new URLSearchParams(location.search).get('reel') === '1'}
        scene={fixed && scenes.includes(fixed) ? fixed : view.scene}
      />
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
