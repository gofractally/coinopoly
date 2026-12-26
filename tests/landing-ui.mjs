// Exercise the real startup module in fresh browser contexts, without building
// a package, installing an account bridge or connecting to another player.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { appStyles, landing, openSolo, startSolo } from './landing.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--disable-webgl'],
})
const styles = await appStyles()
// The probe reads session identity, including a session hidden under the menu.
// It neither changes gameplay nor returns keys or other private session data.
const probe = `
const testSessions = new WeakMap()
let testId = 0
window.tableStatus = () => {
  if (!session) return null
  if (!testSessions.has(session)) testSessions.set(session, ++testId)
  return { id:testSessions.get(session), phase:session.state.phase,
    seatCount:session.state.players.length, sequence:session.evidence.sequence }
}
`

async function check(viewport) {
  const page = await browser.newPage({ viewport, reducedMotion: 'reduce' })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'http://localhost') return route.abort()
    const path = url.pathname.slice(1)
    if (!path) return route.fulfill({ contentType:'text/html; charset=utf-8',
      body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'<div id="root"></div>' })
    if (!/^[\w-]+\.(css|js)$/.test(path)) return route.abort()
    const source = await readFile(new URL('../src/'+path, import.meta.url), 'utf8')
    await route.fulfill({
      contentType:path.endsWith('.css') ? 'text/css' : 'text/javascript',
      body:path === 'main.js' ? source.replace(/^import '.+\.css'$/gm, '') + probe : source,
    })
  })
  await page.clock.install()
  await page.goto('http://localhost/')
  await page.evaluate(() => import('./main.js'))
  const status = () => page.evaluate(() => window.tableStatus())
  const choose = (action, id) => page.locator('#landing [data-do='+action+'][data-id="'+id+'"]').click()
  const cancel = () => page.locator('dialog[open] .modal-head [data-do=close]').click()

  await landing(page)
  assert(await page.getByText('1–4 players',{ exact:true }).isVisible())
  assert.equal(await status(), null)
  assert.equal(await page.locator('#landing [data-do=resumeSolo]:visible').count(), 0)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.keyboard.press('Space')
  for (const [action, title] of [['help','How to play'],['settings','Game settings']]) {
    await page.locator('header [data-do='+action+']').click()
    assert.equal(await page.locator('dialog[open] #heading').innerText(), title)
    await cancel()
    await landing(page)
  }
  await page.clock.fastForward(8000) // past the seven-second automatic roll
  await landing(page)
  assert.equal(await status(), null)

  await choose('pickPawn', 2)
  await choose('pickCount', 1)
  await openSolo(page)
  assert.equal(await page.locator('#count').inputValue(), '2')
  assert.equal(await page.locator('dialog [data-do=piece][aria-pressed=true]').getAttribute('data-id'), '2')
  await cancel()
  await landing(page)
  assert.equal(await status(), null, 'Cancel started a new table')

  await choose('pickCount', 2)
  await startSolo(page)
  const before = await status()
  assert.deepEqual(before, { id:1, phase:'order', seatCount:3, sequence:0 })
  await page.locator('header [data-do=new]').click()
  await page.locator('dialog[open] #count').waitFor()
  await page.clock.fastForward(8000)
  await cancel()
  assert.deepEqual(await status(), before, 'Setup replaced or advanced the current game')
  assert(await page.locator('#landing').isHidden())
  await page.locator('#decision [data-do=roll]').click()
  await page.waitForFunction(() => window.tableStatus().sequence > 0)
  assert.equal((await status()).id, before.id)
  assert.deepEqual(errors, [])
  console.log('Landing, mode setup, cancellation and first signed roll passed at', viewport.width)
  await page.close()
}

try {
  for (const size of [{width:1360,height:900}, {width:390,height:844}]) await check(size)
} finally {
  await browser.close()
}
