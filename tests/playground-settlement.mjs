// Disposable auth-any chain only. Creates two new test accounts and a new
// token. Uses the installed services over the local node's Unix socket.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { request } from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { newSeat, termsId, random, signProof } from '../src/receipts.js'

const [sdk, tool, socketPath, expected, consent] = process.argv.slice(2)
assert(consent === '--disposable' && /^[a-f0-9]{64}$/.test(expected) && statSync(socketPath).isSocket(),
  'Usage: node tests/playground-settlement.mjs SDK_IDE PSIBASE SOCKET EXPECTED_CHAIN_ID --disposable')
const {accountNumberFromString} = await import(pathToFileURL(resolve(sdk,'sdk/account-codec.mjs')))
const host = process.env.PSINET_HOST ?? 'playtest.localhost'
assert(host.length<=253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+localhost$/.test(host),
  'PSINET_HOST must be a local *.localhost hostname')
async function read(path, body) {
  return new Promise((ok,fail)=>{
    const req=request({socketPath,path,method:body?'POST':'GET',
      headers:{Host:'oply.'+host,'Content-Type':'application/graphql'}},res=>{
      const chunks=[]
      res.on('data',part=>chunks.push(part))
      res.on('end',()=>{try {assert.equal(res.statusCode,200);ok(JSON.parse(Buffer.concat(chunks)))}catch(e){fail(e)}})
    })
    req.on('error',fail)
    req.end(body)
  })
}
async function inspect(session='') {
  const fields=session ? 'room { status }' : 'network sandbox'
  const response=await read('/graphql','{ inspect(session:"'+session+'") { '+fields+' } }')
  assert(!response.errors,JSON.stringify(response.errors))
  return response.data.inspect
}
const network=(await read('/common/chainid')).toLowerCase()
assert.equal(network,expected)
const state=await inspect()
assert.equal(state.network,network)
assert.equal(state.sandbox,false)
// newAccount accepts an AccountNumber. Keep the generated spelling short
// enough to round-trip without a separate full-name registration.
const suffix=Array.from(randomBytes(4),n=>String.fromCharCode(97+n%26)).join('')
const users=['aa','bb'].map(p=>p+suffix)
const [alice,bob]=users
const trace = doc=>{
  const calls=[]
  function visit(obj) {
    if (typeof obj!=='object'||!obj) return
    if (obj.action?.method) calls.push(obj)
    for(const value of Object.values(obj)) visit(value)
  }
  visit(doc)
  return calls
}
const action=(sender,service,method,data)=>({sender,service,method,data})
function push(actions, rejection) {
  const r=spawnSync(resolve(tool),['push','-','--api','http://'+host+'/', '--proxy','unix:'+socketPath,'--trace','json'],
    {input:JSON.stringify(actions),encoding:'utf8',maxBuffer:32*1024*1024,
     env:{PATH:process.env.PATH,HOME:process.env.HOME}})
  if(r.error) throw r.error
  let doc
  try {doc=JSON.parse(r.stdout)}catch{throw Error((r.stderr+r.stdout).slice(0,640))}
  if(rejection){
    assert(doc.error, 'Expected transaction rejection')
    assert.match(String(doc.error),rejection)
    return
  }
  if(r.status!==0 || doc.error) throw Error(String(doc.error||r.stderr))
  return trace(doc)
}
function value(actions,method){
  const row=push(actions).find(t=>t.action.method===method&&t.retval!==undefined)
  assert(row,'Missing '+method+' result')
  return row.retval
}
console.log({network,users})
push(users.map(name=>action('accounts','accounts','newAccount',{name,authService:'auth-any',mode:'requireNew'})))
const issue=()=>Number(value([action(alice,'tokens','createWith',
  {precision:2,max_issued:{value:2000},settings:7,may_proxy:0})],'createWith'))
let token=issue()
// On a minimal boot with no Genesis token, 1 is still reserved by the game.
if(token===1)token=issue()
assert(Number.isInteger(token)&&token>1)
console.log({token})
const tok=(who,method,data={})=>action(who,'tokens',method,{token_id:token,...data})
const own=name=>({trustee:name,beneficiary:name,kind:0,tag:'0'})
const transfer=(sender,to,units,memo='')=>tok(sender,'transfer',
  {from:own(sender),to:own(to),amount:{value:units},memo,data:'',flags:0,terms:0})
const balance=who=>{
  const result=value([tok(who,'getBalance',{account:who})],'getBalance')
  return Number(result?.value??result)
}
const balances=()=>users.map(balance)
push([tok(alice,'mint',{amount:{value:2000},memo:'Disposable settlement test'}),
  ...users.flatMap(who=>[tok(who,'accept'),tok(who,'setState',{state:1})]), transfer(alice,bob,1000)])
assert.deepEqual(balances(),[1000,1000])
const seats=await Promise.all(users.map(()=>newSeat()))
const terms={network,accounts:users.map(u=>String(accountNumberFromString(u))),token,ante:'100',
  keys:seats.map(s=>s.key),commitments:seats.map(s=>s.commitment),nonce:random()}
const session=await termsId(terms)
const game=(who,method,data)=>action(who,'oply',method,data)
const deposit=(who,units=100,settings=terms)=>[game(who,'prepare',{token}),
  transfer(who,'oply',units,'Coinopoly '+session),game(who,'join',settings)]
push(deposit(alice,99),/exact ante/i)
push(deposit(alice,100,{...terms,network:'0'.repeat(64)}),/network/i)
assert.deepEqual(balances(),[1000,1000])
for(const who of users) push(deposit(who))
assert.deepEqual(balances(),[900,900])
assert.equal((await inspect(session)).room.status,'active')
console.log('Passed wrong amount, wrong chain, atomic rollback and both deposits')
const proof={session,sequence:3,hash:random(),balances:[1200,400],final:true}
const signatures=await Promise.all(seats.map(s=>signProof(s.sign,proof)))
const close=sigs=>[game(bob,'submit',{session,sequence:proof.sequence,hash:proof.hash,
  balances:proof.balances,closing:true,signatures:sigs})]
push(close([...signatures].reverse()),/signature/i)
assert.equal((await inspect(session)).room.status,'active')
const accepted=push(close(signatures))
assert.equal(accepted.filter(t=>t.action.service==='verify-r1'&&t.action.method==='verifySys'&&t.retval===true).length,2)
assert.equal((await inspect(session)).room.status,'settled')
for (const who of users) push([game(who,'claim',{session})])
push([game(alice,'claim',{session})],/nothing to claim/i)
assert.deepEqual(balances(),[1050,950])
console.log({session,balances:[1050,950]})
console.log('Passed wrong signer, two R1 verifications, proportional claims and duplicate claim rejection')
