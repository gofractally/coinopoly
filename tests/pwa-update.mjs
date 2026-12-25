// Use two versions of the same public shell. Reject a damaged upgrade,
// then accept a complete update once the active table has closed.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { mountPwa } from '../tools/pwa.mjs'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const dir = process.argv[2]
const worker = await readFile(join(dir, 'sw.js'), 'utf8')
const line = worker.split('\n', 1)[0]
const build = JSON.parse(line.slice('const BUILD = '.length, -1))
const original = new Map()
for (const path of [...Object.keys(build.files), 'sw.js'])
  original.set(path, await readFile(join(dir, path)))
const next = new Map(original)
const html = original
  .get('index.html')
  .toString()
  .replace('<title>Cryptopoly</title>', '<title>Cryptopoly 2</title>')
next.set('index.html', Buffer.from(html))
build.files['index.html'] = 'sha256-' + createHash('sha256').update(html).digest('base64')
build.version = 'test-upgrade'
next.set(
  'sw.js',
  Buffer.from('const BUILD = ' + JSON.stringify(build) + ';' + worker.slice(line.length)),
)
const assets = new Map()
mountPwa(assets, original)
const server = createServer((req, res) => {
  if (req.url === '/observer')
    return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Observer</title>')
  const route = assets.get(req.url)
  if (!route) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': route[0], 'Cache-Control': 'no-store' }).end(route[1])
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + server.address().port + '/play/'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const ready = async (p) => {
    await p.goto(url)
    await p.locator('#offlineButton[data-ready=true]').waitFor()
    await p.locator('#loading').waitFor({ state: 'detached' })
  }
  const checkpoint = async (p) => {
    await p
      .locator('#round')
      .filter({ hasText: /Opening/ })
      .waitFor()
    assert.equal(await p.locator('.seat .portrait').count(), 3)
    await p.locator('#receipt [data-do=proof]').click()
    const hash = await p.locator('dialog[open] .hash').innerText()
    assert.match(hash, /^[a-f0-9]{64}$/)
    await p.locator('.modal-head [data-do=close]').click()
    return hash
  }
  await ready(page)
  const hash = await checkpoint(page)
  const before = await page.evaluate(async () => {
    await caches.open('other-app')
    return caches.keys()
  })
  const upgrade = () =>
    page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready
      const state = new Promise((resolve) => {
        reg.addEventListener(
          'updatefound',
          () => {
            const candidate = reg.installing
            candidate.addEventListener('statechange', () => {
              if (['redundant', 'installed'].includes(candidate.state)) resolve(candidate.state)
            })
          },
          { once: true },
        )
        setTimeout(() => resolve('timeout'), 10000)
      })
      await reg.update()
      return state
    })
  mountPwa(assets, next)
  assets.set('/play/app.js', ['text/javascript', '/* damaged transfer */'])
  assert.equal(await upgrade(), 'redundant')
  assert.deepEqual(await page.evaluate(() => caches.keys()), before)
  await context.setOffline(true)
  const res = await page.reload()
  assert(res.fromServiceWorker())
  await page.locator('#offlineButton[data-ready=true]').waitFor()
  assert.equal(await page.title(), 'Cryptopoly')
  assert.equal(await checkpoint(page), hash)
  await context.setOffline(false)
  mountPwa(assets, next)
  assert.equal(await upgrade(), 'installed')
  assert.equal(await page.title(), 'Cryptopoly')
  const client = await context.newPage()
  await client.goto(new URL('/observer', url).href)
  // Wait for the replacement worker itself. The previous worker can
  // still be "activated" for a short time after the last table closes.
  const activated = await client.evaluateHandle(async (url) => {
    const registration = await navigator.serviceWorker.getRegistration(url)
    const next = registration.waiting
    if (!next) throw Error('Missing waiting update')
    const result = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Activation timed out')), 10000)
      next.addEventListener('statechange', () => {
        if (next.state === 'activated') {
          clearTimeout(timer)
          resolve(true)
        }
      })
    })
    return { result }
  }, url)
  await page.close()
  assert.equal(await activated.evaluate((value) => value.result), true)
  await activated.dispose()
  await ready(client)
  assert.equal(await client.title(), 'Cryptopoly 2')
  assert.equal(await checkpoint(client), hash)
  const keys = await client.evaluate(() => caches.keys())
  assert.deepEqual(
    keys.sort(),
    ['other-app', 'cryptopoly-play:' + encodeURIComponent(url) + ':test-upgrade'].sort(),
  )
  console.log(
    'Damaged update rejected. Current copy reopened offline. Complete replacement activated after closing. Unrelated cache retained.',
  )
} finally {
  await browser.close()
  server.close()
}
