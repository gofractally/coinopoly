// Two to four localhost browsers share one disposable VM and the PsiDE preview router.
import { addStore } from './store.mjs'
import { buildPwa, mountPwa, playPolicy } from './pwa.mjs'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createSandbox, sdkImport } from './lab.mjs'

const [sdk, release, requested = '4873'] = process.argv.slice(2)
if (!sdk || !release) throw Error('Usage: node tools/sandbox.mjs PSIDE_SDK BUILT_RELEASE [PORT]')
const source = fileURLToPath(new URL('../', import.meta.url))
const { readTree } = await sdkImport(sdk, 'host.mjs')
const { nativeView } = await sdkImport(sdk, 'preview-build.mjs')
const { build } = await sdkImport(sdk, 'engine.mjs')
const project = await readTree(source)
const { createPeerRouter, createPreviewPeer } = await sdkImport(sdk, 'peer-preview.mjs')
const schema = await readFile(join(release, 'site/message-schema')).catch(error => {
  if (error.code !== 'ENOENT') throw error
  return readFile(join(release, 'source/ui/message-schema'))
})
if (!schema.equals(Buffer.from(project.get('ui/message-schema'))))
  throw Error('Rebuild after editing the peer message schema')
const router = createPeerRouter('cryptopoly', schema)
const endpoints = new Map(),
  contacts = new Map()
for (const file of ['schema.bin', 'schema.graphql'])
  project.set('schema/' + file, await readFile(join(release, 'client-plugin/api', file)))
let browserFiles
// PsiDE's own preview builder swaps only the in-page Home transport. The
// compiled plugin, supervisor, payment approval, token operations, signature
// checks and escrow run unchanged on the test chain.
const app = await nativeView(project, async (files) => {
  const result = await build(files)
  browserFiles = result.files
  return result
})
const index = new TextDecoder()
  .decode(browserFiles.get('site/index.html'))
  .replace('<script type="module"', '<script src="./bridge.js"></script><script type="module"')
const lab = await createSandbox(sdk, release)
const sessions = new Map()
const methods = new Set([
  'inspect',
  'resolve',
  'token',
  'tokens',
  'oply',
  'accept_oply',
  'faucet_oply',
  'enroll',
  'attest',
  'work_round',
  'prove',
  'award',
  'collect_oply',
  'send_oply',
  'oply_inbox',
  'leaderboard',
  'lobby',
  'post_lobby',
  'list_game',
  'stake',
  'stake_seat',
  'activate',
  'refund_seat',
  'read_wallet',
  'join',
  'submit',
  'respond',
  'confirm',
  'finalize',
  'claim',
  'cancel',
])
const port = Number(requested)
let host

