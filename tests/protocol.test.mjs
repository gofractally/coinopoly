import test from 'node:test'
import assert from 'node:assert/strict'
import { practice, peer, verifyProof, calculatePayouts, termsId } from '../src/protocol.js'
import { BOARD, GROUPS, applyAction, botAction, createGame } from '../src/engine.js'
import { BOARD_VERSION } from '../src/market.js'
import { sha, canonical, initial } from '../src/receipts.js'

test('signed genesis binds the market snapshot, all spaces and color groups', async () => {
  const match = await practice({names:['One','Two']})
  const {meta} = match.export()
  const {data,proof} = await initial(meta)
  assert.equal(BOARD.length,40)
  assert.equal(BOARD.filter(t=>t.kind==='property').length,27)
  assert.equal(BOARD.filter(t=>t.price).length,33)
  assert.equal(GROUPS.length,9)
  assert.deepEqual(BOARD.slice(1,4).map(t=>t.name),['BitShares','Hive','EOS'])
  assert.equal(data.state.tiles.length,BOARD.length)
  const digest = (version,board,groups) =>
    sha('cryptopoly/board/v1|'+canonical({version,board,groups}))
  assert.equal(data.boardHash,await digest(BOARD_VERSION,BOARD,GROUPS))
  assert.notEqual(data.boardHash,await digest('next-'+BOARD_VERSION,BOARD,GROUPS))
  assert.notEqual(data.boardHash,await digest(BOARD_VERSION,BOARD,GROUPS.slice().reverse()))
  const repriced=BOARD.map(t=>t.id===1 ? {...t,price:t.price+20} : t)
  assert.notEqual(data.boardHash,await digest(BOARD_VERSION,repriced,GROUPS))
  assert.equal(proof.hash,match.evidence.hash)
  const header={session:proof.session,sequence:0,previous:null,action:null,data}
  assert.equal(proof.hash,await sha('cryptopoly/state/v1|'+canonical(header)))
  delete data.boardHash
  assert.notEqual(proof.hash,await sha('cryptopoly/state/v1|'+canonical(header)))
})

test('piece preferences are unique and covered by every signature',async()=>{
  const names=['Owner','One','Two','Three']
  for (const piece of [0,1,2,3]) {
    const s=await practice({names,piece})
    const expected=[piece,...[0,1,2,3].filter(id=>id!==piece)]
    assert.deepEqual(s.pieces,expected)
    const genesis=s.export()
    assert.deepEqual(genesis.meta.pieces,expected)
    assert.deepEqual((await initial(genesis.meta)).data.pieces,expected)
    await s.play({type:'roll'})
    await s.exit()
    const final=s.export()
    assert.deepEqual(final.meta.pieces,expected)
    assert.deepEqual(await verifyProof(final,s.sessionId),s.evidence)
    for (const file of [genesis,final]) {
      file.meta.pieces.reverse()
      await assert.rejects(verifyProof(file,s.sessionId),/signature/)
    }
    assert.deepEqual(s.export().meta.pieces,expected)
  }
  for (const piece of [-1,4,'1',null,1.5,NaN]) {
    assert.throws(()=>peer({piece}),/piece/)
    await assert.rejects(practice({piece}),/piece/)
  }
  const ordinary=await practice({names:names.slice(0,2)})
  assert.deepEqual(ordinary.pieces,[0,1])
  for (const ids of [null,[],[0],[0,0],[1,4],[1,-1],[0,1,2],['0',1],[null,1]]) {
    const file=ordinary.export()
    file.meta.pieces=ids
    await assert.rejects(verifyProof(file),/piece/)
  }
  const missing=ordinary.export()
  delete missing.meta.pieces
  await assert.rejects(verifyProof(missing),/piece/)
  const samePiecesDifferentKeys=await practice({names:names.slice(0,2)})
  const swapped=ordinary.export()
  swapped.history[0].signatures[0]=samePiecesDifferentKeys.evidence.signatures[0]
  await assert.rejects(verifyProof(swapped),/signature/)
})

test('the actor cannot substitute a fee on any exchange or mining pool', async () => {
  const match=await practice({names:['Guest','Owner']})
  const genesis=match.export()
  const services=BOARD.filter(t=>['exchange','pool'].includes(t.kind))
  assert.equal(services.filter(t=>t.kind==='exchange').length,4)
  assert.equal(services.filter(t=>t.kind==='pool').length,2)
  for (const t of services) {
    const state=createGame(match.names)
    state.players[0].position=t.id-2
    state.tiles[t.id].owner=1
    state.tiles[t.id].basis=t.price
    state.players[1].balance-=t.price
    state.bank=t.price
    const move={type:'roll',dice:[1,1]}
    const next=applyAction(state,move)
    const fee=t.fees[0]*(t.kind==='pool'?2:1)
    assert.equal(next.players[0].balance,1000-fee)
    assert.equal(next.players[1].balance,1000-t.price+fee)
    for (const override of [{fee:fee+1},{fees:[1,1]},{[t.kind+'Fee']:0}]) {
      assert.throws(()=>applyAction(state,{...move,...override}),/fields/)
      await assert.rejects(match.play({type:'roll',...override}))
    }
  }
  assert.deepEqual(match.export(),genesis)
  await match.play({type:'roll'})
  for (const field of ['poolFee','exchangeFee']) {
    const forged=match.export()
    forged.history[1].action[field]=0
    await assert.rejects(verifyProof(forged),/fields/)
  }
})

