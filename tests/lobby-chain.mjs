// Run against PsiDE's disposable ledger, never a wallet or a network endpoint.
// node tests/lobby-chain.mjs PSIDE_SDK_PATH BUILT_RELEASE_PATH
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { sdkImport, fixture } from '../tools/lab.mjs'

const [sdk, release] = process.argv.slice(2)
assert(sdk && release, 'Pass a local PsiDE SDK and a Cryptopoly test build')
const { createLab } = await sdkImport(sdk, 'live.mjs')
const { loadSchema, compileQuery, readAnswer } = await sdkImport(sdk, 'sdk/pql/pql.js')
const read = path => readFile(join(release, path))
const schema = loadSchema(await read('client-plugin/api/schema.bin'))
const query = compileQuery(schema, await read('source/ui/queries/lobby.graphql').then(b => b.toString()))
const services = {
  cryptopoly: await read('server/cryptopoly.wasm'),
  'cryptopoly+1': await read('server/cryptopoly+1.wasm'),
}
const messages = []
const clock = Date.now
let now = Math.floor(clock()/1000)
Date.now = () => now*1000
const lab = await createLab(m => messages.push(m), await read('client/client-plugin.wasm'), false, services, 'cryptopoly')
const initial = lab.snapshot()
let session = 0, id = 0
const enter = who => lab.start(who, ++session)
const send = item => lab.handle({session, ...item})
async function take(type, match) {
  const limit = performance.now()+15000
  while (performance.now()<limit) {
    const fault = messages.find(m => m.session===session && ['live-end','fault','approval'].includes(m.type))
    if (fault) throw Error(JSON.stringify(fault))
    const index = messages.findIndex(m=>m.session===session && m.type===type && match(m))
    if (index>=0) return messages.splice(index,1)[0]
    await wait(5)
  }
  assert.fail('Timed out waiting for '+type+' '+JSON.stringify(messages.slice(-5)).slice(0,500))
}
async function call(method,args={}) {
  const key = ++id
  await send({type:'call',id:key,method,args})
  const reply = await take('reply',m=>m.id===key)
  if (reply.error) throw Error(reply.error)
  return reply.value
}
const lobby = async () => JSON.parse(await call('lobby'))
const post = text => call('post_lobby',{text})
const list = (code,seats) => call('list_game',{code,seats})
const live = async block => {
  const frame = await take('live', m=>!block || m.block>=block)
  const response = JSON.parse(readAnswer(schema, query, frame.answer))
  assert(!response.errors?.length,JSON.stringify(response.errors))
  return response.data.lobby
}
try {
  assert.equal(initial.chain,fixture)
  enter('')
  assert.deepEqual(await lobby(), {games:[],messages:[],stakes:[],myStakes:[]})
  await assert.rejects(post('Anonymous'), /sign|Home account/i)
  await assert.rejects(list('012345abcdef',2), /sign|Home account/i)
  enter('alice')
  const requestId = ++id
  await send({type:'live',id:requestId,query:query.request})
  assert.deepEqual(await live(),{games:[],messages:[],stakes:[],myStakes:[]})
  assert.equal(messages.filter(m=>m.type==='receipt').length,0)
  for (const bad of ['', ' ', 'two\nlines', 'hidden\u202e', '🪙'.repeat(61)]) {
    await assert.rejects(post(bad),/one line/)
  }
  for (const bad of [['',2],['012345abcdef',5],['012345ABCDEf',2],['host:alice',4]]) {
    await assert.rejects(list(...bad),/Invalid practice table/)
  }
  await post('  Ready for a practice game?  ')
  const text = [{from:'alice',text:'Ready for a practice game?',id:'1'}]
  assert.deepEqual((await live(lab.snapshot().block)).messages,text)
  await assert.rejects(post('Spam'),/3 seconds/)
  await list('012345abcdef',3)
  const listing = {host:'alice',code:'012345abcdef',seats:3,expiresIn:3600}
  assert.deepEqual((await live(lab.snapshot().block)).games,[listing])
  await assert.rejects(list('001122334455',4),/10 seconds/)
  await send({type:'stop',id:requestId})
  enter('bob')
  assert.deepEqual(await lobby(),{messages:text,games:[listing],stakes:[],myStakes:[]})
  await assert.rejects(list('',0),/No listed game/)
  await post('Count me in')
  await list('001122334455',4)
  assert.equal((await lobby()).games.length,2)
  await list('',0)
  await assert.rejects(list('001122334455',2),/10 seconds/)
  assert.deepEqual((await lobby()).games,[listing])
  now+=300
  await post('Still open after five minutes')
  assert.deepEqual((await lobby()).games,[{...listing,expiresIn:3300}])
  now+=3299
  await post('One second left')
  assert.equal((await lobby()).games[0].expiresIn,1)
  now++
  await list('aabbccddeeff',2)
  assert.deepEqual((await lobby()).games.map(g=>g.host),['bob'])
  for (let i=0;i<65;i++) {
    now+=3
    await post('Line '+i)
  }
  enter('alice')
  const recent=(await lobby()).messages
  assert.equal(recent.length,64)
  assert.equal(recent[0].text,'Line 1')
  assert.equal(recent.at(-1).text,'Line 64')
  assert.ok(recent.every((m,i) => m.from==='bob' && m.id===String(i+6)))
  assert.deepEqual(lab.snapshot().balances,initial.balances)
  console.log('Lobby: signed senders, live PQL, cooldowns, listing withdrawal, exact one-hour expiry, 64-message retention and unchanged wallet balances passed.')
} finally {
  lab.close()
  Date.now = clock
}
