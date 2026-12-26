// Create a separate source tree. No node, remote wallet, or deployment command.
import { mkdir, readFile, writeFile, realpath, readdir } from 'node:fs/promises'
import {
  join,
  resolve,
  dirname,
  basename,
  relative,
  isAbsolute,
  sep,
} from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createHash } from 'node:crypto'

const { values } = parseArgs({
  options: {
    'chain-id': { type: 'string' },
    out: { type: 'string' },
    'power-play': { type: 'boolean', default: false },
  },
})
const chain = values['chain-id']?.toLowerCase()
const native = values['power-play']
const fixture =
  '000000027ef905cd6f42a86d923fb96f89944beca3e6f9d4f1b8019dcded7ecc'
if (!/^[0-9a-f]{64}$/.test(chain) || !values.out)
  throw Error(
    'Use node tools/target-network.mjs --chain-id <64 hex digits> --out <new source directory> [--power-play]',
  )
if (chain === fixture || /^0+$/.test(chain))
  throw Error('Choose a chain distinct from the practice and PsiDE fixture IDs')
const src = await realpath(fileURLToPath(new URL('../', import.meta.url)))
const dest = resolve(values.out)
const out = join(await realpath(dirname(dest)), basename(dest))
const delta = relative(src, out)
if (!isAbsolute(delta) && delta !== '..' && !delta.startsWith('..' + sep))
  throw Error('Choose a new directory outside the project')
