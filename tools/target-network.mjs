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
  'shared/oply_types.rs',
  /pub\s+const\s+ALLOWED_NETWORK\s*:\s*\&str\s*=\s*PSIDE_FIXTURE\s*;/g,
  'pub const ALLOWED_NETWORK: &str = "' + chain + '";',
)
const account = JSON.parse(text('psibase.json'))
account.dependencies.tokens.reason =
  'Deliver verified winnings to Coinopoly inboxes, block @ex and review optional Wallet transfers.'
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
    !text('shared/oply_types.rs').includes(provider)
  )
    throw Error('PowerPlay provider pin or schema changed')
  pin(
    'src/network.js',
    /\bexport\s+const\s+NATIVE_POWER\s*=\s*false\b/g,
    'export const NATIVE_POWER = true',
  )
  pin(
    'shared/oply_types.rs',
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
      'Verify each PoWeR Play roll and credit its native weight immediately to the authenticated miner.',
  }
  account.dependencies.tokens.reason =
    'Deliver verified winnings to Coinopoly inboxes, block @ex and review optional Wallet transfers.'
}
json('psibase.json', account)
json('network-target.json', {
  chainId: chain,
  service: 'oply',
  query: 'oply+1',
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
// Keep the gameplay listing and summary portable. Put network disclosures in the terms.
const tokenInfo = '\nFree OPLY games need no deposit. Finish at least 10 rounds over at least 10 minutes for a share proportional to final net worth. Only verified PoWeR Play games score. Accept the OPLY terms before withdrawing. Play only. No sale, barter, wagers or outside prizes. The issuer retains recall, freeze and cancellation. Transfers to and from @ex are blocked.\n'
const mining = native
  ? '\nPoWer Play is enabled for the reviewed PWP service hash. Each opted-in player mines every roll with up to six CPU workers and submits one transaction per roll. Heat and battery use can increase. Network resource costs may apply. The public leaderboard counts signed, completed matches only. Each player adds their payout minus 1,000 OPLY to their net score. The installer retains the native issuer powers required by Tokens. Each submitted proof that meets the native target credits its own miner in the same transaction. This credit survives losses, ties and early exits. Use PoWeR Play to collect after round closure, subject to available funds. No PSI payment is guaranteed.\n'
  : ''
files.set(
  'appstore/terms.md',
  Buffer.from(
    '# Network build review\n\n' +
      warning +
      'This is an unaudited development build. A disclosed stake is held by the game service. A unanimous exit distributes the pot according to final cash balances. If an exit is disputed, submit a new unanimous certificate or respond before the chain deadline. A newer valid checkpoint resets the five-minute deadline. Nonresponding seats forfeit their entire share. Claim your own payout after settlement. Your account, stake and settlement details are public. Independent review of custody, game rules, disclosures and applicable requirements is pending.\n' +
      tokenInfo + mining + '\n## OPLY play rules · Version 2\n\n' + text('services/terms/oply.txt'),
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
