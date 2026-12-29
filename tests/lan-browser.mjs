// Run with Chrome and PLAYWRIGHT_MODULE pointing at playwright-core/index.mjs.
// Loopback only serves JS. No connection codes or moves pass through it.
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import assert from 'node:assert/strict'
import { verifyProof } from '../src/receipts.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const server = http.createServer(async (req, res) => {
  if (
    !/^\/(lan|table|protocol|chat-guard|chat-safety|chat-review|chat-blocks|chat-moderation|receipts|engine|bot-history|share-prices|events|network|market|invitations|invitation-codec)\.js$/.test(
      req.url,
    )
  )
    return res.end('<!doctype html><title>Local match</title>')
  res.setHeader('content-type', 'application/javascript')
  res.end(await readFile(new URL((['/network.js', '/invitation-codec.js'].includes(req.url) ? '../src' : '../src') + req.url, import.meta.url)))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const pages = await Promise.all(
    [0, 1, 2, 3].map(async (i) => {
      const p = await browser.newPage()
      p.setDefaultTimeout(18000)
      p.on('pageerror', (e) => console.error('Page', i, e.message))
      await p.goto('http://127.0.0.1:' + server.address().port + '/')
      await p.evaluate(async () => {
        window.lan = (await import('/lan.js')).lan
        window.bot = (await import('/engine.js')).botAction
        const RTC = window.RTCPeerConnection
        window.RTCPeerConnection = class extends RTC {
          constructor(opts) {
            if (opts?.iceServers?.length !== 0) throw Error('Expected local host candidates only.')
            super(opts)
            window.links++
          }
        }
        window.forbidden = 0
        window.fetch = () => {
          forbidden++
          throw Error('No network requests expected.')
        }
        window.cryptopolyEscrow = new Proxy(
          {},
          {
            get() {
              forbidden++
              throw Error('No wallet expected.')
            },
          },
        )
      })
      return p
    }),
  )
  for (const n of [2, 3, 4]) {
    const group = pages.slice(0, n)
    const all = (fn) => Promise.all(group.map(fn))
    const wait = async (fn, arg) => all((p) => p.waitForFunction(fn, arg))
    await all((p, i) =>
      p.evaluate(
        ({ i, n }) => {
          window.links = 0
          window.errors = []
          window.s = null
          window.l = lan(
            {
              name: ['@Alice', 'Bob', 'Bob', 'Guest'][i],
              piece: [4, 4, 5, 6][i],
              count: n,
              maxRounds: 1,
            },
            {
              onTable: (game) => {
                window.s = game
              },
              onError: (e) => {
                errors.push(e.message)
              },
              onChange: (s, event) => {
                if (event === 'error') errors.push(s.error)
              },
            },
          )
        },
        { i, n },
      ),
    )
    const host = group[0]
    const invites = await host.evaluate(() => l.host())
    assert.equal(invites.length, n - 1)
    const forged = (code, mutate) => {
      const x = JSON.parse(Buffer.from(code.split('.')[1], 'base64').toString())
      mutate(x)
      return 'CPLAN1.' + Buffer.from(JSON.stringify(x)).toString('base64')
    }
    for (const change of [
      (x) => (x.funded = true),
      (x) => (x.earn = true),
      (x) => (x.seat = 0),
      (x) => (x.description.sdp += 'a=candidate:5 1 udp 1 203.0.113.20 1234 typ host\r\n'),
    ]) {
      await assert.rejects(group[1].evaluate((code) => l.join(code), forged(invites[0], change)))
    }
    const answers = await Promise.all(
      group.slice(1).map((p, j) => p.evaluate((code) => l.join(code), invites[j])),
    )
    await assert.rejects(
      host.evaluate(
        (code) => l.connect(code),
        forged(answers[0], (x) => (x.reply = '0'.repeat(64))),
      ),
    )
    for (let j = answers.length - 1; j >= 0; j--)
      assert.equal(await host.evaluate((code) => l.connect(code), answers[j]), j + 1)
    await assert.rejects(host.evaluate((code) => l.connect(code), answers[0]))
    await wait(() => s?.ready || errors.length)
    await all(async (p, i) => {
      const result = await p.evaluate(() => ({
        errors,
        links,
        me: s?.me,
        connected: l.connected,
        account: !!s?.introduction,
        local: s?.lan,
        earn: !!s?.earn,
        funded: !!s?.funded,
      }))
      assert.deepEqual(result, {
        errors: [],
        links: n - 1,
        me: i,
        connected: Array(n).fill(true),
        account: false,
        local: true,
        earn: false,
        funded: false,
      })
      await assert.rejects(p.evaluate(() => s.fund()))
      await assert.rejects(p.evaluate(() => s.accept()))
    })
    await all((p) => p.evaluate(() => s.checkIn()))
    await wait(() => s.checkedIn.every(Boolean))
    await all((p) => p.evaluate(() => s.accept()))
    await wait(() => !!s.state)
    // Anonymous LAN tables remain playable with no Vault or account
    // lookup, while unsigned peer text stays off the game channels.
    const before=await host.evaluate(()=>s.evidence.sequence)
    await all(async p=>{
      await assert.rejects(p.evaluate(()=>s.chat('Ready at this table '+s.me)),/Home account invitation/)
      assert.deepEqual(await p.evaluate(()=>[links,s.evidence.sequence,forbidden,s.messages.length]),[n-1,before,0,0])
    })
    for (let i = 0; i < 120; i++) {
      const actor = await host.evaluate(() => (s.state.phase === 'over' ? -1 : s.state.actor))
      if (actor < 0) break
      await group[actor].evaluate(() => s.play(bot(s.state)))
      await wait((seq) => s.evidence.sequence === seq, i + 1)
    }
    await all((p) => p.evaluate(() => s.exit()))
    await wait(() => s.finished)
    const files = await all((p) => p.evaluate(() => s.export()))
    for (const file of files) assert.deepEqual(file, files[0])
    const file = files[0]
    assert(!JSON.stringify(file).includes('Ready at this table'), 'Table chat leaked into the game proof')
    assert.equal((await verifyProof(file)).final, true)
    assert.equal(file.history.filter((e) => e.action?.type === 'roll').length, n)
    assert(file.history.every((e) => e.signatures.length === n))
    assert.equal(new Set(file.meta.names).size, n)
    assert(!file.meta.names.some((name) => name.includes('@')))
    assert.equal(file.meta.terms.network, '0'.repeat(64))
    assert.equal(file.meta.token, 'CREDITS')
    assert(!file.meta.introduction && !file.meta.earn && !file.completion)
    await all(async (p) =>
      assert.deepEqual(
        await p.evaluate(() => {
          l.close()
          return [errors, forbidden]
        }),
        [[], 0],
      ),
    )
    console.log(
      n + ' local players, guest text disabled, ' + file.history.length + ' signed states, identical replay and exit.',
    )
  }
} finally {
  await browser.close()
  server.close()
}
