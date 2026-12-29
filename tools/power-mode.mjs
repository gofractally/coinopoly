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
    out: { type: 'string' },
    'power-play': { type: 'boolean', default: false },
    'disposable-lab': { type: 'boolean', default: false },
  },
})
const native = values['power-play']
if (!values.out || native === values['disposable-lab'])
  throw Error('Use node tools/power-mode.mjs --out <new source directory> (--disposable-lab | --power-play)')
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
    throw Error('Expected exactly one unmodified work setting in ' + name)
  files.set(name, Buffer.from(original.replace(regex, replace)))
}
const provider =
  '480f0e8a013f5825ebe1c4d182471cd13e7a4aeca243db271d1a71fe63777d4a'
if (native) {
  const contract = files.get('tools/optional/pwp/contract.json')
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
  files.set('deps/pwp/contract.json', contract)
  pin('app.toml', /^\[dependencies\]$/gm,
    '[dependencies]\n"pwp" = "Verify each PoWeR Play roll and credit its native weight immediately to the authenticated miner."')
  const lock = JSON.parse(text('dependencies.lock'))
  lock.interfaces.pwp = {
    sha256: id,
    methods: ['awardWork', 'proveWork', 'workAt', 'workRound'],
  }
  json('dependencies.lock', lock)
  const note = 'Native PoWeR Play requires the reviewed PWP service. Mining uses up to six CPU workers and one transaction per roll. This can increase heat, battery use and network costs. Collect eligible PSI through PoWeR Play after each round closes. No payment is guaranteed.'
  files.set('appstore/terms.md',Buffer.from(text('appstore/terms.md') + '\n' + note + '\n'))
} else {
  // Only the test suite uses this variant. Its synthetic tickets have no
  // value and cannot call the native PWP provider.
  pin('src/network.js', /export const TEST_NETWORK = false/g, 'export const TEST_NETWORK = true')
  pin('shared/oply_types.rs', /pub const TEST_NETWORK: bool = false;/g, 'pub const TEST_NETWORK: bool = true;')
  // The isolated 0.2 VM has the SDK's account-based R1 checker and no
  // native verifier code rows. Keep this adapter entirely out of releases.
  // Use only the interface embedded in the exact locked SDK.
  const sdk = process.env.PSIDK_HOME
  if (!sdk) throw Error('Set PSIDK_HOME to your installed SDK before generating the VM fixture')
  const kit = join(sdk, 'ide', 'sdk')
  if (JSON.parse(await readFile(join(kit, 'cargo.lock'))).sdk !== JSON.parse(text('pside.lock')).sdk)
    throw Error('The VM fixture requires the SDK pinned in pside.lock')
  const schema = JSON.parse(await readFile(join(kit, 'interfaces.json')))['verify-r1']
  const bytes = Buffer.from(JSON.stringify(schema, null, 2) + '\n')
  const lock = JSON.parse(text('dependencies.lock'))
  lock.interfaces['verify-r1'].sha256 = createHash('sha256').update(bytes).digest('hex')
  files.set('deps/verify-r1/contract.json', bytes)
  json('dependencies.lock', lock)
  pin('services/oply.rs', /        let db = KvHandle::new\(DbId::Native,[^;]*;\n        let code = kv_get::<CodeRow, _>[\s\S]*?reply\.as_slice\(\) == \[1\],/g,
    `        let claim = Claim {
            service: verify_r1::SERVICE,
            rawData: [DER.to_vec(), decode(key, 33)].concat(),
        };
        check(
            verify_r1::Wrapper::call().verifySys(digest, claim, signature),`)
  const warning = 'Disposable lab only. Synthetic work is enabled. Never install this test variant on a public network.\n\n'
  for (const page of ['README.md', 'ESCROW.md', 'appstore/terms.md'])
    files.set(page, Buffer.from(warning + text(page)))
}
// Creating the destination without recursion refuses every pre-existing
// directory. Check the templates before writing anything to disk.
await mkdir(out, { mode: 0o700 })
for (const [name, bytes] of files) {
  const target = join(out, name)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, bytes, { flag: 'wx' })
}
console.log('Prepared ' + (native ? 'native PoWeR Play' : 'disposable test') + ' project in ' + out)
