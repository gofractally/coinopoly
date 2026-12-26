// node tests/pwa.mjs PATH_TO_STATIC_PWA [SCREENSHOT_DIRECTORY]
// Runs a real Chrome profile on loopback, then destroys the browser and
// shuts off the server before opening the same profile offline. No install.
import { landing, openSolo, resumeSolo } from './landing.mjs'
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
  await landing(page)
  await page.waitForSelector('#offlineButton[data-ready="true"]', { state: 'attached' })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const app = await page.evaluate(async () => ({
    online: navigator.onLine,
    scope: (await navigator.serviceWorker.ready).scope,
    scripts: (await navigator.serviceWorker.getRegistrations()).map((r) => r.active?.scriptURL),
    bridges: ['cryptopolyEscrow', 'cryptopolyDock', 'psiPreview', 'coinopolyChat'].filter(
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
  assert.match(manifest.name, /Coinopoly/i)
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
  await openSolo(page)
  await page.selectOption('#preset', 'ipo')
  await page.selectOption('#count', '2')
  await page.selectOption('#finish', 'limit')
  await page.fill('#rounds', '3')
  assert.equal(
    await page
      .locator(
        '[data-do=mode-account], #payment option[value=sandbox], #payment option[value=earn]',
      )
      .count(),
    0,
  )
  await button('start').click()
  await button('roll', '#decision[data-phase=order]').waitFor()
  await reachHumanEnd(1)
  const evidence = await receipt()
  assert(evidence.sequence >= 3, 'Both seats must roll for order before moving')
  const prefix = await downloadProof(evidence)
  const current = await replay(prefix)
  assert.equal(current.data.state.phase, 'end')
  assert.equal(current.data.state.actor, 0)
  assert.equal(current.data.state.route.length, 40)
  assert.equal(prefix.meta.openingRoll, true)
  assert.equal(prefix.meta.maxRounds, 3)
  assert.equal(prefix.meta.preset, 'ipo')
  assert.deepEqual(prefix.meta.names, ['You', 'Bytemaster'])
  await shot('pwa-online-state')
  await closeDialog()
  console.log('Signed opening, shares preset and first turn verified at state', evidence.sequence)
  return { evidence, prefix }
}

// The paired setup rolls can tie, either seat can go first and doubles
// grant extra turns. Advance by observed UI phase, not a fixed move count.
async function reachHumanEnd(round) {
  for (let step = 0; step < 80; step++) {
    const choice = await page.waitForFunction(() => {
      const dialog = document.querySelector('dialog[open]')
      if (dialog) return dialog.querySelector('[data-do=close].primary') ? 'card' : false
      if (document.querySelector('#decision .auction-floor')) return 'auction'
      const move = document.querySelector(
        '#decision button:not(:disabled):is([data-do=buy],[data-do=end],[data-do=decline],[data-do=pass],[data-do=roll])',
      )
      return move ? { action: move.dataset.do, round: Number(document.querySelector('#round b')?.textContent) } : false
    })
    const state = await choice.jsonValue()
    await choice.dispose()
    if (state === 'auction') {
      // A live lot may lower its ask every seven seconds. Either bid the
      // displayed opening price once or wait for a new signed action.
      const prior = await page.locator('#receipt code').innerText()
      const opening = page.locator('#decision .auction-floor:not(:has(.leader)) [data-do=raise]:enabled')
      if (await opening.isVisible()) {
        try { await opening.click({ timeout: 800 }) }
        catch (err) { if (err.name !== 'TimeoutError') throw err }
      }
      await page.waitForFunction(code =>
        !document.querySelector('#decision .auction-floor') ||
        document.querySelector('#receipt code')?.innerText !== code, prior)
      continue
    }
    if (state === 'card') {
      await page.locator('dialog[open] [data-do=close].primary').click()
      continue
    }
    if (state.action === 'end' && state.round === round) return
    const prior = await page.locator('#receipt code').innerText()
    await button(state.action, '#decision').click()
    await page.waitForFunction(code => document.querySelector('#receipt code')?.innerText !== code, prior)
  }
  throw Error('No human turn in round ' + round)
}
async function downloadProof(checkpoint) {
  const [download] = await Promise.all([page.waitForEvent('download'), button('download').click()])
  const proof = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(proof.meta.terms.network, '0'.repeat(64))
  assert.equal(proof.proof.hash, checkpoint.hash)
  assert.equal(proof.proof.sequence, checkpoint.sequence)
  assert.deepEqual(await verifyProof(proof), proof.proof)
  return proof
}
async function checkProgress({ evidence: before, prefix }) {
  await resumeSolo(page)
  // A chance card in the signed checkpoint is also reopened on resume.
  await page.locator('#decision[data-phase=end]').waitFor()
  const card = page.locator('dialog[open] [data-do=close].primary')
  if (await card.isVisible()) await card.click()
  const restored = await receipt()
  assert.deepEqual(restored, before, 'Cold offline launch did not restore the signed checkpoint')
  await shot('pwa-cold-state')
  await closeDialog()
  console.log('Restored the exact signed checkpoint in the offline profile.')
  await reachHumanEnd(2)
  console.log('Playing offline reached the second round.')
  await shot('pwa-offline-round')
  const after = await receipt()
  assert.notEqual(after.hash, before.hash)
  assert(after.sequence >= before.sequence + 4)
  const proof = await downloadProof(after)
  assert.deepEqual(proof.meta, prefix.meta)
  assert.deepEqual(proof.history.slice(0, prefix.history.length), prefix.history)
  const moves = proof.history.slice(prefix.history.length)
  for (const type of ['roll', 'end'])
    assert(moves.filter((m) => m.action?.type === type).length >= 2)
  const current = await replay(proof)
  assert.equal(current.data.state.round, 2)
  assert.equal(current.data.state.actor, 0)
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
  if (page && !page.isClosed()) {
    console.error('App state at failure',await page.evaluate(()=>({
      phase: document.querySelector('#decision')?.dataset.phase,
      prompt: document.querySelector('#decision')?.innerText?.slice(0,140),
      dialog: document.querySelector('dialog[open] h2')?.textContent,
    })).catch(()=>null))
    await shot('pwa-failure').catch(() => {})
  }
  throw e
} finally {
  await context?.close()
  await stop()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
