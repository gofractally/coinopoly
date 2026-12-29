// Real WebRTC, Web Crypto and game peers in Chrome. A loopback Dock test
// double supplies account + instance identities. It cannot approve a wallet.
// Run invitation-schema.mjs separately against a real Home codec.
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import assert from 'node:assert/strict'
import { join } from 'node:path'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const sdk = process.argv[2]
const preview = new Map()
if (sdk) {
  for (const name of ['peer-preview.mjs', 'peer-codec.mjs'])
    preview.set('/' + name, await readFile(join(sdk, name)))
  preview.set('/message-schema', await readFile(new URL('../ui/message-schema', import.meta.url)))
}
const server = http.createServer(async (req, res) => {
  if (preview.has(req.url)) {
    res.setHeader(
      'Content-Type',
      req.url === '/message-schema' ? 'application/octet-stream' : 'application/javascript',
    )
    return res.end(preview.get(req.url))
  }
  if (!/^\/(invitations|invitation-codec|protocol|chat-guard|chat-safety|chat-review|chat-blocks|chat-moderation|network|receipts|engine|bot-history|share-prices|events|market)\.js$/.test(req.url))
    return res.end('<!doctype html><title>Local Home test</title>')
  res.setHeader('Content-Type', 'application/javascript')
  res.end(await readFile(new URL((['/network.js', '/invitation-codec.js'].includes(req.url) ? '../src' : '../src') + req.url, import.meta.url)))
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('http://127.0.0.1:' + server.address().port)
  const report = await page.evaluate(async (usePreview) => {
    const { invitations } = await import('/invitations.js')
    const { peer, verifyProof } = await import('/protocol.js')
    const { decodeEnvelope } = await import('/invitation-codec.js')
    const { bindNetwork, TEST_NETWORK } = await import('/network.js')
    const CHAIN_ID = bindNetwork('ab'.repeat(32))
    const require = (x, msg) => {
      if (!x) throw Error(msg)
    }
    const events = [],
      faults = []
    const waiting = async (f) => {
      for (let i = 0; i < 400; i++) {
        if (f()) return
        if (faults.length) throw Error(faults.join('; '))
        await new Promise((ok) => setTimeout(ok, 25))
      }
      throw Error('Timed out. ' + JSON.stringify(events))
    }
    const docks = {},
      clients = {},
      users = ['alice', 'bob'],
      numbers = ['501', '502']
    const frames = [],
      declined = []
    let offer = null,
      tamper = false,
      intercept = 0,
      started = 0
    const PC = RTCPeerConnection
    globalThis.RTCPeerConnection = class extends PC {
      constructor(...args) {
        super(...args)
        started++
      }
    }
    const frame = (row) => new TextDecoder().decode(row.data)
    const creds = (i) => ({
      async info() {
        return { user: users[i], account: numbers[i], network: CHAIN_ID, sandbox: TEST_NETWORK }
      },
      async resolve(user) {
        return { user, account: numbers[users.indexOf(user)] }
      },
      async join() {
        throw Error('Never pay during introduction')
      },
    })
    const build = (i, funded = false, name = '@' + users[i]) =>
      peer(
        {
          name,
          token: funded ? '1' : 'CREDITS',
          ante: 100,
          tokenId: 1,
          maxRounds: 3,
          piece: 4,
          escrow: funded ? creds(i) : null,
        },
        {
          createSocial: () => ({ stop() {} }),
          onChange(s, t) {
            if (t === 'error') faults.push(s.status)
          },
        },
      )
    for (const [i, account] of users.entries()) {
      const instance = String(i + 1).repeat(16)
      const endpoint = (docks[account] = {
        instance,
        account,
        ready: Promise.resolve({ account, carries: ['peer'] }),
      })
      const port = (endpoint.peer = {
        instance: async () => instance,
        present: async () => {},
        absent() {},
        iceServers: async () => ({ stun: [], turn: [] }),
        onMessage(fn) {
          endpoint.deliver = fn
          return () => {}
        },
        async send(to, data, only) {
          const remote = docks[to],
            { type, id } = decodeEnvelope(data)
          const row = { from: account, instance, data: data.slice() }
          frames.push(row)
          if (type === 'invite') require(only === undefined, 'Invitation must address account')
          else if (only) require(remote.instance === only, 'Wrong device')
          events.push([account, type])
          if (type === 'verified') return remote.answer(id, row)
          if (type === 'signal') {
            if (tamper) row.data[row.data.length - 1] ^= 1
            else remote.deliver({ ...row, instance: 'e'.repeat(16) })
          }
          remote.deliver(row)
        },
        call(to, bytes, { instance: only, onReply }) {
          const id = decodeEnvelope(bytes).id
          let resolve
          const replies = new Promise((ok) => (resolve = ok)),
            heard = []
          endpoint.answer = (k, row) => {
            require(k === id && row.instance === only, 'Wrong request')
            heard.push(row)
            onReply(row)
          }
          port.send(to, bytes, only).catch((e) => faults.push(e.message))
          return {
            replies,
            close() {
              resolve(heard)
            },
          }
        },
      })
      clients[account] = await invitations(
        {
          onInvite(value) {
            offer = value
            intercept++
          },
          onDecline(who, msg) {
            declined.push(msg)
          },
          onError(e) {
            faults.push(e.message)
          },
        },
        endpoint,
        creds(i),
      )
    }
    const { alice, bob } = clients
    require((await invitations({}, {})) === null, 'No authenticated dock')
    let host = build(0),
      guest = build(1)
    await alice.send('bob', host)
    await waiting(() => offer)
    require(!started && frames.length === 1 && offer.from === 'alice', 'No WebRTC before acceptance')
    await bob.decline(offer)
    await waiting(() => declined.length === 1)
    offer = null
    docks.bob.deliver(frames[0])
    await new Promise((done) => setTimeout(done, 20))
    require(!offer && intercept === 1 && !started, 'Replayed invite was accepted')
    host = build(0)
    await alice.send('bob', host)
    await waiting(() => offer)
    alice.cancel()
    await waiting(() => declined.length === 2)
    require(!started, 'Cancel leaked an SDP')
    offer = null
    host = build(0)
    await alice.send('bob', host)
    await waiting(() => offer)
    await bob.accept(offer, guest)
    await waiting(() => host.ready && guest.ready)
    require(events.some(([, t]) => t === 'verified'), 'Missing call and reply')
    require(!frames.some((r) =>
      /CP1\.|a=fingerprint|a=candidate|ice-pwd/.test(frame(r)),
    ), 'Unsealed SDP')
    require(!host.accepted.some(Boolean) && !guest.state, 'An invitation cannot pay')
    await host.accept().then(
      () => {
        throw Error('Missing ready gate')
      },
      () => {},
    )
    host.checkIn()
    guest.checkIn()
    await waiting(() => host.checkedIn.every(Boolean) && guest.checkedIn.every(Boolean))
    await host.accept()
    await guest.accept()
    await waiting(() => host.state && guest.state)
    await host.play({ type: 'roll' })
    const copy = guest.export()
    await verifyProof(copy, host.sessionId)
    require(copy.meta.introduction.accounts.join() === users.join(), 'Wrong identities')
    copy.meta.introduction.instances.reverse()
    await verifyProof(copy, host.sessionId).then(
      () => {
        throw Error('Unsigned identity')
      },
      () => {},
    )
    host.close()
    guest.close()
    offer = null
    host = build(0, true)
    guest = build(1, true)
    await alice.send('bob', host)
    await waiting(() => offer)
    await bob.accept(offer, guest)
    await waiting(() => host.ready && guest.ready)
    require(host.terms.accounts.join() === numbers.join() && !host.state, 'Wallet roster binding')
    host.close()
    guest.close()
    offer = null
    host = build(0, true, '@wrong')
    await alice.send('bob', host)
    await waiting(() => offer)
    await bob.accept(offer, build(1, true))
    await waiting(() => faults.length && declined.length >= 3)
    require(faults.shift().includes('authenticated Home account'), 'Wrong account not rejected')
    offer = null
    tamper = true
    host = build(0)
    await alice.send('bob', host)
    await waiting(() => offer)
    await bob.accept(offer, build(1))
    await waiting(() => faults.length)
    require(!host.ready, 'Altered ciphertext accepted')
    alice.close()
    bob.close()
    if (usePreview) {
      faults.length = 0
      offer = null
      const { createPeerRouter, createPreviewPeer } = await import('/peer-preview.mjs')
      const schema = new Uint8Array(await (await fetch('/message-schema')).arrayBuffer())
      const router = createPeerRouter('oply', schema)
      const controllers = []
      for (const [i, account] of users.entries()) {
        let receive
        const session = router.attach(account, (m) => receive(m))
        const port = createPreviewPeer(session.request, (fn) => {
          receive = fn
        })
        const dock = { account, ready: session.request('hello'), peer: port }
        controllers.push(
          await invitations(
            {
              onInvite(value) {
                offer = value
              },
              onError(e) {
                faults.push(e.message)
              },
            },
            dock,
            creds(i),
          ),
        )
      }
      host = build(0, true)
      guest = build(1, true)
      await controllers[0].send('bob', host)
      await waiting(() => offer)
      await controllers[1].accept(offer, guest)
      await waiting(() => host.ready && guest.ready)
      require(host.sessionId === guest.sessionId, 'Preview session mismatch')
      controllers.forEach((c) => c.close())
      host.close()
      guest.close()
      router.close()
    }
    return { starts: started, types: [...new Set(events.map(([, t]) => t))], frames: frames.length }
  }, !!sdk)
  assert.deepEqual(errors, [])
  if (sdk) console.log('PsiDE peer preview, real Home schema checks and WebRTC preflight passed.')
  console.log(
    'Consent, cancellation, replay, sealed SDP, peer calls, signed identities, ready gates, wallet binding and altered-frame rejection passed.',
    report,
  )
} finally {
  await browser.close()
  server.close()
}
