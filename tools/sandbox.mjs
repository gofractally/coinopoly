// A disposable localhost-only game table for two browsers. PsiDE's normal
// preview gives each browser its own VM. This runs both seats on one VM.
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createSandbox, sdkImport } from './lab.mjs'

const [sdk, release, requested = '4873'] = process.argv.slice(2)
if (!sdk || !release)
  throw Error('Usage: node tools/sandbox.mjs PSIDE_SDK BUILT_RELEASE [PORT]')
const source = fileURLToPath(new URL('../', import.meta.url))
const { readTree } = await sdkImport(sdk, 'host.mjs')
const { nativeView } = await sdkImport(sdk, 'preview-build.mjs')
const { build } = await sdkImport(sdk, 'engine.mjs')
const project = await readTree(source)
for (const file of ['schema.bin', 'schema.graphql'])
  project.set(
    'schema/' + file,
    await readFile(join(release, 'client-plugin/api', file)),
  )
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
  .replace(
    '<script type="module"',
    '<script src="./bridge.js"></script><script type="module"',
  )
const lab = await createSandbox(sdk, release)
const sessions = new Map()
const methods = new Set([
  'inspect',
  'join',
  'submit',
  'respond',
  'finalize',
  'claim',
  'cancel',
])
const port = Number(requested)
let host

// A native confirmation displays the exact approval returned by Wallet.
// Never accept a transfer on behalf of the player.
function bridge() {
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
  window.psiPreview = {
    clientPlugin: () => ({
      async call(method, args) {
        let result = await post({ method, args })
        if (result.approval) {
          const { approval: a, challenge } = result
          const allow = window.confirm(
            [
              'PsiDE test wallet • no real funds',
              '@' +
                a.user +
                ' pays ' +
                a.amount +
                ' of test token #' +
                a.token +
                ' to @' +
                a.to.beneficiary,
              a.memo,
              'Approve this one-time ante?',
            ].join('\n'),
          )
          result = await post({ challenge, allow })
        }
        return result.value
      },
    }),
  }
}

async function handle(user, body) {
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
  ['/app.css', ['text/css', browserFiles.get('site/app.css') ?? '']],
  ['/app.js', ['text/javascript', app]],
  ['/bridge.js', ['text/javascript', '(' + bridge.toString() + ')()']],
  ['/favicon.ico', ['image/x-icon', '']],
])
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  )
  if (req.headers.host !== host) return res.writeHead(403).end()
  if (req.method === 'GET' && assets.has(req.url)) {
    const [type, data] = assets.get(req.url)
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(data)
    return
  }
  if (
    req.method !== 'POST' ||
    !['/alice', '/bob'].includes(req.url) ||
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
    const result = await handle(
      req.url.slice(1),
      JSON.parse(Buffer.concat(chunks)),
    )
    res.end(JSON.stringify(result))
  } catch (e) {
    res.end(JSON.stringify({ error: e.message }))
  }
})
server.listen(port, '127.0.0.1', () => {
  host = '127.0.0.1:' + server.address().port
  const root = 'http://' + host
  console.log('Disposable PsiDE test ledger · no real tokens')
  console.log('Alice  ' + root + '/alice')
  console.log('Bob    ' + root + '/bob')
  console.log(
    'Use two windows on this computer. Stop with Ctrl+C to discard all test balances.',
  )
  if (process.platform === 'darwin' && process.env.CRYPTOPOLY_OPEN === '1') {
    const child = spawn('/usr/bin/open', [root + '/alice', root + '/bob'], {
      stdio: 'ignore',
    })
    child.on('error', () => console.warn('Open the two links above.'))
  }
})