// A native confirmation displays the exact approval returned by Wallet.
// Never accept a transfer on behalf of the player.
function bridge(makePeer) {
  async function post(data) {
    const res = await fetch(location.pathname, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (!res.ok) throw Error('The local test ledger is unavailable.')
    const reply = await res.json()
    if (reply.error) throw Error(reply.error)
    return reply
  }
  // The localhost controller assigns the disposable identity from the test
  // seat. The app cannot supply a sender or route a blob to another app.
  let receive,
    sequence = 0,
    endpoint,
    stopped = false
  const pending = new Map()
  let ready, failed
  const opened = new Promise((ok, bad) => {
    ready = ok
    failed = bad
  })
  const source = new EventSource(location.pathname + '/events')
  source.onmessage = ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.endpoint) {
      endpoint = msg.endpoint
      ready()
      return
    }
    if (msg.reply) {
      const task = pending.get(msg.reply)
      pending.delete(msg.reply)
      if (!task) return
      if (msg.error) task.reject(Object.assign(new Error(msg.error), { code: msg.code }))
      else task.resolve(msg.value)
    } else receive({ ...msg, data: Uint8Array.from(msg.data) })
  }
  const end = () => {
    source.close()
    stopped = true
    const e = new Error('The local peer preview closed. Reload both windows.')
    failed(e)
    for (const { reject } of pending.values()) reject(e)
    pending.clear()
  }
  source.onerror = end
  window.addEventListener('pagehide', end, { once: true })
  const request = async (op, fields = {}) => {
    await opened
    if (stopped) throw new Error('Peer preview unavailable')
    const id = ++sequence
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      const payload = { ...fields }
      if (payload.data) payload.data = Array.from(payload.data)
      post({ endpoint, id, op, fields: payload }).catch((e) => {
        pending.delete(id)
        reject(e)
      })
    })
  }
  const peer = makePeer(request, (fn) => {
    receive = fn
  })
  const dock = {
    peer,
    hello: () => request('hello'),
    ready: request('hello'),
    account: location.pathname.slice(1),
  }
  peer.testContacts = () => request('contacts')
  peer.addTestContact = (user) => {
    if (!window.confirm('Add @' + user + ' to your disposable test contacts?'))
      return peer.testContacts()
    return request('add-contact', { account: user })
  }
  window.psiPreview = {
    dock,
    clientPlugin: () => ({
      async call(method, args) {
        let result = await post({ method, args })
        if (result.approval) {
          const { approval: a, challenge } = result
          let question
          if (a.what === 'balances') {
            question =
              'Allow Coinopoly to read your balances, pending transfers and accepted or rejected tokens on this device?'
          } else if (a.what === 'accept') {
            question =
              'Accept OPLY (test token #' +
              a.token +
              ') in @' +
              a.user +
              '’s wallet?\nRanked results are public. The issuer @cryptopoly can see and restrict transfers, recall, freeze or cancel this game token. Transfers to @ex are blocked.'
          } else if (a.what === 'payment') {
            const incoming = a.from.trustee === 'cryptopoly' && a.to.beneficiary === a.user
            const account = (who) =>
              '@' +
              who.beneficiary +
              (who.trustee === who.beneficiary ? '' : ' (held by @' + who.trustee + ')')
            question = [
              account(a.from) +
                ' pays ' +
                a.amount +
                ' of test token #' +
                a.token +
                ' to ' +
                account(a.to),
              a.memo,
              method === 'join' || method === 'stake_seat'
                ? 'Approve this one-time ante?'
                : incoming
                  ? 'Receive this OPLY in your wallet?'
                  : 'Approve this one-time transfer?',
            ].join('\n')
          } else throw Error('Unexpected test Wallet approval.')
          const allow = window.confirm('PsiDE test wallet • no real funds\n' + question)
          result = await post({ challenge, allow })
        }
        return result.value
      },
    }),
  }
}

function attachStream(user, res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
  const endpoint = randomUUID()
  const push = (m) => res.write('data: ' + JSON.stringify(m) + '\n\n')
  const link = router.attach(user, (m) => push({ ...m, data: Array.from(m.data) }))
  endpoints.set(endpoint, { user, link, push })
  push({ endpoint })
  const timer = setInterval(() => res.write(': keepalive\n\n'), 15000)
  res.on('close', () => {
    clearInterval(timer)
    link.close()
    endpoints.delete(endpoint)
  })
}

async function handle(user, body) {
  if (body.endpoint) {
    const target = endpoints.get(body.endpoint)
    if (!target || target.user !== user || !Number.isSafeInteger(body.id))
      throw Error('Wrong preview session')
    const { fields, id, op } = body
    if (Array.isArray(fields.data)) fields.data = Uint8Array.from(fields.data)
    if (op === 'contacts' || op === 'add-contact') {
      if (!contacts.has(user)) contacts.set(user, new Set())
      const list = contacts.get(user)
      if (
        op === 'add-contact' &&
        ['alice', 'bob', 'carol', 'door'].includes(fields.account) &&
        fields.account !== user
      )
        list.add(fields.account)
      target.push({ reply: id, value: [...list] })
      return {}
    }
    Promise.resolve()
      .then(() => target.link.request(op, fields))
      .then(
        (value) => target.push({ reply: id, value }),
        (e) => target.push({ reply: id, error: e.message, code: e.code }),
      )
    return {}
  }
  if (body.challenge) {
    const request = sessions.get(body.challenge)
    if (!request || request.user !== user) throw Error('Test approval expired')
    sessions.delete(body.challenge)
    clearTimeout(request.timer)
    request.decide(body.allow === true)
    return request.done
  }
  if (!methods.has(body.method)) throw Error('Unknown sandbox action')
  let show
  const presented = new Promise((resolve) => {
    show = resolve
  })
  const done = lab
    .call(
      user,
      body.method,
      body.args,
      (row) =>
        new Promise((decide) => {
          const challenge = randomUUID()
          const timer = setTimeout(() => {
            sessions.delete(challenge)
            decide(false)
          }, 45000)
          sessions.set(challenge, { user, decide, timer, done })
          show({ approval: row, challenge })
        }),
    )
    .then(
      (value) => ({ value }),
      (e) => ({ error: e.message }),
    )
  return Promise.race([done, presented])
}

