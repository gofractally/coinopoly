// node tests/pwa.mjs PATH_TO_STATIC_PWA [SCREENSHOT_DIRECTORY]
// Runs a real Chrome profile on loopback, then destroys the browser and
// shuts off the server before opening the same profile offline. No install.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { verifyProof, replay } from '../src/receipts.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [directory, screenshots] = process.argv.slice(2)
assert(directory, 'Pass the unpacked PWA folder, then an optional screenshot directory')
const root = await realpath(resolve(directory))
if (screenshots) await mkdir(screenshots, { recursive: true })
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}
const prefix = '/play/'
const shell = [
  'app.js',
  'app.css',
  'index.html',
  'manifest.webmanifest',
  'THIRD-PARTY.txt',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
]
const probes = [
  ['GET', '/alice'],
  ['GET', '/play/unlisted'],
  ['POST', '/play/unlisted'],
  ['POST', '/play/index.html'],
]
const hits = []
const server = createServer(async (req, res) => {
  // No HTTP disk cache fallback can stand in for the service worker.
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    hits.push(req.method + ' ' + path)
    if (probes.some(([method, route]) => method === req.method && route === path)) {
      res.setHeader('Content-Type', mime['.json'])
      return res.end(JSON.stringify({ path, method: req.method }))
    }
    if (path === '/favicon.ico') return res.writeHead(204).end()
    if (req.method !== 'GET' || !path.startsWith(prefix)) return res.writeHead(404).end()
    const file = await realpath(resolve(root, path.slice(prefix.length) || 'index.html'))
    if (!file.startsWith(root + sep)) return res.writeHead(404).end()
    const data = await readFile(file)
    res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream')
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
const profile = await mkdtemp(join(tmpdir(), 'cryptopoly-pwa-'))
let context, page, url
const errors = []
const shot = async (name) => {
  if (screenshots) await page.screenshot({ path: join(screenshots, name + '.png'), fullPage: true })
}
const button = (action, parent = 'dialog[open]') =>
  page.locator(parent + ' [data-do="' + action + '"]')
const closeDialog = () => button('close', '.modal-head').click()
const hashPattern = /^[0-9a-f]{64}$/

async function launch(offline) {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: true,
    offline,
    serviceWorkers: 'allow',
    viewport: offline ? { width: 390, height: 844 } : { width: 1360, height: 880 },
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  page = context.pages()[0] || (await context.newPage())
  page.setDefaultTimeout(20000)
  page.on('pageerror', (error) => errors.push(error.message))
  context.on('request', (request) => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(url).origin)
      errors.push('Unexpected external request ' + request.url())
  })
  const response = await page.goto(url)
  assert(response?.ok(), 'The PWA did not open')
  if (offline) assert(response.fromServiceWorker(), 'Cold navigation bypassed the service worker')
  await page.locator('#loading').waitFor({ state: 'detached' })
  await page.waitForSelector('#offlineButton[data-ready="true"]', { state: 'attached' })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const app = await page.evaluate(async () => ({
    online: navigator.onLine,
    scope: (await navigator.serviceWorker.ready).scope,
    scripts: (await navigator.serviceWorker.getRegistrations()).map((r) => r.active?.scriptURL),
    bridges: ['cryptopolyEscrow', 'cryptopolyDock', 'psiPreview'].filter(
      (name) => window[name] != null,
    ),
    walletUI: document.querySelectorAll(
      '[data-do=leaders], [data-do=mode-account], [data-do=claim], iframe',
    ).length,
  }))
  assert.equal(app.online, !offline)
  assert.equal(app.scope, url)
  assert.equal(app.scripts.length, 1)
  assert(app.scripts[0].startsWith(url))
  assert.equal(new URL(app.scripts[0]).search, '')
  assert.deepEqual(app.bridges, [])
  assert.equal(app.walletUI, 0)
  assert.deepEqual(errors, [])
}

