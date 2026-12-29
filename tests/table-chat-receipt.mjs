// node tests/table-chat-receipt.mjs SDK BUILT_RELEASE
// Legacy report compatibility in a disposable VM with no Vault installed.
// The current sender cannot produce any of these old P-256 receipts.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {sdkImport, readServices} from '../tools/lab.mjs'
import {basic} from './oply-full.mjs'
import {termsId} from '../src/receipts.js'

const [sdk,release] = process.argv.slice(2)
const {createRuntime} = await sdkImport(sdk,'chain-runtime.mjs')
const vm = await createRuntime()
const services = await readServices(release)
const modules = [services.oply, services['oply+1']]
vm.stageServices(modules,'oply')
const run = data=>vm('chain_live',JSON.stringify({now:basic.now,...data}))
const boot = run({op:'boot',app:'oply',services:modules.map(m=>createHash('sha256').update(m).digest('hex'))})
assert(boot.ok,boot.error)
const submit = (user,method,params)=>run({op:'submit',user,
  actions:[{service:'oply',method,bytes:params.toString('hex')}]})
const u32 = n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
const u64 = n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b}
function strings(xs) {
  let offset=4*xs.length
  return Buffer.concat([...xs.map(x=>{const field=u32(offset);offset+=Buffer.byteLength(x);return field}),
    ...xs.map(x=>Buffer.from(x))])
}
function enroll({network,accounts,token,ante,keys,commitments,nonce,rounds}) {
  let offset=36
  const tail=[]
  const field=bytes=>{const pos=u32(offset);offset+=bytes.length;tail.push(bytes);return pos}
  const fields=[u32(36),field(Buffer.from(network)),field(strings(accounts)),u32(token),u64(ante),
    field(strings(keys)),field(strings(commitments)),field(Buffer.from(nonce)),u32(rounds)]
  return Buffer.concat([...fields,...tail])
}
const {actions}=JSON.parse(await readFile(release+'/interfaces/oply/vectors/pssz.json'))
const vector=actions.enroll.params
assert.equal(enroll(JSON.parse(vector.ijson)).toString('hex'),vector.validHex)
const fixed=JSON.parse(await readFile(new URL('./table-chat-vector.json',import.meta.url)))
const {terms,session,text:line}=fixed
const proof=Uint8Array.from(Buffer.from(fixed.proofHex,'hex'))
assert.equal(await termsId(terms),session)
const explain = data=>submit('bob','explainChat',Buffer.concat([u32(4),u32(4),data]))
const joined = submit('bob','enroll',enroll(terms))
assert(joined.ok,joined.error)
assert(!explain(proof).ok,'A key listed by another user is insufficient')
const second = submit('alice','enroll',enroll(terms))
assert(second.ok,second.error)
const answer = explain(proof)
assert(answer.ok,answer.error)
const expected = Buffer.concat([u32(16),u64(terms.accounts[0]),u32(16),u32(16+Buffer.byteLength(line)),
  Buffer.from(line),Buffer.from(session)])
assert.deepEqual(answer.returns,[expected.toString('hex')])
for(const offset of [0,4,36,37,53,117,121]) {
  const invalid=proof.slice()
  invalid[offset]^=1
  assert(!explain(invalid).ok,'accepted changed byte '+offset)
}
assert(!explain(new Uint8Array(2049)).ok)
console.log('Compiled Coinopoly verified legacy PSSZ receipts, confirmed seat, exact text and session, and rejected altered evidence.')
