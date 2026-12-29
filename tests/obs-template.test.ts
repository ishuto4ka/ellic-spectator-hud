import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { layout, scenes, sources } from '../shared/scenes.ts'

interface SceneItem {
  name: string
  source_uuid: string
  visible: boolean
  locked: boolean
  pos: { x: number; y: number }
  bounds: { x: number; y: number }
  crop_left: number
  crop_right: number
}

interface ObsSource {
  name: string
  uuid: string
  id: string
  settings: {
    url?: string
    width?: number
    height?: number
    is_local_file?: boolean
    shutdown?: boolean
    restart_when_active?: boolean
    items?: SceneItem[]
  }
}

const collection = JSON.parse(
  readFileSync(new URL('../obs/ELLIC-Spectator-HUD-Template.json', import.meta.url), 'utf8'),
) as { sources: ObsSource[] }
const manifest = new Map(collection.sources.map((source) => [source.name, source]))

function getSource(name: string) {
  const source = manifest.get(name)
  assert.ok(source, 'Missing OBS source: ' + name)
  return source
}

function getItems(name: string) {
  const items = getSource(name).settings.items
  assert.ok(items, 'Missing scene items: ' + name)
  return items
}

test('one replaceable persistent browser source per shared video input', () => {
  for (const id of sources) {
    const source = getSource(id)
    assert.equal(source.id, 'browser_source')
    assert.equal(source.settings.url, 'http://127.0.0.1:4173/obs/test-signal.html?input=' + id)
    assert.equal(source.settings.width, 1920)
    assert.equal(source.settings.height, 1080)
    assert.equal(source.settings.is_local_file, false)
    assert.equal(source.settings.shutdown, false)
    assert.equal(source.settings.restart_when_active, false)
    const items = getItems('IN_' + id)
    assert.equal(items.length, 1)
    assert.equal(items[0].source_uuid, source.uuid)
    assert.equal(items[0].name, id)
    assert.deepEqual(items[0].pos, { x: 0, y: 0 })
    assert.deepEqual(items[0].bounds, { x: 1920, y: 1080 })
    assert.ok(items[0].visible && items[0].locked)
  }
})

test('all eight layouts use shared input scenes underneath the fixed HUD', () => {
  for (const scene of scenes) {
    const items = getItems(scene)
    assert.equal(items.length, layout[scene].length + 1)
    const hud = items.at(-1)!
    assert.equal(hud.name, 'HUD_' + scene)
    assert.ok(hud.visible && hud.locked)
    assert.deepEqual(hud.pos, { x: 0, y: 0 })
    assert.deepEqual(hud.bounds, { x: 1920, y: 1080 })
    assert.equal(getSource(hud.name).settings.url, 'http://127.0.0.1:4173/hud?scene=' + scene)
    for (const [index, slot] of layout[scene].entries()) {
      const item = items[index]
      assert.equal(item.name, 'IN_' + slot.source)
      assert.equal(item.source_uuid, getSource(item.name).uuid)
      assert.ok(item.visible && item.locked)
      assert.deepEqual(item.pos, { x: slot.x, y: slot.y })
      assert.deepEqual(item.bounds, { x: slot.width, y: slot.height })
      const expectedCrop = slot.width === 960 ? 480 : 0
      assert.equal(item.crop_left, expectedCrop)
      assert.equal(item.crop_right, expectedCrop)
    }
  }
})
