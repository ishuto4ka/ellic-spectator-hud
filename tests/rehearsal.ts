import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'
import { start } from './start'

if (existsSync('.env')) process.loadEnvFile('.env')
const file = process.env.REHEARSAL_FILE
if (!file || !existsSync(file)) throw Error('Provide REHEARSAL_FILE in .env')
const app = await start({ REHEARSAL_FILE: file })
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'msedge',
  headless: true,
})
const errors: string[] = []
try {
  assert.equal((await fetch(app.base + '/rehearsal.mp4')).status, 404)
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(app.base)
  await page.getByLabel('Локальная запись').check()
  await page.waitForSelector('video:visible')
  assert.equal(await page.locator('video').count(), 2)
  await page.getByRole('button', { name: 'Выстрел 01' }).click()
  for (const [scene, n] of [
    ['ARENA_CAM_01', 2],
    ['PILOT_01_POV', 1],
    ['AR_SPECTATOR', 1],
    ['SPLIT_REALITY', 2],
  ] as const) {
    await page.goto(app.base + '/demo?reel=1&scene=' + scene)
    await page.waitForFunction(
      (count) => {
        const videos = [...document.querySelectorAll('video')]
        return (
          videos.length === count && videos.every((v) => v.style.visibility === 'visible' && !v.paused)
        )
      },
      n,
      { timeout: 10000 },
    )
    await page.waitForTimeout(scene === 'ARENA_CAM_01' ? 1200 : 500)
    await page.screenshot({
      path: 'design/mockups/local/' + scene.toLowerCase().replaceAll('_', '-') + '.png',
    })
    console.log(
      'PASS',
      scene,
      await page
        .locator('video')
        .evaluateAll((nodes) => nodes.map((el) => (el as HTMLVideoElement).currentTime)),
    )
  }
  await page.waitForTimeout(6000)
  const time = await page.locator('.UE_AR video').evaluate((el) => (el as HTMLVideoElement).currentTime)
  assert.ok(time >= 19.2 && time < 24.8)
  await page.goto(app.base + '/hud?reel=1')
  await page.waitForSelector('.stage')
  assert.equal(await page.locator('video').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS clip loop, no video in HUD, no console errors')
} finally {
  await browser.close()
  app.close()
}
