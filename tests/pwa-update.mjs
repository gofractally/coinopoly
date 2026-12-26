// Use two versions of the same public shell. Reject a damaged upgrade,
// then accept a complete update once the active table has closed.
import { landing, startSolo, resumeSolo } from './landing.mjs'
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
  .replace('<title>Coinopoly</title>', '<title>Coinopoly 2</title>')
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
    await landing(p)
  }
  await ready(page)
  await startSolo(page)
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
  await resumeSolo(page)
  await page.locator('#offlineButton[data-ready=true]').waitFor()
  assert.equal(await page.title(), 'Coinopoly')
  await context.setOffline(false)
  mountPwa(assets, next)
  assert.equal(await upgrade(), 'installed')
  assert.equal(await page.title(), 'Coinopoly')
  const client = await context.newPage()
  await client.goto(new URL('/observer', url).href)
  // Poll the resolved booleans in Node. The browser driver can treat an
  // async predicate itself as truthy while the old worker still controls '/'.
  const until = async (predicate, message) => {
    const deadline = Date.now() + 10000
    while (!await predicate()) {
      assert(Date.now() < deadline, message)
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }
  await until(() => page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting), 'Update did not wait for the open table')
  await page.close()
  await until(() => client.evaluate(async (url) => {
    const reg = await navigator.serviceWorker.getRegistration(url)
    const keys = await caches.keys()
    return !reg.waiting && !reg.installing && reg.active?.state === 'activated' &&
      keys.length === 2 && keys.includes('cryptopoly-play:' + encodeURIComponent(url) + ':test-upgrade')
  }, url), 'Updated shell did not become active after closing')
  await ready(client)
  assert.equal(await client.title(), 'Coinopoly 2')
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
