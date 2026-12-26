import { test } from 'node:test'
import assert from 'node:assert/strict'
import { legalActions } from '../src/engine.js'
import { validTerms, cfgOf } from '../src/invitations.js'
import {
  initial, advance, signProof, newSeat, orderDigest, orderList, signList,
  signOpening, random, termsId, verifyMarketFault, verifyProof
} from '../src/receipts.js'
import { orderBook, practice, peer, recover, tableOptions, tradeGate } from '../src/protocol.js'

const draft=(seat=0)=>({seat,id:1,quantity:1,limit:20.03})
const simple=state=>['roll','buy','auction','pass','end'].map(type=>
  legalActions(state).find(a=>a.type===type)).find(Boolean)

test('market mode crosses invitation boundaries only on practice tables',async()=>{
  const standard=tableOptions({})
  const market=tableOptions({marketMode:true})
  assert.deepEqual(tableOptions({marketMode:false}),standard)
  assert.deepEqual(cfgOf(market),{...standard,marketMode:true,marketVersion:2})
  assert.equal(validTerms(cfgOf(market)),true)
  assert.equal(validTerms({...standard,marketMode:true}),false)
  for (const denied of [{earn:true},{funded:true},{escrow:{}},{rewards:{}},{marketMode:'true'}])
    assert.throws(()=>peer({marketMode:true,...denied}))
  assert.equal(validTerms({...market,token:'1',funded:true}),false)
  assert.equal(validTerms({...tableOptions({earn:true}),marketMode:true}),false)
  const ranked=cfgOf(tableOptions({earn:true}))
  assert.equal(validTerms(ranked),true)
  assert.equal(validTerms({...ranked,allSeatBits:10}),false)
  delete ranked.allSeatBits
  assert.equal(validTerms(ranked),false)
  const s=await practice({marketMode:true})
  const file=s.export()
  const {marketMode,...oldTerms}=file.meta.terms
  assert.equal(marketMode,true)
  assert.notEqual(await termsId(oldTerms),file.proof.session)
  await assert.rejects(recover(file,{info(){throw Error('ledger called')}}),/Market tables/)
  for (const mutate of [
    f=>delete f.meta.marketVersion,
    f=>f.meta.marketVersion=1,
    f=>delete f.meta.marketMode,
    f=>delete f.meta.terms.marketMode,
    f=>f.meta.terms.network=random(),
    f=>f.meta.terms.accounts[0]='51',
    f=>f.meta.earn=true,
    f=>f.meta.asset={},
    f=>f.completion={}
  ]) {
    const changed=structuredClone(file)
    mutate(changed)
    await assert.rejects(verifyProof(changed))
  }
  s.close()
})

test('a peer waits on its own clock only for seats in the next fill',async t=>{
  let now=100
  t.mock.method(performance,'now',()=>now)
  t.mock.timers.enable({apis:['setTimeout','Date'],now:2000})
  const head={},peer={me:1,connected:true}
  const clock=tradeGate(peer,()=>head)
  clock.commit({traded:[1]})
  const snapshot=clock.save({data:{state:{players:[{},{}]}}})
  assert.deepEqual(snapshot,[2000,7000])
  await clock.beforeSign({traded:[]})
  await clock.beforeSign({traded:[0]})
  let approved=false
  const waiting=clock.beforeSign({traded:[1]}).then(()=>{approved=true})
  // Advancing wall time does not advance the live peer's monotonic clock.
  t.mock.timers.tick(5000)
  await Promise.resolve()
  assert.equal(approved,false)
  assert.equal(peer.tradeRemaining(),5000)
  now+=5000
  t.mock.timers.tick(5000)
  await waiting
  assert.equal(approved,true)
  clock.restore({lastTrades:[0,4]},snapshot)
  assert.equal(peer.tradeRemaining(),0)
  clock.restore({lastTrades:[0,4]})
  assert.equal(peer.tradeRemaining(),5000)
  assert.equal(peer.tradeRemaining(0),0)
})

