// One in-memory PsiDE VM. Each call runs through Home's selected test identity,
// the compiled client plugin, Wallet, Transact and the compiled services.
// No node URL, persistent credentials or external signer are used.
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const sdkImport = (sdk, file) =>
  import(pathToFileURL(resolve(sdk, file)).href)
// Legacy synthetic receipts bind a particular VM, never the application.
import { duel } from '../tests/cpl-vectors.mjs'
export const fixture = duel.args.network

// Runs only inside the disposable VM's boot hook, before a view exists.
// No action constructor or setup authority is exposed to a page.
export function setupTestToken(submit) {
  const action = (method, args) => ({ service: 'tokens', method, args })
  const own = (user) => ({
    trustee: user,
    beneficiary: user,
    kind: 0,
    tag: '0',
  })
  const [id] = submit('alice', [
    action('createWith', {
      precision: 2,
      max_issued: { value: 200000 },
      settings: 7,
      may_proxy: 0,
    }),
  ])
  if (id !== '02000000') throw Error('Unexpected disposable token ID')
  const token = (method, args = {}) => action(method, { token_id: 2, ...args })
  submit('alice', [
    token('setName', { name: 'chips' }),
    token('mint', { amount: { value: 200000 }, memo: 'Disposable test chips' }),
  ])
  for (const who of ['alice', 'bob'])
    submit(who, [token('accept'), token('setState', { state: 1 })])
  submit('alice', [
    token('transfer', {
      from: own('alice'),
      to: own('bob'),
      amount: { value: 100000 },
      memo: 'Disposable test chips',
      data: '',
      flags: 0,
      terms: 0,
    }),
  ])
}

// Deployment filenames and account suffixes are different. Use the same
// manifest as the node and read only direct children of the service directory.
export async function readServices(release) {
  const { account, code } = JSON.parse(await readFile(resolve(release, 'psibase.json'), 'utf8'))
  if (account !== 'oply' || !code || Object.keys(code).length !== 2)
    throw Error('Expected the Coinopoly service and query')
  const modules = {}
  for (const [file, suffix] of Object.entries(code)) {
    if (!/^server\/[a-z][a-z0-9-]*\.wasm$/.test(file) ||
        !['', '+1'].includes(suffix) || Object.hasOwn(modules, account + suffix))
      throw Error('Invalid Coinopoly service mapping')
    modules[account + suffix] = await readFile(resolve(release, file))
  }
  return modules
}

export async function createSandbox(sdk, release) {
  const { createLab } = await sdkImport(sdk, 'live.mjs')
  const read = (path) => readFile(resolve(release, path))
  const plugin = await read('client/client-plugin.wasm')
  const modules = await readServices(release)
  let session = 0,
    current,
    serial = Promise.resolve(),
    messageId = 0,
    user = null
  const messages = []
  const streams = new Map()
  const sessions = new Map()
  let lastSession = 0,
    seeded = false
  const send = (msg) => machine.handle({ session, ...msg })
  const machine = await createLab(
    (m) => {
      if (m.type === 'receipt') messages.push(m)
      if (m.type === 'live' || m.type === 'live-end') streams.get(m.id)?.(m)
      if (m.session !== session || !current) return
      const req = current
      if (m.type === 'reply' && m.id === req.id) {
        if (m.error) req.reject(Error(m.error))
        else req.resolve(m.value)
      } else if (m.type === 'approval') {
        Promise.resolve()
          .then(async () => {
            if (
              m.app !== 'tokens' ||
              m.row.user !== user ||
              m.row.asker !== 'oply' ||
              m.row.sender !== 'oply' ||
              m.row.what !==
                {
                  join: 'payment',
                  stake_seat: 'payment',
                  refund_seat: 'payment',
                  read_wallet: 'balances',
                  accept_oply: 'accept',
                  collect_oply: 'payment',
                  send_oply: 'payment',
                  claim: 'payment',
                }[req.method]
            )
              throw Error('Unexpected wallet request')
            const allow = await req.approve(m.row)
            if (current === req)
              await send({ type: 'decision', id: m.id, allow: allow === true })
          })
          .catch(req.reject)
      } else if (m.type === 'fault') req.reject(Error(m.message))
    },
    plugin,
    false,
    modules,
    'oply',
    {
      setupLedger(submit) {
        setupTestToken(submit)
        seeded = true
      },
    },
  )
  // Keep up to four isolated test identities alive so Wallet read grants survive
  // a turn switch. Older kits support only one Home channel at a time.
  function call(actor, method, args = {}, approve = () => false) {
    const run = serial.then(async () => {
      if (user !== actor) {
        if (!sessions.has(actor)) {
          let companion =
            seeded &&
            sessions.size > 0 &&
            sessions.size < 4 &&
            !!actor &&
            !sessions.has('')
          try {
            machine.start(actor, ++lastSession, companion)
          } catch (error) {
            // Kits with only two simultaneous preview channels can still
            // switch to a third account by starting a fresh Home channel.
            if (
              !companion ||
              sessions.size < 2 ||
              !String(error).includes('Choose a distinct test account')
            )
              throw error
            companion = false
            machine.start(actor, ++lastSession, false)
          }
          if (!companion) sessions.clear()
          sessions.set(actor, lastSession)
        }
        session = sessions.get(actor)
        user = actor
      }
      let timer
      try {
        return await new Promise((resolve, reject) => {
          const id = ++messageId
          current = { id, method, resolve, reject, approve }
          timer = setTimeout(() => {
            user = null
            sessions.clear()
            machine.close()
            reject(Error('Test request timed out'))
          }, 60000)
          Promise.resolve(send({ type: 'call', id, method, args })).catch(
            reject,
          )
        })
      } finally {
        clearTimeout(timer)
        current = null
      }
    })
    serial = run.catch(() => {})
    return run
  }
  return {
    call,
    async watch(query, onFrame) {
      if (!session) throw Error('Select a Home identity before subscribing')
      const channel = session
      const id = ++messageId
      streams.set(id, onFrame)
      await send({ type: 'live', id, query })
      return () => {
        streams.delete(id)
        return machine.handle({ session: channel, type: 'stop', id })
      }
    },
    // Only SDKs with the setup hook install a second, independent game token.
    hasTestToken: seeded,
    receipts: messages,
    snapshot: () => machine.snapshot(),
    close: () => machine.close(),
  }
}