async function manifestChecks() {
  const manifestURL = new URL('manifest.webmanifest', url).href
  assert.equal(await page.locator('link[rel=manifest]').evaluate((e) => e.href), manifestURL)
  const manifest = await page.evaluate(async (href) => {
    const response = await fetch(href)
    if (
      !response.ok ||
      !response.headers.get('content-type')?.startsWith('application/manifest+json')
    )
      throw Error('Missing manifest or incorrect MIME type')
    return response.json()
  }, manifestURL)
  for (const field of ['id', 'start_url', 'scope']) assert.equal(manifest[field], './', field)
  assert.equal(manifest.display, 'standalone')
  assert.match(manifest.name, /Cryptopoly/i)
  for (const [size, purpose] of [
    [192, 'any'],
    [512, 'any'],
    [512, 'maskable'],
  ]) {
    const icon = manifest.icons.find(
      (i) =>
        i.type === 'image/png' &&
        i.sizes.split(/\s+/).includes(size + 'x' + size) &&
        (i.purpose || 'any').split(/\s+/).includes(purpose),
    )
    assert(icon, 'Missing ' + size + 'px ' + purpose + ' icon')
    const href = new URL(icon.src, manifestURL).href
    assert(href.startsWith(url), 'Icon escaped PWA directory')
    const dimensions = await page.evaluate(async (src) => {
      const response = await fetch(src)
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png'))
        throw Error('Missing icon or incorrect MIME type')
      const image = await createImageBitmap(await response.blob())
      const result = [image.width, image.height]
      image.close()
      return result
    }, href)
    assert.deepEqual(dimensions, [size, size])
  }
  const cdp = await context.newCDPSession(page)
  async function optional(method) {
    try {
      return await cdp.send(method)
    } catch (error) {
      if (!/wasn't found|method not found|unknown method|not implemented/i.test(error.message))
        throw error
      console.log(method + ' unavailable in this Chrome version')
    }
  }
  try {
    await cdp.send('Page.enable')
    const parsed = await optional('Page.getAppManifest')
    if (parsed) {
      assert.equal(parsed.url, manifestURL)
      assert.deepEqual(
        parsed.errors.filter((e) => e.critical),
        [],
      )
      assert.deepEqual(JSON.parse(parsed.data), manifest)
    }
    const eligibility = await optional('Page.getInstallabilityErrors')
    if (eligibility) assert.deepEqual(eligibility.installabilityErrors, [])
  } finally {
    await cdp.detach()
  }
  console.log(
    'Manifest, icon pixels, installability and service worker scope verified under /play/.',
  )
}

async function checkCache(offline) {
  // Deliberately attempt each probe again after a full browser restart. A
  // broad navigation fallback must never answer an ordinary API request.
  const replies = await page.evaluate(
    async (rows) =>
      Promise.all(
        rows.map(async ([method, path]) => {
          try {
            const r = await fetch(path, { method, cache: 'no-store' })
            return r.ok ? await r.text() : null
          } catch {
            return null
          }
        }),
      ),
    probes,
  )
  for (const [i, [method, path]] of probes.entries()) {
    if (offline)
      assert.equal(replies[i], null, method + ' ' + path + ' unexpectedly worked offline')
    else {
      assert.deepEqual(JSON.parse(replies[i]), { path, method })
      assert(hits.includes(method + ' ' + path), 'Probe bypassed server')
    }
  }
  const entries = await page.evaluate(async () => {
    const list = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const r of await cache.keys()) list.push([r.method, r.url])
    }
    return list
  })
  assert.deepEqual(
    entries.sort(),
    shell.map((path) => ['GET', url + path]).sort(),
    'Only the complete static shell should be cached',
  )
  console.log(
    offline ? 'Cold cache' : 'Warm cache',
    entries.length,
    'static responses. API, unlisted and POST probes bypassed.',
  )
}