test('an unfilled order does not block another property or create a repeat witness',async()=>{
  const s=await practice({names:['A','B'],marketMode:true})
  const rejected=await s.submitOrder({...draft(),limit:.01})
  assert.equal(rejected.filled,false)
  assert.equal(s.tradeRemaining(),0)
  assert.equal((await s.submitOrder({...draft(),id:2})).filled,true)
  assert.equal(s.export().history.at(-1).tradeWitness,undefined)
  await s.play({type:'roll'})
  assert.ok(s.tradeRemaining()>0)
  await verifyProof(s.export())
  s.close()
})

test('human trades while a bot rolls and while the bot signs an end-of-turn trade',async t=>{
  let now=0
  t.mock.method(performance,'now',()=>now)
  const s=await practice({marketMode:true,names:['Player','Bot'],maxRounds:8})
  while (s.state.turn===0) await s.play(simple(s.state))
  const rolling=s.play({type:'roll'})
  const buying=s.submitOrder(draft())
  await rolling
  assert.equal((await buying).filled,true)
  assert.deepEqual(s.export().history.slice(-2).map(e=>e.action.type),['roll','market'])
  while (s.state.phase!=='end') await s.play(simple(s.state))
  now+=5000
  const sale={...draft(),quantity:-1,limit:.01}
  const ending=s.play({type:'end'})
  const selling=s.submitOrder(sale)
  await ending
  assert.equal((await selling).filled,true)
  assert.equal(s.orderPending,false)
  const proof=s.export()
  const last=proof.history.slice(-3).map(e=>e.action)
  assert.deepEqual(last.map(a=>a.type),['market','market','end'])
  assert.equal(last[0].orders[0],null)
  assert.equal(last[0].orders[1].seat,1)
  assert.deepEqual(last[1].orders,[sale,null])
  assert.equal(proof.history.filter(e=>e.action?.orders?.[0]).length,2)
  await verifyProof(proof)
  s.close()
})

test('a standard listed whole-title transfer charges both seats but private titles do not',async t=>{
  let now=100
  t.mock.method(performance,'now',()=>now)
  const s=await practice({names:['Owner','Buyer'],preset:'ipo'})
  await s.play({type:'ipo',id:1,shares:1,price:2})
  await s.play({type:'bid',amount:2})
  now+=5000
  await s.play({type:'buyShares',id:1,to:1,shares:1,price:2})
  await s.play({type:'accept'})
  await s.play({type:'offer',id:1,to:1,price:10})
  assert.deepEqual(s.botMove({type:'accept'}),{type:'decline'})
  now+=5000
  await s.play({type:'accept'})
  assert.deepEqual(s.state.tiles[1].shares,[0,100])
  assert.equal(s.tradeRemaining(0),5000)
  assert.equal(s.tradeRemaining(1),5000)
  now+=5000
  await s.play({type:'offer',id:2,to:1,price:10})
  await s.play({type:'accept'})
  assert.equal(s.tradeRemaining(),0)
  const proof=s.export()
  assert.equal(Object.hasOwn(proof.meta,'marketVersion'),false)
  assert.ok(proof.history.every(e=>!Object.hasOwn(e,'tradeWitness')))
  await verifyProof(proof)
  s.close()
})