test('both transport and consent are required before an ante', async () => {
  let funded=false
  const sandbox = peer({escrow:{join:async()=>{funded=true}}})
  await assert.rejects(sandbox.fund(), /Connect/)
  await assert.rejects(sandbox.accept(), /funding/)
  assert.equal(funded,false)
  const s=peer({name:'One'})
  await assert.rejects(s.accept(), /Connect/)
  await assert.rejects(s.join('invalid invite'), /Paste/)
  await assert.rejects(s.fund(), /wallet/)
  await assert.rejects(s.play({type:'roll'}))
  await assert.rejects(s.dispute())
  assert.throws(()=>s.export())
})

test('fresh salted chains, full game replay and cooperative exit', async () => {
  const config = {names:['North','West','East','South'],maxRounds:3,ante:13,token:'42'}
  const s = await practice(config)
  const other = await practice(config)
  assert.notEqual(s.sessionId,other.sessionId)
  assert.notDeepEqual(s.terms.commitments,other.terms.commitments)
  assert.equal(s.terms.token,42)
  assert.equal(s.terms.ante,'13')
  assert.equal(await termsId(s.terms),s.sessionId)
  const genesis=structuredClone(s.evidence)
  await assert.rejects(s.play({type:'roll',dice:[1,2]}),/generates/)
  await assert.rejects(s.play({type:'exit'}))
  await assert.rejects(s.play({type:'buy'}))
  assert.deepEqual(s.evidence,genesis)
  for (let n=0; n<300 && s.state.phase!=='over'; n++) {
    await s.play(botAction(s.state))
    assert.equal(s.evidence.sequence,n+1)
    assert.equal(s.evidence.signatures.length,4)
    if (s.lastAction.type==='roll') {
      assert.ok(s.lastAction.dice.every(x=>x>=1 && x<=6 && Number.isInteger(x)))
      assert.deepEqual(s.lastAction.dice,s.state.dice)
    }
  }
  assert.equal(s.state.phase,'over')
  await s.exit()
  const bundle=JSON.parse(JSON.stringify(s.export()))
  assert.deepEqual(await verifyProof(bundle,s.sessionId),s.evidence)
  assert.equal(s.evidence.final,true)
  assert.equal(s.finished,true)
  assert.equal(s.payouts.reduce((a,b)=>a+b),52)
  await assert.rejects(s.play({type:'roll'}))
  await assert.rejects(verifyProof(bundle,other.sessionId))
  let previous=bundle.meta.terms.commitments
  for (const move of bundle.history) {
    if (move.action?.type!=='roll') continue
    const hashes=await Promise.all(move.reveals.map(v=>sha('cryptopoly/link/v1|'+v)))
    assert.deepEqual(previous,hashes)
    previous=move.reveals
  }
  assert.equal(canonical({b:1,a:2}),canonical({a:2,b:1}))
})

test('evidence cannot be modified without invalidating verification', async () => {
  const s=await practice({names:['One','Two']})
  await s.play({type:'roll'})
  await s.exit()
  const altered = [
    b=>{ b.meta.names[1]='Someone else' },
    b=>{ b.meta.maxRounds=1 },
    b=>{ b.meta.terms.token=3 },
    b=>{ b.meta.terms.keys.reverse() },
    b=>{ b.meta.terms.commitments.reverse() },
    b=>{ b.meta.publicKeys.reverse() },
    b=>{ b.proof.final=false },
    b=>{ b.proof.sequence++ },
    b=>{ b.proof.balances[0]++ },
    b=>{ b.proof.signatures.reverse() },
    b=>{ b.history.pop() },
    b=>{ b.history[1].reveals.reverse() },
    b=>{ b.history[1].action.dice[0]=b.history[1].action.dice[0]%6+1 },
    b=>{ b.history[1].signatures[0]='0'.repeat(128) },
    b=>{ b.history[0].signatures.pop() },
  ]
  for (const f of altered) {
    const b=s.export()
    f(b)
    await assert.rejects(verifyProof(b),String(f))
  }
  assert.deepEqual(await verifyProof(s.export()),s.evidence)
})

test('pro-rata settlement conserves even the smallest indivisible units', () => {
  assert.deepEqual(calculatePayouts(7,[50,100,150]),[4,7,10])
  assert.deepEqual(calculatePayouts(5,[900,600]),[6,4])
  assert.deepEqual(calculatePayouts(5,[0,50,100],[true,false,true]),[0,0,15])
  assert.deepEqual(calculatePayouts(5,[0,0,1],[true,true,false]),[8,7,0])
  assert.deepEqual(calculatePayouts('9000000000000000000',[1,2]),['6000000000000000000','12000000000000000000'])
  assert.throws(()=>calculatePayouts(1,[1,2],[false,false]))
})

test('disputes take 300 seconds, repeated responses cannot extend, nonresponders forfeit', async t => {
  const s=await practice({names:['One','Two','Three'],ante:8})
  const older=s.export()
  await s.play({type:'roll'})
  t.mock.timers.enable({apis:['Date'],now:10000})
  await s.dispute()
  const deadline=s.deadline
  assert.equal(deadline,310000)
  await assert.rejects(s.submit(older),/Stale/)
  await assert.rejects(s.submit(s.export()),/newer/)
  await assert.rejects(s.play({type:'end'}))
  t.mock.timers.tick(299999)
  await s.dispute()
  assert.equal(s.deadline,deadline)
  await assert.rejects(s.finalize())
  t.mock.timers.tick(1)
  await assert.rejects(s.dispute(),/ended/)
  await s.finalize()
  assert.deepEqual(s.payouts,[24,0,0])
  assert.equal(s.finished,true)
})
