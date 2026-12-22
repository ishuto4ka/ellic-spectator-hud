import OBSWebSocket from 'obs-websocket-js/json'
import type { ObsState, VideoStatus } from '../shared/protocol'
import { scenes, sources, type Scene, type Source } from '../shared/scenes'

export class Obs {
  private socket = new OBSWebSocket()
  private busy = false
  private timer?: NodeJS.Timeout
  readonly state: ObsState = { status: 'off', program: null, error: null, inputs: {} }
  constructor(
    private url: string,
    private password: string,
    private follow: (s: Scene) => void,
  ) {
    this.socket.on('ConnectionClosed', () => {
      this.state.status = 'offline'
      this.state.inputs = {}
      this.state.program = null
    })
    this.socket.on('CurrentProgramSceneChanged', (e) => this.program(e.sceneName))
  }
  private program(name: string) {
    this.state.program = name
    if (scenes.includes(name as Scene)) {
      this.follow(name as Scene)
      this.state.error = null
    } else this.state.error = 'В OBS выбрана сцена вне набора ELLIC'
  }
  private async media(source: Source): Promise<VideoStatus> {
    try {
      const { mediaState } = await this.socket.call('GetMediaInputStatus', { inputName: source })
      if (mediaState === 'OBS_MEDIA_STATE_PLAYING') return 'playing'
      if (
        [
          'OBS_MEDIA_STATE_STOPPED',
          'OBS_MEDIA_STATE_ENDED',
          'OBS_MEDIA_STATE_ERROR',
          'OBS_MEDIA_STATE_PAUSED',
        ].includes(mediaState)
      )
        return 'stopped'
    } catch {
      /* Not every capture device exposes a media state. */
    }
    return 'unknown'
  }
  private async poll() {
    if (this.busy) return
    this.busy = true
    try {
      if (this.state.status !== 'connected') {
        this.state.status = 'connecting'
        await this.socket.connect(this.url, this.password, { rpcVersion: 1 })
        this.state.status = 'connected'
        this.state.error = null
        const result = await this.socket.call('GetCurrentProgramScene')
        this.program(result.currentProgramSceneName)
      }
      const { inputs } = await this.socket.call('GetInputList')
      const states = await Promise.all(
        sources.map(async (s) => [
          s,
          inputs.some((i) => i.inputName === s) ? await this.media(s) : 'missing',
        ]),
      )
      if (this.state.status === 'connected') this.state.inputs = Object.fromEntries(states)
    } catch {
      this.state.status = 'offline'
      this.state.error = 'Проверьте OBS WebSocket и настройки сервера'
      this.state.inputs = {}
      await this.socket.disconnect().catch(() => {})
    } finally {
      this.busy = false
    }
  }
  start() {
    void this.poll()
    this.timer = setInterval(() => void this.poll(), 3000)
  }
  stop() {
    clearInterval(this.timer)
    void this.socket.disconnect()
  }
  async take(scene: Scene) {
    if (this.state.status === 'off') return this.follow(scene)
    if (this.state.status !== 'connected') {
      this.state.error = 'OBS недоступна. Смена программы не подтверждена'
      return
    }
    try {
      await this.socket.call('SetCurrentProgramScene', { sceneName: scene })
      this.program(scene)
    } catch {
      this.state.error = 'OBS не подтвердила переход на ' + scene
    }
  }
}