test('private drafts, signed lists, extra fair market die and independent card replay',async t=>{
  let now=500
  t.mock.method(performance,'now',()=>now)
  const s=await practice({marketMode:true,names:['A','B','C','D'],maxRounds:3})
  const file=s.export()
  await assert.rejects(s.submitOrder(draft(1)),/seat/)
  await assert.rejects(s.submitOrder({...draft(),limit:5.333}))
  await assert.rejects(s.submitOrder(null))
  const order=draft()
  const result=s.submitOrder(order)
  order.id=2
  assert.deepEqual(s.queuedOrder,draft())
  assert.deepEqual(file,s.export(),'Draft leaked into signed evidence')
  await assert.rejects(s.submitOrder(draft()))
  assert.equal((await result).filled,true)
  assert.deepEqual(s.lastAction.orders,[draft(),null,null,null])
  assert.equal(s.state.phase,'roll')
  assert.equal(s.tradeRemaining(),5000)
  assert.equal(s.tradeRemaining(1),0)
  now+=4999.75
  assert.equal(s.tradeRemaining(),1)
  await assert.rejects(s.submitOrder({...draft(),id:3}),/five seconds/)
  now+=.25
  assert.equal(s.tradeRemaining(),0)
  for (let i=1;i<8;i++) {
    await s.submitOrder(draft())
    now+=5000
  }
  await assert.rejects(s.submitOrder(draft()),/limit/)
  await assert.rejects(s.play({type:'market'}))
  await assert.rejects(s.play({type:'roll',marketDie:6}),/roll/)
  await assert.rejects(s.play({type:'end',orders:[null,null,null,null]}))
  while (s.state.phase!=='over') {
    const a=simple(s.state)
    await s.play(a)
    if (a.type==='end') {
      assert.equal(s.queuedOrder,null)
      assert.deepEqual(s.lastAction,{type:'end'})
    }
    if (a.type==='roll') {
      assert.ok(s.lastAction.marketDie>=1 && s.lastAction.marketDie<=6)
      assert.ok(s.lastAction.marketCard>=0 && s.lastAction.marketCard<11)
    }
    assert.equal(s.evidence.balances.reduce((a,b)=>a+b),4000)
  }
  await s.exit()
  const complete=s.export()
  const end=complete.history.findIndex(e=>e.action?.type==='market')
  const roll=complete.history.findIndex(e=>e.action?.type==='roll')
  const batches=complete.history.filter(e=>e.batch)
  assert.ok(batches.length>=8)
  assert.deepEqual(batches[1].tradeWitness,{minimumMs:5000,previous:[{seat:0,sequence:1}]})
  assert.deepEqual(batches[0].action.orders[0],draft())
  assert.equal(new Set(batches.flatMap(e=>e.batch.salts)).size,batches.length*4)
  assert.equal(new Set(batches.flatMap(e=>e.batch.commitments)).size,batches.length*4)
  assert.deepEqual(await verifyProof(complete),complete.proof)
  for (const tamper of [
    h=>delete h[end+1].tradeWitness,
    h=>h[end+1].tradeWitness.previous[0].sequence++,
    h=>h[end+1].tradeWitness.minimumMs=1,
    h=>delete h[end].batch,
    h=>h[end].action.orders[0]=null,
    h=>h[end].batch.signatures.reverse(),
    h=>h[end].batch.commitments.reverse(),
    h=>h[end].batch.salts[1]=random(),
    h=>h[end].batch.openings[0]=h[end].batch.signatures[0],
    h=>h[roll].action.marketDie=1+h[roll].action.marketDie%6,
    h=>h[roll].action.marketCard=(h[roll].action.marketCard+1)%11,
    h=>h[roll].batch=h[end].batch
  ]) {
    const changed=structuredClone(complete)
    tamper(changed.history)
    await assert.rejects(verifyProof(changed))
  }
  s.close()
})

