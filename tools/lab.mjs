// One in-memory PsiDE VM. Each call runs through Home's selected test identity,
// the compiled client plugin, Wallet, Transact and the compiled services.
// No node URL, persistent credentials or external signer are used.
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const sdkImport = (sdk, file) =>
  import(pathToFileURL(resolve(sdk, file)).href)
export const fixture =
  '000000027ef905cd6f42a86d923fb96f89944beca3e6f9d4f1b8019dcded7ecc'

export async function createSandbox(sdk, release) {
  const { createLab } = await sdkImport(sdk, 'live.mjs')
  const read = (path) => readFile(resolve(release, path))
  const plugin = await read('client/client-plugin.wasm')
  const modules = {}
  for (const n of ['cryptopoly', 'cryptopoly+1'])
    modules[n] = await read('server/' + n + '.wasm')
  let session = 0,
    current,
    serial = Promise.resolve(),
    messageId = 0,
    user = null
  const messages = []
  const send = (msg) => machine.handle({ session, ...msg })
  const machine = await createLab(
    (m) => {
      if (m.type === 'receipt') messages.push(m)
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
              m.row.asker !== 'cryptopoly' ||
              m.row.what !== 'payment'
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
    'cryptopoly',
  )
  if (machine.snapshot().chain !== fixture)
    throw Error('Unexpected PsiDE test fixture')
  // Home supports one selected identity at a time. Serialize calls and supply
  // a fresh session number every time control passes to the other player.
  function call(actor, method, args = {}, approve = () => false) {
    const run = serial.then(async () => {
      if (user !== actor) {
        machine.start(actor, ++session)
        user = actor
      }
      let timer
      try {
        return await new Promise((resolve, reject) => {
          const id = ++messageId
          current = { id, resolve, reject, approve }
          timer = setTimeout(() => {
            user = null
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
    receipts: messages,
    snapshot: () => machine.snapshot(),
    close: () => machine.close(),
  }
}