async function receipt() {
  await button('proof', '#receipt').click()
  const hash = await page.locator('dialog[open] .hash').innerText()
  assert.match(hash, hashPattern)
  const detail = await page.locator('dialog[open] .connected').innerText()
  const match = detail.match(/2\s*\/\s*2 signatures\s*·\s*state #(\d+)/i)
  assert(match, 'Missing two-seat evidence: ' + detail)
  return { hash, sequence: Number(match[1]) }
}
async function prepare() {
  await button('new', 'header').click()
  await page.selectOption('#preset', 'ipo')
  await page.selectOption('#count', '2')
  assert.equal(await page.inputValue('#finish'), 'last')
  assert.equal(await page.locator('#lineup .portrait').count(), 1)
  assert.equal(await page.inputValue('#cast-1'), '0')
  assert.equal(
    await page
      .locator(
        '[data-do=mode-account], #payment option[value=sandbox], #payment option[value=earn]',
      )
      .count(),
    0,
  )
  await button('start').click()
  await page
    .locator('#round')
    .filter({ hasText: /Opening/ })
    .waitFor()
  await playUntil(1)
  const cash = async () =>
    Number((await page.locator('.seat .amount .money').first().innerText()).replace(/\D/g, ''))
  const initial = await cash()
  await button('holdings', '.tabs').click()
  assert.equal(await button('shares','.tabs').count(),0)
  assert.equal(await page.locator('#feed [data-do=tile][data-id="2"] .ownership.majority').innerText(),'80%')
  await page.locator('#feed [data-do=tile][data-id="2"]').click()
  const level = page.locator('dialog[open] .stake-head')
  assert.match(await level.innerText(), /1 \/ 4 nodes/i)
  await button('stake').click()
  await level.getByText('2 / 4 nodes', { exact: true }).waitFor()
  await closeDialog()
  assert.equal(await cash(), initial - 45)
  const evidence = await receipt()
  assert(evidence.sequence >= 3)
  const [download] = await Promise.all([page.waitForEvent('download'), button('download').click()])
  const bundle = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(bundle.history.at(-1).action.type, 'stake')
  assert.equal(bundle.proof.hash, evidence.hash)
  assert.deepEqual(await verifyProof(bundle), bundle.proof)
  await shot('pwa-online-state')
  await closeDialog()
  return { evidence, bundle }
}
async function playUntil(round) {
  // Wait out AI bids and close event cards. Extra rolls and tied openings
  // can require several human rolls before the next ordinary turn.
  for (let step = 0; step < 60; step++) {
    const choice = page
      .locator(
        'dialog[open] [data-do=close].primary, body:not(:has(dialog[open])) #decision button:enabled:is([data-do=buy],[data-do=end],[data-do=decline],[data-do=pass],[data-do=roll])',
      )
      .first()
    await choice.waitFor()
    const action = await choice.getAttribute('data-do')
    const counter = await page.locator('#round').innerText()
    if (
      action === 'end' &&
      !counter.includes('Opening') &&
      Number(await page.locator('#round b').innerText()) >= round
    )
      return
    if (action === 'close') await page.locator('dialog[open] [data-do=close].primary').click()
    else {
      const prev = await page.locator('#receipt code').textContent()
      await button(action, '#decision').click()
      await page
        .locator('#receipt code')
        .filter({ hasNotText: prev })
        .waitFor({ state: 'attached' })
    }
  }
  throw Error('Human turn did not start')
}
async function checkProgress({ evidence: before, bundle }) {
  const restored = await receipt()
  assert.deepEqual(restored, before, 'Cold offline launch did not restore the signed checkpoint')
  await shot('pwa-cold-state')
  await closeDialog()
  // One share at a premium is affordable but unattractive. Verify that
  // offline clocks settle the unsold ICO without transferring or charging.
  await button('readyIPOs', '#decision').click()
  await page.locator('dialog [data-do=prepareIPO][data-id="2"]').click()
  await page.fill('#quantity', '1')
  await page.fill('#lotPrice', '50')
  const start = Date.now()
  await button('ipo').click()
  await page.locator('#decision [data-auction-clock]').waitFor()
  await shot('pwa-offline-ico')
  await button('end', '#decision').waitFor()
  assert(Date.now() - start >= 7000, 'Auction closed before seven seconds')
  await playUntil(2)
  await shot('pwa-offline-round')
  const after = await receipt()
  assert.notEqual(after.hash, before.hash)
  assert(after.sequence >= before.sequence + 4)
  const [download] = await Promise.all([page.waitForEvent('download'), button('download').click()])
  const proof = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(proof.meta.preset, 'ipo')
  assert.equal(proof.meta.terms.network, '0'.repeat(64))
  assert.deepEqual(proof.meta.names, ['You', 'Bytemaster'])
  assert.equal(proof.meta.maxRounds, 0)
  assert.equal(proof.meta.openingRoll, true)
  assert.equal(proof.proof.hash, after.hash)
  assert.equal(proof.proof.sequence, after.sequence)
  // Verify the exact saved transcript remains the prefix, including all
  // signatures and the actual balances after either seat opened first.
  assert.deepEqual(proof.meta, bundle.meta)
  assert.deepEqual(proof.history.slice(0, before.sequence + 1), bundle.history)
  const sale = proof.history.slice(before.sequence + 1, before.sequence + 3)
  assert.deepEqual(
    sale.map((m) => m.action.type),
    ['ipo', 'closeAuction'],
  )
  const { data } = await replay(proof)
  assert.equal(data.state.round, 2)
  assert.equal(data.state.actor, 0)
  for (const type of ['roll', 'end'])
    assert(
      proof.history.slice(before.sequence + 1).filter((m) => m.action?.type === type).length >= 2,
    )
  assert.deepEqual(await verifyProof(proof), proof.proof)
  await button('verify').click()
  await page.getByText('All signatures and moves verified', { exact: true }).waitFor()
  await shot('pwa-verified')
  console.log(
    'Preserved hash',
    before.hash,
    'and replayed',
    after.sequence,
    'moves after an offline human and AI turn.',
  )
}
async function stop() {
  if (!server.listening) return
  await new Promise((done, fail) => {
    server.close((e) => (e ? fail(e) : done()))
    server.closeAllConnections()
  })
}
try {
  await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done))
  url = 'http://127.0.0.1:' + server.address().port + prefix
  await launch(false)
  await manifestChecks()
  await checkCache(false)
  const before = await prepare()
  await context.close()
  context = null
  await stop()
  await launch(true)
  await checkCache(true)
  await checkProgress(before)
  assert.deepEqual(errors, [])
  assert.deepEqual(
    hits.filter((h) => h.startsWith('POST ')).sort(),
    probes
      .filter(([m]) => m === 'POST')
      .map((row) => row.join(' '))
      .sort(),
  )
  console.log('PWA cold-load regression passed in a temporary Chrome profile.')
} catch (e) {
  if (page && !page.isClosed()) await shot('pwa-failure').catch(() => {})
  throw e
} finally {
  await context?.close()
  await stop()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
