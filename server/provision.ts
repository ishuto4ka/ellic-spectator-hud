import type OBSWebSocket from 'obs-websocket-js/json'
import { scenes, layout, sources, type Slot } from '../shared/scenes'

export function transform(slot: Slot) {
  return {
    alignment: 5,
    positionX: slot.x,
    positionY: slot.y,
    rotation: 0,
    boundsType: 'OBS_BOUNDS_STRETCH',
    boundsWidth: slot.width,
    boundsHeight: slot.height,
    cropLeft: slot.width === 960 ? 480 : 0,
    cropRight: slot.width === 960 ? 480 : 0,
    cropTop: 0,
    cropBottom: 0,
  }
}
export function plan(base: string) {
  return scenes.map((sceneName) => ({
    sceneName,
    video: layout[sceneName].map((s) => ({ sourceName: s.source, sceneItemTransform: transform(s) })),
    inputName: 'ELLIC_HUD_' + sceneName,
    url: base + '/hud?scene=' + sceneName,
  }))
}
export async function provision(obs: OBSWebSocket, base: string) {
  const items = plan(base)
  const { baseWidth, baseHeight } = await obs.call('GetVideoSettings')
  if (baseWidth !== 1920 || baseHeight !== 1080) throw Error('Expected base canvas 1920x1080')
  const { scenes: existing } = await obs.call('GetSceneList')
  const { inputs } = await obs.call('GetInputList')
  const names = new Set([...existing.map((s) => s.sceneName), ...inputs.map((s) => s.inputName)])
  const conflicts = items.filter((i) => names.has(i.sceneName) || names.has(i.inputName))
  if (conflicts.length) throw Error('Name collision: ' + conflicts.map((i) => i.sceneName).join(', '))
  const missing = sources.filter((s) => !inputs.some((i) => i.inputName === s))
  if (missing.length) throw Error('Create 1920x1080 inputs first: ' + missing.join(', '))
  const { inputKinds } = await obs.call('GetInputKindList')
  if (!inputKinds.includes('browser_source')) throw Error('Browser Source unavailable')
  for (const item of items) {
    const { sceneName, inputName, url } = item
    await obs.call('CreateScene', { sceneName })
    for (const { sourceName, sceneItemTransform } of item.video) {
      const { sceneItemId } = await obs.call('CreateSceneItem', {
        sceneName,
        sourceName,
        sceneItemEnabled: true,
      })
      await obs.call('SetSceneItemTransform', { sceneName, sceneItemId, sceneItemTransform })
    }
    await obs.call('CreateInput', {
      sceneName,
      inputName,
      inputKind: 'browser_source',
      inputSettings: {
        url,
        width: 1920,
        height: 1080,
        is_local_file: false,
        shutdown: false,
        restart_when_active: false,
      },
      sceneItemEnabled: true,
    })
  }
}