const assets = new Map([
  ['/alice', ['text/html', index]],
  ['/bob', ['text/html', index]],
  ['/carol', ['text/html', index]],
  ['/door', ['text/html', index]],
  ['/app.css', ['text/css', browserFiles.get('site/app.css') ?? '']],
  ['/app.js', ['text/javascript', app]],
  [
    '/bridge.js',
    ['text/javascript', '(' + bridge.toString() + ')(' + createPreviewPeer.toString() + ')'],
  ],
  ['/message-schema', ['application/octet-stream', schema]],
  ['/favicon.ico', ['image/x-icon', '']],
])
await addStore(assets, source)
mountPwa(assets, await buildPwa(sdk, project))
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    req.url.startsWith('/play/')
      ? playPolicy + "; frame-ancestors 'none'"
      : "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  )
  if (req.headers.host !== host) return res.writeHead(403).end()
  if (req.method === 'GET' && req.url === '/play')
    return res.writeHead(302, { location: '/play/' }).end()
  if (
    req.method === 'GET' &&
    /^\/(alice|bob|carol|door)\/events$/.test(req.url) &&
    req.headers['sec-fetch-site'] === 'same-origin'
  )
    return attachStream(req.url.split('/')[1], res)
  // Test accounts have no public photo. Keep the local avatar without a network proxy.
  if (req.url === '/proxy/profiles/graphql' && req.method === 'POST' &&
      req.headers['sec-fetch-site'] === 'same-origin') {
    req.resume()
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"data":{"avatar":""}}')
  }
  if (req.method === 'GET' && assets.has(req.url)) {
    const [type, data] = assets.get(req.url)
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(data)
    return
  }
  if (
    req.method !== 'POST' ||
    !['/alice', '/bob', '/carol', '/door'].includes(req.url) ||
    req.headers.origin !== 'http://' + host ||
    req.headers['content-type'] !== 'application/json'
  )
    return res.writeHead(403).end()
  res.setHeader('Content-Type', 'application/json')
  try {
    const chunks = []
    let length = 0
    for await (const bytes of req) {
      if ((length += bytes.length) > 16384) throw Error('Large sandbox request')
      chunks.push(bytes)
    }
    const result = await handle(req.url.slice(1), JSON.parse(Buffer.concat(chunks)))
    res.end(JSON.stringify(result))
  } catch (e) {
    res.end(JSON.stringify({ error: e.message }))
  }
})
server.listen(port, '127.0.0.1', () => {
  host = '127.0.0.1:' + server.address().port
  const root = 'http://' + host
  console.log('Disposable PsiDE test ledger · no real tokens')
  console.log('Store  ' + root + '/')
  console.log('Install offline solo  ' + root + '/play/')
  console.log('Alice  ' + root + '/alice')
  console.log('Bob    ' + root + '/bob')
  console.log('Carol  ' + root + '/carol')
  console.log('Door   ' + root + '/door')
  console.log(
    'Open one window per player on this computer. Stop with Ctrl+C to discard all test balances.',
  )
  if (process.platform === 'darwin' && process.env.CRYPTOPOLY_OPEN === '1') {
    const child = spawn('/usr/bin/open', [root + '/alice', root + '/bob'], {
      stdio: 'ignore',
    })
    child.on('error', () => console.warn('Open the two links above.'))
  }
})
