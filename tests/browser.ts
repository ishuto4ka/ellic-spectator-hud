import { chromium, type Page } from 'playwright-core'
import { PNG } from 'pngjs'
import { strict as assert } from 'node:assert'
import { type Scene, layout } from '../shared/scenes'
import { start } from './start'

const capture = process.argv.includes('--capture')
const errors: string[] = []
const channel = process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome')
const browser = await chromium.launch({ channel, headless: true, args: ['--enable-unsafe-swiftshader'] })
const app = await start()
async function open(path: string) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.setDefaultTimeout(15000)
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(app.base + path)
  await page.waitForSelector('.stage[data-health="ok"]')
  await page.evaluate(() => document.fonts.ready)
  return page
}
async function shot(page: Page, name: string, fullPage = false) {
  if (!capture) return
  await page.screenshot({ path: 'design/mockups/' + name + '.png', fullPage, omitBackground: true })
}
try {
  const desk = await open('/')
  const hud = await open('/hud')
  const demo = await open('/demo')
  await demo.waitForSelector('canvas')
  const click = (name: string) => desk.getByRole('button', { name, exact: true }).click()
  const select = async (scene: Scene) => {
    await desk.locator('[data-pick="' + scene + '"]').click()
    await desk.waitForSelector('.stage[data-scene="' + scene + '"]')
    await click('Переключить')
    await hud.waitForSelector('.stage[data-scene="' + scene + '"]')
    await demo.waitForSelector('.stage[data-scene="' + scene + '"]')
    assert.equal(await hud.locator('.slot').count(), layout[scene].length)
  }
  await click('Новый матч')
  await hud.waitForFunction(() => document.querySelector('.digits span')?.textContent === '01:00')
  const before = await hud.locator('.bars').allTextContents()
  await click('Выстрел 01')
  await hud.waitForFunction(
    (prev) => document.querySelectorAll('.bars')[1].textContent !== prev,
    before[1],
  )
  assert.notEqual(await hud.locator('.bars').first().textContent(), before[0])
  await click('Пауза')
  await hud.getByText('Пауза', { exact: true }).waitFor()
  const stats = await hud.locator('.bars,.digits').allTextContents()
  const rect = await hud.locator('.stage').boundingBox()
  assert.deepEqual(rect, { x: 0, y: 0, width: 1920, height: 1080 })
  assert.equal(await hud.locator('canvas').count(), 0)
  const png = PNG.sync.read(await hud.screenshot({ omitBackground: true }))
  const alpha = (x: number, y: number) => png.data[4 * (y * png.width + x) + 3]
  assert.equal(alpha(960, 540), 0, 'Arena alpha')
  assert.equal(alpha(205, 800), 0, 'POV 1 alpha')
  assert.equal(alpha(1670, 800), 0, 'POV 2 alpha')
  assert.ok(alpha(900, 100) > 200, 'Opaque scoreboard')
  console.log('PASS 1920x1080, alpha, ammo, HP and pause')
  await select('ARENA_CAM_02')
  assert.deepEqual(await hud.locator('.bars,.digits').allTextContents(), stats)
  await click('Оборвать связь на 5 с')
  await hud.waitForSelector('[data-health="offline"]')
  await demo.waitForSelector('[data-health="offline"] .warning')
  await demo.waitForFunction(() => getComputedStyle(document.querySelector('.warning')!).opacity === '1')
  assert.deepEqual(await hud.locator('.bars,.digits').allTextContents(), stats)
  await shot(demo, 'data-loss')
  await hud.waitForSelector('[data-health="ok"]')
  await hud.reload()
  await hud.waitForSelector('[data-health="ok"]')
  assert.deepEqual(await hud.locator('.bars,.digits').allTextContents(), stats)
  console.log('PASS scene continuity, reconnect, restored snapshot and reload')
  await click('Продолжить')
  await click('Конец раунда')
  await hud.waitForFunction(() => document.querySelector('.phase')?.textContent?.includes('02'))
  await select('ARENA_CAM_01')
  for (const name of ['Выстрел 01', 'Выстрел 02', 'Выстрел 01', 'Выстрел 02']) await click(name)
  await hud.waitForSelector('.cue')
  await demo.waitForTimeout(420)
  await shot(demo, 'arena-cam-01')
  await shot(hud, 'transparent-hud')
  await shot(desk, 'director', true)
  for (const s of [
    'ARENA_CAM_02',
    'PILOT_01_POV',
    'PILOT_02_POV',
    'AR_SPECTATOR',
    'SPLIT_REALITY',
    'STANDBY',
  ] as const) {
    await select(s)
    await demo.waitForTimeout(300)
    if (s === 'SPLIT_REALITY') {
      const split = PNG.sync.read(await demo.screenshot())
      for (const x of [0, 960]) {
        const colors = new Set<number>()
        for (let i = 100; i < 880; i += 8)
          for (let j = 390; j < 660; j += 8) colors.add(split.data.readUInt32BE((j * 1920 + x + i) * 4))
        assert.ok(colors.size > 50, 'Both halves must show the arena')
      }
    }
    await shot(demo, s.toLowerCase().replaceAll('_', '-'))
  }
  await desk.getByRole('checkbox').click()
  await desk.waitForSelector('input:checked')
  await click('Завершить')
  await hud.waitForSelector('[data-scene="MATCH_RESULTS"] .verdict')
  await demo.waitForSelector('[data-scene="MATCH_RESULTS"] .verdict')
  assert.match(await hud.locator('.verdict').innerText(), /ПОБЕДИТЕЛЬ/i)
  await shot(demo, 'match-results')
  await select('ARENA_CAM_01')
  assert.equal(await desk.getByRole('checkbox').isChecked(), false)
  await hud.setViewportSize({ width: 1280, height: 800 })
  await hud.waitForFunction(
    () => Math.round(document.querySelector('.stage')!.getBoundingClientRect().width) === 1280,
  )
  assert.equal(Math.round((await hud.locator('.stage').boundingBox())!.height), 720)
  console.log('PASS 8 scenes, auto results, manual override and scaled 16:9')
  assert.deepEqual(errors, [])
  console.log('PASS no page or console errors')
} finally {
  await browser.close()
  app.close()
}
