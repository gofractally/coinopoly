import test from 'node:test'
import assert from 'node:assert/strict'
import { tableOptions, rankedPayouts, calculatePayouts } from '../src/protocol.js'
import { validTerms, cfgOf } from '../src/invitations.js'
import { checkRankedDelivery, RANKED_BITS, initial, advance, signProof, signCompletion, newSeat, replay } from '../src/receipts.js'
import { applyAction, legalActions, boardFor, CIRCUIT, createGame } from '../src/engine.js'
import { officialOply, isOply, anteText } from '../src/rooms.js'

// Test only. No worker, external signer, wallet or chain calls.
test('positive balances divide the sponsored pot by largest remainders, including ties',()=>{
  assert.deepEqual(rankedPayouts([1001,999]),['100100','99900'])
  assert.deepEqual(rankedPayouts([10,30,30]),['42857','128572','128571'])
  assert.deepEqual(rankedPayouts([0,9,9,9]),['0','133334','133333','133333'])
  assert.deepEqual(rankedPayouts([0,0]),['0','0'])
  assert.deepEqual(calculatePayouts('100000',[1500,500]),['150000','50000'])
  for (const bad of [[1],[1,2,3,4,5],[0,-1],[1,0.01],[1,'1'],[1,,2]]) assert.throws(()=>rankedPayouts(bad))
})

test('ranked invites require the complete OPLY proof schedule', () => {
  const config=cfgOf(tableOptions({earn:true,maxRounds:1}))
  assert.equal(RANKED_BITS,13)
  assert.equal(config.allSeatBits,13)
  assert.equal(config.token,'OPLY')
  assert.equal(anteText(config,3),'3,000 OPLY')
  assert.equal(validTerms(config),true)
  for (const patch of [{allSeatBits:10},{token:'CPL'},{openingRoll:true},{maxRounds:0},
    {tokenId:1},{ante:500},{funded:true},{earn:false}])
    assert.equal(validTerms({...config,...patch}),false)
  delete config.allSeatBits
  assert.equal(validTerms(config),false)
  assert.throws(()=>tableOptions({earn:true,allSeatBits:10}))
  assert.throws(()=>tableOptions({earn:true,token:'CPL'}))
  const sponsored=cfgOf(tableOptions({earn:true,power:false,maxRounds:10}))
  assert.equal(sponsored.power,false)
  assert.equal(sponsored.allSeatBits,0)
  assert.equal(validTerms(sponsored),true)
  assert.equal(validTerms({...sponsored,power:true}),false)
  assert.equal(validTerms({...sponsored,allSeatBits:13}),false)
  assert.throws(()=>tableOptions({...sponsored,power:undefined}))
  assert.throws(()=>tableOptions({...sponsored,allSeatBits:13}))
})

test('the official token requires issuer, precision and canonical label', async () => {
  const token={symbol:'OPLY',label:'oply',issuer:'oply',id:456,precision:2,eligible:true}
  assert.equal(await officialOply({oply:async()=>token}),token)
  assert.equal(isOply({...token,issuer:'lookalike'}),false)
  for (const patch of [{symbol:'CPL'},{label:'other.oply'},{label:'oply.oply'},{precision:4},{id:0},{eligible:false}])
    await assert.rejects(officialOply({oply:async()=>({...token,...patch})}))
})

test('ranked roster order uses the current circuit, even when every roll is doubles', () => {
  for (let n=2;n<=4;n++) {
    const names=['A','B','C','D'].slice(0,n)
    let state=createGame(names,2,{ranked:true})
    assert.deepEqual(state.route,CIRCUIT)
    assert.equal(boardFor(state).filter(t=>t.kind==='property').length,22)
    assert.equal(state.route.length,40)
    assert.deepEqual(state.order,names.map((_,i)=>i))
    for (let roll=0;roll<2*n;roll++) {
      assert.equal(state.phase,'roll')
      assert.equal(state.actor,roll%n)
      state=applyAction(state,{type:'roll',dice:[1,1]})
      assert.equal(state.doubles,0)
      if (state.phase==='buy') state=applyAction(state,{type:'buy'})
      state=applyAction(state,{type:'end'})
    }
    assert.equal(state.phase,'over')
  }
})

