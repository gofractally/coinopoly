// Run the *compiled* Coinopoly room rules against an isolated PsiDE VM.
// It accepts one project at a time, so a legal post reaches the unavailable
// Chat service, while an illegal one must stop earlier in postRoom.
// node tests/lobby-policy-chain.mjs PSIDE_SDK_PATH BUILT_RELEASE_PATH
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { sdkImport, readServices } from '../tools/lab.mjs'

const [sdk, release] = process.argv.slice(2)
assert(sdk && release, 'Pass a local PsiDE SDK and a Coinopoly test build')
const {createRuntime} = await sdkImport(sdk,'chain-runtime.mjs')
const vm = await createRuntime()
const services = await readServices(release)
const modules = [services.oply, services['oply+1']]
vm.stageServices(modules,'oply')
const now = Math.floor(Date.now()/1000)
const run = data=>vm('chain_live',JSON.stringify({now,...data}))
const boot = run({op:'boot',app:'oply',services:modules.map(m=>createHash('sha256').update(m).digest('hex'))})
assert(boot.ok,boot.error)

// PSSZ (String, String, Vec<u8>). Chat verifies the signature. In this
// single-service test only its size can be checked.
function pack(room,text,proof=Buffer.alloc(84)) {
  const first=Buffer.from(room), second=Buffer.from(text)
  const fields=Buffer.alloc(16)
  fields.writeUInt32LE(12,0)
  fields.writeUInt32LE(12,4)
  fields.writeUInt32LE(12+first.length,8)
  fields.writeUInt32LE(12+first.length+second.length,12)
  return Buffer.concat([fields,first,second,proof]).toString('hex')
}
const {actions}=JSON.parse(await readFile(join(release,'interfaces/oply/vectors/pssz.json'),'utf8'))
const {ijson,validHex}=actions.postRoom.params
const sample=JSON.parse(ijson)
assert.equal(pack(sample.room,sample.text,Buffer.from(sample.proof,'hex')),validHex)
function post(text,room='lobby',proof){
  const result=run({op:'submit',user:'alice',actions:[{service:'oply',method:'postRoom',bytes:pack(room,text,proof)}]})
  assert.equal(result.ok,false,'A preview without Chat must never silently publish')
  return result.error
}
assert.match(post('Hello','other'),/Unknown Coinopoly room/)
assert.match(post('Hello','lobby',Buffer.alloc(0)), /Invalid signed lobby message/)
assert.match(post(' '),/Invalid signed lobby message/)
for (const bad of ['', 'two\nlines', 'hidden\u202e', '🪙'.repeat(61)]) {
  assert.match(post(bad),/one line/)
}
for (const bad of [
  'https : / / x . co', 'custom://game', 'hxxps://play', 'mailto:alice',
  'ex ample [dot] com', 'e x a m p l e . c o m', 'foo[.]io', 'www dot foo dot xyz',
  'foo。net', 'dіscord.gg/code', 'a@b.org', '127.0.0.1:8080', 't.me/game',
  'f.u.c.k', '𝐟𝐮𝐜𝐤', 'sh1t', 'f***', 'send nudes', 'sexy pics',
  'DM me', 'what’s your real name?', 'send me your phone #', 'how old are you?',
  'where do you live?', 'text me on WhatsApp', 'call 555-123-4567',
  'free gift card', 'free iPhone', 'Buy Nike shoes', 'buy my sneakers',
  'follow me on TikTok', 'promo code', 'check out my store', 'click here', 'x'.repeat(20),
]) {
  assert.match(post(bad),/game-friendly/i,bad)
}
const missing=post('Ready for a practice game?')
assert.match(missing,/service|chat|account|code/i)
for (const good of [
  'Trade DOT for LINK?', 'I bid 3.75 PSI', 'Mt. Gox', 'Pass', 'Coinbase/Kraken/Bullish',
  'Nice roll. GG!', 'Trade DOT to me', 'Mt.Gox', 'Always hit the moon', 'Cash item',
  'I can sell you my last property', 'Send me your offer', 'Join my table @bob 🎲',
]) {
  assert.equal(post(good),missing,good)
}
console.log('Compiled Coinopoly room policy passed for room scope, malformed text, links, unsafe language, advertising and ordinary game messages.')