// Real independent WebCrypto seats. This test exercises the same state
// machine used by both transports, with one deliberately withheld opening.
async function fixture() {
  const seats=await Promise.all([newSeat(),newSeat()])
  const names=['Alice','Bob']
  const terms={network:'0'.repeat(64),nonce:random(),accounts:['1','2'],ante:'1000',token:1,
    commitments:seats.map(p=>p.commitment),keys:seats.map(p=>p.key),marketMode:true}
  const meta={terms,names,pieces:[1,2],token:'CREDITS',ante:1000,maxRounds:1,
    publicKeys:seats.map(p=>p.raw),marketMode:true}
  const history=[]
  let head=await initial(meta)
  while (true) {
    const signatures=await Promise.all(seats.map(p=>signProof(p.sign,head.proof)))
    head.proof.signatures=signatures
    history.push({action:head.action,reveals:head.reveals,signatures})
    if(head.data.state.phase==='end') break
    const a=simple(head.data.state)
    head=await advance(head,a,a.type==='roll'?seats.map(p=>p.reveal(0)):[])
  }
  const bundle={format:'cryptopoly/v1',meta,history,proof:head.proof}
  const session={me:0,names,connected:true,ante:1000}
  const events=[],sent=[],x={}
  const book=orderBook(session,()=>head,()=>seats[0].sign,e=>events.push(e),()=>{})
  const progress=()=>book.seal(x,m=>sent.push(m))
  const parent=head.proof.hash
  const secret={salt:random(),order:null}
  const digest=await orderDigest(head,1,secret)
  await progress()
  assert.deepEqual(sent.map(m=>m.type),['orderCommit'])
  assert.equal(Object.hasOwn(sent[0],'salt'),false)
  book.receive(x,1,{type:'orderCommit',parent,digest})
  await progress()
  assert.deepEqual(sent.map(m=>m.type),['orderCommit','orderAgree'])
  const list=await orderList(head,[sent[0].digest,digest])
  book.receive(x,1,{type:'orderAgree',parent,sig:await signList(seats[1].sign,list)})
  await progress()
  assert.deepEqual(sent.map(m=>m.type),['orderCommit','orderAgree','orderOpen'])
  const open=async(order,signedOrder=order)=>{
    const salt=secret.salt
    const hash=await orderDigest(head,1,{salt,order:signedOrder})
    const sig=await signOpening(seats[1].sign,list,1,hash)
    book.receive(x,1,{type:'orderOpen',parent,salt,order,sig})
    return progress()
  }
  return {session,bundle,events,sent,book,open}
}

test('five-minute grace retries, never signs a missing pass or proves absence',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval'],now:4000})
  const {session:s,bundle,sent,book,events}=await fixture()
  try {
    assert.equal(s.marketDeadline,304000)
    assert.deepEqual(s.missingReveals,[1])
    t.mock.timers.tick(5000)
    assert.equal(events[0],'reveal-wait')
    assert.deepEqual(sent[2],sent[3])
    t.mock.timers.tick(294999)
    assert.equal(s.marketForfeit,undefined)
    t.mock.timers.tick(1)
    assert.deepEqual(s.marketForfeit,{missing:[1],localOnly:true,reason:'timeout'})
    assert.equal(events.at(-1),'market-forfeit')
    assert.deepEqual(s.payouts,[2000,0])
    assert.equal((await verifyProof(bundle)).final,false)
  } finally { book.clear() }
})

test('only a signed contradiction is provable and immediate',async()=>{
  const {session:s,bundle,open,book}=await fixture()
  try {
    await open(draft(1),null)
    assert.equal(s.marketForfeit,undefined)
    await open(draft(1))
    assert.equal(s.marketForfeit.reason,'contradiction')
    const fault=s.marketForfeit.evidence
    assert.equal(await verifyMarketFault(bundle,fault),1)
    await assert.rejects(verifyMarketFault(bundle,{...fault,seat:0}))
    await assert.rejects(verifyMarketFault(bundle,{...fault,open:{...fault.open,order:null}}))
  } finally { book.clear() }
})

test('no approved list within 30 seconds stops the exchange without assigning fault',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:4000})
  const practiceTable=await practice({marketMode:true,names:['A','B']})
  const head=await initial(practiceTable.export().meta)
  const s={names:['A','B'],me:1,connected:true}
  let interruption,requests=0
  const book=orderBook(s,()=>head,()=>{},()=>{},()=>{},()=>{},()=>{requests++},msg=>{interruption=msg})
  const result=s.submitOrder(draft(1))
  t.mock.timers.tick(29999)
  assert.equal(interruption,undefined)
  assert.ok(requests>1)
  t.mock.timers.tick(1)
  await assert.rejects(result,/timed out/)
  assert.match(interruption,/No seat forfeits/)
  assert.equal(s.orderPending,false)
  assert.equal(s.marketForfeit,undefined)
  assert.equal(s.revealDeadline,undefined)
  book.clear()
  practiceTable.close()
})