const files = new Map()
async function read(path = '') {
  for (const item of await readdir(join(src, path), { withFileTypes: true })) {
    if (
      item.name.startsWith('.') ||
      ['target', 'node_modules'].includes(item.name)
    )
      continue
    const name = join(path, item.name)
    if (item.isDirectory()) await read(name)
    else if (item.isFile() && !/\.(?:pfx|p12|key|pem|wasm|zip)$/i.test(name))
      files.set(name, await readFile(join(src, name)))
    else
      throw Error(
        'Remove generated files, keys or symbolic links before packaging: ' +
          name,
      )
  }
}
await read()
const text = (name) => files.get(name).toString('utf8')
function json(name, value) {
  files.set(name, Buffer.from(JSON.stringify(value, null, 2) + '\n'))
}
function pin(name, regex, replace) {
  const original = text(name)
  if (Array.from(original.matchAll(regex)).length !== 1)
    throw Error('Expected exactly one unmodified demo pin in ' + name)
  files.set(name, Buffer.from(original.replace(regex, replace)))
}
pin(
  'src/network.js',
  /\bexport\s+const\s+CHAIN_ID\s*=\s*(['"`]?)([0-9a-f]{64})\1/g,
  (_m, _quote, id) => {
    if (id !== fixture) throw Error('Start with the original demo project')
    return "export const CHAIN_ID = '" + chain + "'"
  },
)
pin(
  'src/network.js',
  /\bexport\s+const\s+TEST_NETWORK\s*=\s*(['"`]?)true\1(?![A-Za-z0-9_])/g,
  'export const TEST_NETWORK = false',
)
pin(
  'shared/cryptopoly_types.rs',
  /pub\s+const\s+ALLOWED_NETWORK\s*:\s*\&str\s*=\s*PSIDE_FIXTURE\s*;/g,
  'pub const ALLOWED_NETWORK: &str = "' + chain + '";',
)
const account = JSON.parse(text('psibase.json'))
account.dependencies.tokens.reason =
  'Review the exact stake and claim payouts through Wallet on the configured network.'
account.dependencies.home.reason =
  'Use the selected account and chain identity for each transaction.'
const provider =
  '480f0e8a013f5825ebe1c4d182471cd13e7a4aeca243db271d1a71fe63777d4a'
if (native) {
  const contract = files.get('deps/pwp/contract.json')
  const id = 'ee6bcf21078799fd2367b3ed10c96de010244db0887655ddcbc1231d2a0e386a'
  if (
    !contract ||
    createHash('sha256').update(contract).digest('hex') !== id ||
    !text('shared/cryptopoly_types.rs').includes(provider)
  )
    throw Error('PowerPlay provider pin or schema changed')
  pin(
    'src/network.js',
    /\bexport\s+const\s+NATIVE_POWER\s*=\s*false\b/g,
    'export const NATIVE_POWER = true',
  )
  pin(
    'shared/cryptopoly_types.rs',
    /pub\s+const\s+NATIVE_POWER\s*:\s*bool\s*=\s*false\s*;/g,
    'pub const NATIVE_POWER: bool = true;',
  )
  const manifest = JSON.parse(text('pside.json'))
  for (const component of manifest.components)
    if (['service', 'query'].includes(component.role))
      component.dependencies.push('pwp')
  json('pside.json', manifest)
  const lock = JSON.parse(text('dependencies.lock'))
  lock.interfaces.pwp = {
    sha256: id,
    methods: ['awardWork', 'proveWork', 'workAt', 'workRound'],
  }
  json('dependencies.lock', lock)
  account.dependencies.pwp = {
    reason:
      'Verify per-turn PoWer Play work and assign any qualifying native weight to the attested winners.',
  }
  account.dependencies.tokens.reason =
    'Approve Wallet transfers, issue CPL for verified games and enforce its public beneficiary ranking.'
}
json('psibase.json', account)
json('network-target.json', {
  chainId: chain,
  service: 'cryptopoly',
  query: 'cryptopoly+1',
  testFixture: false,
  nativePower: native,
  pwpCodeHash: native ? provider : null,
  review: 'Required before deployment',
})
const warning =
  '**Network build for review.** This source targets chain `' +
  chain +
  '`. If installed on that network, approved antes can move real assets. The local test instructions refer to the original disposable build. This command made no network changes.\n\n'
for (const page of ['README.md', 'ESCROW.md', 'PROTOCOL.md'])
  if (files.has(page)) files.set(page, Buffer.from(warning + text(page)))
const profile = JSON.parse(text('appstore/profile.json'))
profile.summary =
  'A 3D property game with wallet-funded tables, signed turns and a five-minute dispute window.'
if (native)
  profile.summary =
    'Play multiplayer property games with signed results. Verify PoWer Play work and compete for CPL.'
json('appstore/profile.json', profile)
const publicLobbyNotice =
  'Choose Lobby → Host game to post an ante. Open seats go to the first players to deposit the same amount. The pot follows final eligible cash balances. For example, 1,200 and 800 credits split 2 PSI into 1.2 and 0.8 PSI. If all eligible balances are zero the split is equal. Withdraw before the table fills to cancel it. Each player claims their own refund on cancellation, after one hour without filling, or after five minutes without unanimous confirmation once full. For practice, select a free room or share a short code. Type /help in table chat for trading and turn shortcuts. Public posts and game listings are on-chain transactions. Listings last up to one hour. Earlier activity remains in chain history. Keep private details out of chat.\n\n' +
  text('appstore/terms.md').slice(text('appstore/terms.md').indexOf('## Chat safety')) + '\n'
const mining = native
  ? '\nPoWer Play is enabled for the reviewed PWP service hash. An enrolled account submits a transaction for each roll. Network resource costs may apply. Only jointly signed completed schedules can earn CPL. CPL beneficiary totals are public. The installer retains the native issuer powers required by Tokens. Any qualifying PoWer Play weight is assigned to the highest finishing accounts after settlement. No PSI payment is guaranteed.\n'
  : ''
files.set(
  'appstore/listing.md',
  Buffer.from(
    '# Cryptopoly\n\n' +
      warning +
      text('appstore/listing.md').split('## Choose a table')[0] +
      publicLobbyNotice +
      'For practice, select a local game. Funded multiplayer requires Home, a peer connection and approval of the stake. Players who fail to respond during a dispute can lose their entire ante.\n' +
      mining,
  ),
)
files.set(
  'appstore/terms.md',
  Buffer.from(
    '# Network build review\n\n' +
      warning +
      publicLobbyNotice +
      'This is an unaudited development build. A disclosed stake is held by the game service. A unanimous exit distributes the pot according to final cash balances. If an exit is disputed, confirm the current claim or submit a later unanimous checkpoint. Each replacement clears prior confirmations and starts a new five-minute window. Only the submitter is immediately confirmed. Unconfirmed seats at expiry are marked abandoned and forfeit their shares. Claim your own payout after settlement. Your account, stake and settlement details are public. Independent review of custody, game rules, disclosures and applicable requirements is pending.\n' +
      mining,
  ),
)
// Creating the destination without recursion refuses every pre-existing
// directory. Check the templates before writing anything to disk.
await mkdir(out, { mode: 0o700 })
for (const [name, bytes] of files) {
  const target = join(out, name)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, bytes, { flag: 'wx' })
}
console.log('Prepared source for chain ' + chain + ' in ' + out)
console.log(
  'No network calls, signatures or deployments. Review the generated metadata before use.',
)
