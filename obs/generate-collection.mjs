import { writeFileSync } from 'node:fs'
import { layout, scenes, sources } from '../shared/scenes.ts'

const origin = 'http://127.0.0.1:4173'
const full = { x: 0, y: 0, width: 1920, height: 1080 }
const manifest = []

function source(name, id, settings) {
  const suffix = String(manifest.length + 1).padStart(12, '0')
  const entry = {
    name,
    id,
    versioned_id: id,
    uuid: 'b98cef42-c4d1-46cf-a546-' + suffix,
    settings,
    enabled: true,
    muted: true,
    mixers: 0,
    volume: 1,
  }
  manifest.push(entry)
  return entry
}

function browser(name, route, { keepAlive = false } = {}) {
  return source(name, 'browser_source', {
    url: origin + route,
    width: 1920,
    height: 1080,
    is_local_file: false,
    fps_custom: true,
    fps: 30,
    shutdown: !keepAlive,
    restart_when_active: false,
    reroute_audio: true,
  })
}

function scene(name, tracks) {
  const items = tracks.map(([input, rect], index) => {
    const crop = rect.width === 960 ? 480 : 0
    return {
      name: input.name,
      source_uuid: input.uuid,
      id: index + 1,
      visible: true,
      locked: true,
      rot: 0,
      align: 5,
      bounds_type: 1,
      bounds_align: 0,
      pos: { x: rect.x, y: rect.y },
      scale: { x: 1, y: 1 },
      bounds: { x: rect.width, y: rect.height },
      crop_left: crop,
      crop_right: crop,
      crop_top: 0,
      crop_bottom: 0,
    }
  })
  return source(name, 'scene', { id_counter: items.length, custom_size: false, items })
}

const inputs = Object.fromEntries(
  sources.map((id) => {
    const signal = browser(id, '/obs/test-signal.html?input=' + id, { keepAlive: true })
    return [id, scene('IN_' + id, [[signal, full]])]
  }),
)

for (const name of scenes) {
  const hud = browser('HUD_' + name, '/hud?scene=' + name)
  const video = layout[name].map((slot) => [inputs[slot.source], slot])
  scene(name, [...video, [hud, full]])
}

scene('REHEARSAL_DEMO', [[browser('ELLIC_DEMO', '/demo'), full]])
const order = [...scenes, 'REHEARSAL_DEMO', ...sources.map((id) => 'IN_' + id)]
const collection = {
  name: 'ELLIC Spectator HUD Template v2',
  sources: manifest,
  groups: [],
  scene_order: order.map((name) => ({ name })),
  canvases: [],
  current_scene: 'ARENA_CAM_01',
  current_program_scene: 'ARENA_CAM_01',
  transitions: [],
  transition_duration: 200,
  preview_locked: true,
  version: 2,
}

writeFileSync(new URL('./ELLIC-Spectator-HUD-Template.json', import.meta.url), JSON.stringify(collection, null, 2) + '\n')
