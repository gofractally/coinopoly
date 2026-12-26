// Node 22+. Install playwright-core and its WebKit and Chromium browsers.
// PLAYWRIGHT_MODULE, WEBKIT_PATH and CHROMIUM_PATH can select existing installs.
// Run: node tests/solo-storage-browser.mjs [webkit|chromium]
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'

const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const engines = process.argv.length > 2 ? process.argv.slice(2) : ['webkit', 'chromium']
const server = createServer(async (req, res) => {
  if (!/^\/[a-z0-9-]+\.js$/.test(req.url)) return res.end('<!doctype html><title>Local practice</title>')
  try {
    const source = await readFile(new URL('../src' + req.url, import.meta.url))
    res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(source)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))

async function check(browser) {
  const ctx = await browser.newContext()
  const url = 'http://127.0.0.1:' + server.address().port
  const tab = async (path = '/play/') => {
    const page = await ctx.newPage()
    await page.goto(url + path)
    return page
  }
  const restore = p => p.evaluate(async () => {
    const { restorePractice, verifyProof } = await import('/protocol.js')
    window.game = await restorePractice()
    if (!game) return null
    if (!game.tournament) throw Error('Tournament flag lost')
    const bundle = game.export()
    await verifyProof(bundle)
    return bundle
  })
  const reload = async p => {
    await p.reload()
    return restore(p)
  }
  const start = p => p.evaluate(async () => {
    const { practice } = await import('/protocol.js')
    window.game?.close()
    window.game = await practice({ names: ['Alice', 'Bob'], autoSave: true, tournament: true, maxRounds: 0 })
    if (game.backupError) throw Error(game.backupError)
    return game.export()
  })
  const advance = p => p.evaluate(async () => {
    const { botAction } = await import('/engine.js')
    await game.play(botAction(game.state))
    return { bundle: game.export(), warning: game.backupError }
  })
  const exit = p => p.evaluate(async () => {
    await game.exit()
    return game.backupError
  })
  const abortAppend = () => page.evaluate(() => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      const request = add.apply(this, args)
      if (this.name === 'practiceMoves') {
        IDBObjectStore.prototype.add = add
        request.addEventListener('success', () => this.transaction.abort())
      }
      return request
    }
  })
  await ctx.addInitScript(() => {
    window.readDatabase = request => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(Error('Database still open'))
    })
    window.snapshot = async () => {
      const db = await readDatabase(indexedDB.open('cryptopoly/solo/v1'))
      try {
        const slot = new URL('.', location.href).pathname
        const tx = db.transaction(['practice', 'practiceKeys', 'practiceMoves'])
        const range = IDBKeyRange.bound([slot, 0], [slot, Infinity])
        const [header, keys, moves] = await Promise.all([
          readDatabase(tx.objectStore('practice').get(slot)),
          readDatabase(tx.objectStore('practiceKeys').getAll(range)),
          readDatabase(tx.objectStore('practiceMoves').getAll(range)),
        ])
        if (header?.bundle) return { legacy: header.bundle, keyRows: keys.length, moves }
        if (keys.length && !keys[0].seats.every(seat =>
          seat.sign instanceof CryptoKey && !seat.sign.extractable && seat.sign.type === 'private'))
          throw Error('Expected nonextractable signing keys')
        return { header, keyRows: keys.length, moves }
      } finally { db.close() }
    }
  })
  const page = await tab()

  // Put a signed two-entry save in an actual v1 database. Never transfer
  // a private key, seed or renewal value out of the browser context.
  await start(page)
  const legacy = (await advance(page)).bundle
  await page.evaluate(async () => {
    game.close()
    const { openSolo } = await import('/solo-save.js')
    const slot = await openSolo()
    const { bundle, seats, tournament, marketUntil } = await slot.read()
    slot.close()
    await readDatabase(indexedDB.deleteDatabase('cryptopoly/solo/v1'))
    const request = indexedDB.open('cryptopoly/solo/v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('practice')
    const db = await readDatabase(request)
    const tx = db.transaction('practice', 'readwrite')
    tx.objectStore('practice').put({ bundle, seats, tournament, marketUntil }, '/play/')
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
    })
    db.close()
  })
  assert.deepEqual(await reload(page), legacy)
  // Aborting the migration must preserve the old checkpoint, with no
  // orphaned keys or partial move prefix in the new stores.
  await abortAppend()
  assert.match((await advance(page)).warning, /unavailable/)
  assert.deepEqual(await page.evaluate(() => snapshot()), { legacy, keyRows: 0, moves: [] })
  assert.deepEqual(await reload(page), legacy)
  const upgraded = await advance(page)
  assert.equal(upgraded.warning, '')
  assert.deepEqual(await reload(page), upgraded.bundle)

  const stale = await tab()
  assert.deepEqual(await restore(stale), upgraded.bundle)
  const other = await tab('/other/')
  assert.equal(await restore(other), null)
  const unrelated = await start(other)

  // Count access to the real stores, including reads that would clone keys.
  const next = await page.evaluate(async () => {
    const { botAction } = await import('/engine.js')
    const ops = []
    const prototype = IDBObjectStore.prototype
    const original = new Map()
    for (const name of ['add', 'put', 'get', 'getAll', 'getAllRecords', 'openCursor', 'clear', 'delete']) {
      if (!prototype[name]) continue
      original.set(name, prototype[name])
      prototype[name] = function (...args) {
        ops.push(this.name + '.' + name)
        return original.get(name).apply(this, args)
      }
    }
    try {
      await game.play(botAction(game.state))
      if (game.backupError) throw Error(game.backupError)
      return { bundle: game.export(), ops }
    } finally {
      for (const [name, method] of original) prototype[name] = method
    }
  })
  assert.deepEqual(next.ops.sort(), ['practice.get', 'practice.put', 'practiceMoves.add'])
  const saved = await page.evaluate(() => snapshot())
  assert.equal(saved.header.version, 2)
  assert.equal(saved.keyRows, 1)
  assert.equal(saved.header.players, 2)
  assert.deepEqual(saved.header.proof, next.bundle.proof)
  assert.deepEqual(saved.moves, next.bundle.history)
  assert.ok(!('bundle' in saved.header || 'seats' in saved.header || 'history' in saved.header))
  assert.match((await advance(stale)).warning, /unavailable/)
  assert.deepEqual(await reload(page), next.bundle)

  // Cancel a transaction after its move request succeeds. No part of this
  // append may become visible. Local play must remain usable.
  await abortAppend()
  const failed = await advance(page)
  assert.match(failed.warning, /unavailable/)
  assert.equal(failed.bundle.history.length, next.bundle.history.length + 1)
  assert.deepEqual(await page.evaluate(() => snapshot()), saved)
  assert.deepEqual(await reload(page), next.bundle)

  // A superseded session cannot erase the new game's signing keys.
  assert.deepEqual(await reload(stale), next.bundle)
  const replacement = await start(page)
  assert.match(await exit(stale), /unavailable/)
  assert.deepEqual(await reload(page), replacement)
  assert.deepEqual((await page.evaluate(() => snapshot())).moves, replacement.history)
  assert.equal(await exit(page), '')
  assert.equal(await reload(page), null)
  assert.deepEqual(await page.evaluate(() => snapshot()), { header: undefined, keyRows: 0, moves: [] })
  assert.deepEqual(await reload(other), unrelated)
  assert.equal(await exit(other), '')
  assert.equal(await reload(other), null)
  assert.deepEqual(await other.evaluate(() => snapshot()), { header: undefined, keyRows: 0, moves: [] })
  await ctx.close()
}

try {
  for (const engine of engines) {
    assert.ok(['webkit', 'chromium'].includes(engine))
    const browser = await playwright[engine].launch({ executablePath: process.env[engine.toUpperCase() + '_PATH'] })
    try {
      await check(browser)
      console.log(engine, browser.version(), 'passed IndexedDB migration, reload, append, rollback, stale tabs, path isolation and cleanup')
    } finally { await browser.close() }
  }
} finally { server.close() }