test('a complete ranked receipt must cover all seats on every roll and cannot be downgraded', async () => {
  const seats=await Promise.all([newSeat(),newSeat(),newSeat()])
  const meta={earn:true,allSeatBits:13,maxRounds:1,token:'OPLY',ante:100000,
    names:['@alice','@bob','@carol'],pieces:[0,1,2],publicKeys:seats.map(s=>s.raw),
    terms:{network:'ef'.repeat(32),nonce:'12'.repeat(32),token:0,ante:'100000',
      accounts:['12','13','14'],keys:seats.map(s=>s.key),commitments:seats.map(s=>s.commitment)},
    introduction:{accounts:['alice','bob','carol'],instances:['a','b','c'].map(x=>x.repeat(16)),id:'26'.repeat(32)}}
  let head=await initial(meta)
  const rolls=[],history=[]
  for (;;) {
    const {proof,action,data}=head
    const signatures=await Promise.all(seats.map(s=>signProof(s.sign,proof)))
    history.push({action,reveals:head.reveals,signatures})
    if (proof.final) {
      proof.signatures=signatures
      break
    }
    assert(history.length<30)
    if (data.state.phase==='over') {
      head=await advance(head,{type:'exit'})
      continue
    }
    const choices=legalActions(data.state)
    const next=['roll','buy','end'].map(type=>choices.find(a=>a.type===type)).find(Boolean)
    const roll=next.type==='roll'
    head=await advance(head,next,roll?await Promise.all(seats.map(s=>s.reveal(data.rolls))):[])
    if (roll) rolls.push(head.proof.hash)
  }
  assert.equal(rolls.length,3)
  const {session,hash,balances}=head.proof
  const completion={session,hash,balances,rolls,windows:Array(9).fill(1),
    nonces:Array.from({length:9},(_,k)=>String((BigInt(Math.floor(k/3))<<56n)+BigInt(k+1)))}
  completion.signatures=await Promise.all(seats.map(s=>signCompletion(s.sign,completion,1)))
  const bundle={format:'cryptopoly/v1',meta,proof:head.proof,history,completion}
  const current=await replay(bundle)
  assert.deepEqual(current.proof,head.proof)
  // The v2 transcript verifies outcomes. Only a matching settled ledger
  // record with the expected delivery mask confirms actual inbox payment.
  const payouts=rankedPayouts(balances)
  const claimed=payouts.reduce((m,p,i)=>p==='0'?m:m|1<<i,0)
  // The old one-round v2 receipt stays readable, but new credits require ten rounds.
  const room={session,hash,balances,payouts,claimed,power:true,eligible:true,rounds:10,token:0,ante:'100000',status:'settled'}
  assert.throws(()=>checkRankedDelivery(current,{...room,rounds:1}))
  const scheduled={...current,data:{...current.data,rolls:30}}
  checkRankedDelivery(scheduled,room)
  const short={...room,eligible:false,balances:[0,0,0],payouts:['0','0','0'],claimed:0}
  checkRankedDelivery(scheduled,short,true)
  assert.throws(()=>checkRankedDelivery(scheduled,short,false))
  assert.throws(()=>checkRankedDelivery(scheduled,{...short,claimed:1},true))
  for(const change of [
    {claimed:0},{claimed:claimed^1},{status:'active'},{session:'00'.repeat(32)},
    {token:1},{ante:'0'},{payouts:['0','0','0']},{payouts:payouts.map(Number)},
    {balances:[-1,0,0]},{rounds:2},{hash:'00'.repeat(32)}
  ]) assert.throws(()=>checkRankedDelivery(scheduled,{...room,...change}))
  assert.throws(()=>checkRankedDelivery({...current,proof:{...current.proof,final:false}},room))
  assert.throws(()=>checkRankedDelivery({...current,data:{...current.data,rolls:2}},room))
  for (const tamper of [
    b=>{delete b.meta.allSeatBits},
    b=>{b.meta.token='CPL';delete b.meta.allSeatBits},
    b=>{b.meta.allSeatBits=10},
    b=>{b.completion.windows.length=b.completion.nonces.length=3},
    b=>{b.completion.nonces.reverse()},
    b=>{b.completion.rolls.reverse()}
  ]) {
    const bad=structuredClone(bundle)
    tamper(bad)
    await assert.rejects(replay(bad))
  }
})
