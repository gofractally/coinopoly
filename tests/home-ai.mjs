// node tests/home-ai.mjs <prepared PsiDE SDK> <Cryptopoly release> <ai client-plugin.wasm>
// Real Supervisor and compiled plugins in a fresh SDK session without Vault keys.
// No provider key, chain writes or network traffic are required.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fixture, sdkImport } from '../tools/lab.mjs'

const [, , sdk, release, aiFile] = process.argv
assert(sdk && release && aiFile, 'Pass the SDK, compiled game directory and AI plugin')
const { ClientHost, createTableStore, memoryBackend, memoryOutside, memorySubscribed } =
  await sdkImport(sdk, 'sdk/live-host.mjs')
// Confirm that both the application view and the package disclose the
// optional AI and Files dependencies, even without their plugins loaded.
const { readTree } = await sdkImport(sdk, 'host.mjs')
const { projectInfo, applicationGroups } = await sdkImport(sdk, 'app-view.mjs')
const { apiCatalog } = await sdkImport(sdk, 'account-api.mjs')
const { dependencyPicker } = await sdkImport(sdk, 'dependencies.mjs')
const files = await readTree(resolve(release, 'source'))
const catalog = await apiCatalog()
const info = projectInfo(files)
const rows = dependencyPicker({ files, ...catalog, parts: info.parts }).rows
const listed = rows.find((r) => r.name === 'ai')
assert(listed?.explicit && listed.sources.includes('client/cryptopoly_plugin.rs'))
const group = new Map(applicationGroups(files, new Map(), info, catalog.index)).get('Dependencies')
assert.equal(group.find((r) => r.name === 'ai')?.reason, listed.reason)
const app = JSON.parse(await readFile(resolve(release, 'psibase.json'), 'utf8'))
assert.equal(app.dependencies.ai.reason, listed.reason)
assert.match(listed.reason, /optional/i)
console.log('PsiDE dependencies and release list @ai for optional AI features.')
const filesApp = rows.find((r) => r.name === 'ipfs')
assert(filesApp?.explicit)
assert.equal(group.find((r) => r.name === 'ipfs')?.reason, filesApp.reason)
assert.equal(app.dependencies.ipfs.reason, filesApp.reason)
assert.match(filesApp.reason, /Vault-encrypted chat settings/)
console.log('PsiDE and release list @ipfs for optional encrypted settings sync.')

const compile = async (file) => WebAssembly.compile(await readFile(file))
const supervisor = await compile(resolve(sdk, 'sdk/supervisor.wasm'))
const plugins = new Map([
  ['cryptopoly', await compile(resolve(release, 'client/client-plugin.wasm'))],
  ['ai', await compile(aiFile)],
])
const user = 'alice'
const host = new ClientHost({
  user, session: 1, chain: fixture, now: Date.now, setTimeout, clearTimeout,
  token: () => undefined,
  log: (msg) => console.log(msg),
  broker: async () => supervisor,
  loadPlugin: async (name) => plugins.get(name),
  pluginAgain: async () => ({ file: 'same', block: 1 }),
  tables: createTableStore(user, memoryBackend()),
  subscribed: memorySubscribed(),
  outsideStore: memoryOutside(),
  headStamp: async () => 1,
})
let sequence = 0
const prompts = [], pending = new Map()
function page(app) {
  const channel = {
    app, shell: 'home', page: true,
    send(msg) {
      if (msg.kind === 'dock-present') prompts.push(msg)
      if (msg.kind !== 'reply') return
      const job = pending.get(msg.id)
      if (!job) return
      pending.delete(msg.id)
      clearTimeout(job.timer)
      if (msg.ok) job.resolve(JSON.parse(msg.json))
      else job.reject(Error(msg.message))
    },
  }
  host.attach(channel)
  return {
    call(method, args) {
      return new Promise((resolve, reject) => {
        const id = ++sequence
        const timer = setTimeout(() => reject(Error('No answer for ' + app + '.' + method)), 5000)
        pending.set(id, { resolve, reject, timer })
        host.call(channel, id, method, JSON.stringify(args))
      })
    },
  }
}

try {
  const game = page('cryptopoly')
  // The Files plugin is deliberately absent. Account and envelope checks
  // must reject these calls locally, without consulting Files or the Vault.
  for (const method of ['settings_allowed', 'settings_request', 'settings_read', 'settings_write']) {
    const payload = method === 'settings_write' ? {bytes:'00', was:null} : {}
    await assert.rejects(game.call(method, {user:'bob', ...payload}), /account changed/i)
  }
  const envelope = {v:1, alg:'A256GCM', nonce:'aa'.repeat(12), data:'01'.repeat(16)}
  for (const invalid of [
    {}, {model:'local'}, {...envelope, nonce:'ff'}, {...envelope, data:'bad'},
    {...envelope, data:'zz'.repeat(16)}, {...envelope, text:'unexpected'},
    {...envelope, data:'01'.repeat(65536)},
  ]) {
    const bytes = Buffer.from(JSON.stringify(invalid)).toString('hex')
    await assert.rejects(game.call('settings_write', {user, bytes, was:null}), /Vault-sealed/)
  }
  assert.equal(prompts.length, 0)
  console.log('Settings methods reject other accounts, plaintext, malformed envelopes and oversized writes.')
  // An empty SDK session has no saved credentials. Exercise the same public
  // plugin boundary used by the live game, without simulating the old relay.
  for (const method of ['ai_status', 'ai_models']) {
    const result = JSON.parse(await game.call(method, {}))
    assert.equal(result.ready, false)
    assert.deepEqual(result.models, [])
  }
  const move = { provider: 'local', model: 'fixture', connection: 'a'.repeat(32), actor: 1, board: '{}' }
  for (const field of [{ provider: 'other' }, { model: '' }, { connection: '' }, { board: 'x' }, { actor: 4 }]) {
    await assert.rejects(game.call('ai_move', { ...move, ...field }), /Invalid practice move/)
  }
  // Guessing an opaque identifier cannot use a model or open a billing prompt.
  await assert.rejects(game.call('ai_move', move))
  const review = { policy: 'No spoilers', provider: move.provider, model: move.model, connection: move.connection, text: 'Trade Hive for 220 credits?' }
  for (const field of [
    { provider: 'other' }, { model: '' }, { connection: 'bad' }, { text: '  ' },
    { text: 'two\nlines' }, { text: 'x'.repeat(361) }, {policy:'x'.repeat(401)}, {policy:'no\0secrets'},
  ]) {
    await assert.rejects(game.call('ai_review', { ...review, ...field }), /Invalid chat review/)
  }
  // Valid input reaches the AI plugin's share check. A missing method or
  // broken ABI must not masquerade as a successful permission test.
  await assert.rejects(game.call('ai_review', review), /model shared with this app/i)
  assert.equal(prompts.length, 0)
  console.log('The compiled game sees no models in a fresh session. Invalid and unshared moves and chat reviews were rejected.')
} finally {
  host.end()
  for (const { timer } of pending.values()) clearTimeout(timer)
}
