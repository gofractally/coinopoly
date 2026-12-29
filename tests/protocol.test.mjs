import test from 'node:test'
import assert from 'node:assert/strict'
import { practice, peer, recover, verifyProof, calculatePayouts, termsId } from '../src/protocol.js'
import { BOARD, HISTORICAL_BOARD, GROUPS, CIRCUIT, boardFor, setsFor, applyAction, botAction, createGame, legalActions } from '../src/engine.js'
import { BOARD_VERSION } from '../src/market.js'
import { sha, canonical, initial, replay, newSeat, importKeys, signCompletion, checkCompletion } from '../src/receipts.js'
import { bindNetwork, CHAIN_ID, TEST_NETWORK } from '../src/network.js'
bindNetwork('ab'.repeat(32))

test('signed genesis binds the market snapshot, all spaces and color groups', async () => {
  const match = await practice({names:['One','Two']})
  const {meta} = match.export()
  const {data,proof} = await initial(meta)
  assert.equal(BOARD.length,40)
  assert.equal(BOARD.filter(t=>t.kind==='property').length,27)
  assert.equal(BOARD.filter(t=>t.price).length,33)
  assert.equal(GROUPS.length,9)
  assert.deepEqual(BOARD.slice(1,4).map(t=>t.name),['BitShares','Hive','EOS'])
  assert.deepEqual([0,19,20,30].map(i=>BOARD[i].name),['Block Reward','Bullish','The Moon','SEC'])
  assert.equal(data.state.tiles.length,BOARD.length)
  const digest = (version,board,groups) =>
    sha('cryptopoly/board/v1|'+canonical({version,board,groups}))
  assert.equal(data.boardHash,await digest('history-v2-2026-12-25',HISTORICAL_BOARD,GROUPS))
  assert.equal(data.boardHash,'c90cedec54b132bccb95e12c941e13e1d9ea7192a691011aa13b704f1b7646a5')
  assert.equal(Object.hasOwn(data.state,'route'),false)
  const modern=await initial({...meta,openingRoll:true})
  const board=boardFor(modern.data.state), groups=setsFor(modern.data.state)
  assert.deepEqual(modern.data.state.route,CIRCUIT)
  assert.deepEqual([...CIRCUIT].sort((a,b)=>a-b),BOARD.map(t=>t.id))
  assert.equal(modern.data.boardHash,await digest(BOARD_VERSION,board,groups))
  assert.notEqual(modern.data.boardHash,await digest('history-v2-2026-12-25',BOARD,GROUPS))
  assert.notEqual(modern.data.boardHash,data.boardHash)
  assert.notEqual(modern.data.boardHash,await digest('next-'+BOARD_VERSION,board,groups))
  assert.notEqual(modern.data.boardHash,await digest(BOARD_VERSION,board,groups.slice().reverse()))
  const repriced=board.map(t=>t.id===1 ? {...t,price:t.price+20} : t)
  assert.notEqual(modern.data.boardHash,await digest(BOARD_VERSION,repriced,groups))
  const changedDeck=structuredClone(board)
  const event=changedDeck.find(t=>t.cards?.some(card=>Number.isInteger(card.amount)))
  event.cards.find(card=>Number.isInteger(card.amount)).amount++
  assert.notEqual(modern.data.boardHash,await digest(BOARD_VERSION,changedDeck,groups))
  assert.equal(proof.hash,match.evidence.hash)
  const header={session:proof.session,sequence:0,previous:null,action:null,data}
  assert.equal(proof.hash,await sha('cryptopoly/state/v1|'+canonical(header)))
  delete data.boardHash
  assert.notEqual(proof.hash,await sha('cryptopoly/state/v1|'+canonical(header)))
})

test('piece preferences are unique and covered by every signature',async()=>{
  const names=['Owner','One','Two','Three']
  for (const piece of [0,1,2,3,4,5,6]) {
    const s=await practice({names,piece})
    const expected=[piece,...[0,1,2,3,4,5,6].filter(id=>id!==piece)].slice(0,names.length)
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
  await assert.rejects(practice({names:[...names,'Fifth seat'],piece:4}),/four/)
  for (const piece of [-1,7,8,'1',null,1.5,NaN]) {
    assert.throws(()=>peer({piece}),/piece/)
    await assert.rejects(practice({piece}),/piece/)
  }
  const ordinary=await practice({names:names.slice(0,2)})
  assert.deepEqual(ordinary.pieces,[0,1])
  for (const ids of [null,[],[0],[0,0],[1,8],[1,-1],[0,1,2],['0',1],[null,1]]) {
    const file=ordinary.export()
    file.meta.pieces=ids
    await assert.rejects(verifyProof(file),/piece/)
  }
  const forgedLegacy=ordinary.export()
  forgedLegacy.meta.pieces[0]=7
  await assert.rejects(verifyProof(forgedLegacy),/signature/)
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

test('IPO practice cannot change a peer game, a wallet match or a normal starting state',async()=>{
  assert.throws(()=>peer({preset:'ipo'}),/local practice/)
  assert.throws(()=>peer({preset:'ipo',escrow:{}}),/local practice/)
  await assert.rejects(practice({preset:'ipo',escrow:{}}),/wallet/)
  await assert.rejects(practice({preset:'custom'}),/practice/)
  const s=await practice({preset:'ipo',piece:4})
  const file=s.export()
  assert.equal(s.preset,'ipo')
  assert.equal(file.meta.preset,'ipo')
  assert.equal(file.meta.mode,'practice')
  assert.equal(file.meta.terms.network,'0'.repeat(64))
  assert.equal((await initial(file.meta)).data.preset,'ipo')
  assert.deepEqual(await verifyProof(file),s.evidence)
  await assert.rejects(recover(file,{}),/wallet/)
  const changed=structuredClone(file.meta)
  changed.terms.network='1'.repeat(64)
  await assert.rejects(initial(changed),/local practice/)
  const normal=await practice()
  await assert.rejects(normal.submit(file),/preset/)
  await assert.rejects(s.submit(normal.export()),/preset/)
  const forged=normal.export()
  Object.assign(forged.meta,{mode:'practice',preset:'ipo'})
  await assert.rejects(verifyProof(forged),/signature/)
  delete file.meta.preset
  delete file.meta.mode
  await assert.rejects(verifyProof(file),/signature/)
})

test('signers require a complete color to build and only the network itself to unstake',async()=>{
  const s=await practice({names:['Issuer','Investor'],preset:'ipo'})
  const builds=()=>legalActions(s.state).filter(m=>m.type==='stake').map(m=>m.id)
  assert.deepEqual(builds(),[1,2,3])
  await s.play({type:'ipo',id:1,shares:1,price:2})
  await s.play({type:'bid',amount:2})
  assert.deepEqual(s.state.tiles[1].shares,[99,1])
  assert.deepEqual(builds(),[])
  const before=s.export()
  for (const id of [1,2,3]) await assert.rejects(s.play({type:'stake',id}))
  await assert.rejects(s.play({type:'unstake',id:1}))
  assert.deepEqual(s.export(),before)
  await s.play({type:'unstake',id:2})
  assert.equal(s.state.tiles[2].level,0)
  await s.play({type:'buyShares',id:1,to:1,shares:1,price:2})
  await s.play({type:'accept'})
  assert.deepEqual(s.state.tiles[1].shares,[100,0])
  assert.deepEqual(builds(),[1,2,3])
  await s.play({type:'stake',id:2})
  await s.play({type:'sell',id:3})
  assert.deepEqual(builds(),[])
  await assert.rejects(s.play({type:'stake',id:2}))
  await s.play({type:'unstake',id:2})
  assert.deepEqual((await replay(s.export(),s.sessionId)).data.state,s.state)
  s.close()
})

test('all seats sign a validator hub, IPO, share trades, locked stakes and an exit',async()=>{
  const s=await practice({names:['Issuer','Investor'],piece:4,preset:'ipo'})
  const lot=()=>s.state.tiles[1]
  const cash=()=>s.state.players.map(p=>p.balance)
  assert.deepEqual(s.pieces,[4,0])
  assert.deepEqual(cash(),[595,1000])
  assert.equal(s.state.bank,405)
  assert.equal(lot().shares,null)
  assert.equal(lot().level,1)
  for (let level=2;level<=5;level++) {
    await s.play({type:'stake',id:1})
    assert.equal(lot().level,level)
  }
  assert.deepEqual(cash(),[435,1000])
  await assert.rejects(s.play({type:'stake',id:1}))
  await assert.rejects(s.play({type:'ipo',id:1,shares:100,price:24}))
  await s.play({type:'ipo',id:1,shares:25,price:24})
  assert.equal(s.state.auction.kind,'ipo')
  assert.equal(s.state.actor,1)
  await s.play({type:'bid',amount:35})
  assert.deepEqual(lot().shares,[75,25])
  assert.deepEqual(cash(),[470,965])
  const shared=s.export()
  await assert.rejects(s.play({type:'unstake',id:1}))
  await assert.rejects(s.play({type:'sell',id:1}))
  await assert.rejects(s.play({type:'sellShares',id:1,to:1,shares:76,price:1}))
  assert.deepEqual(s.export(),shared)
  await s.play({type:'sellShares',id:1,to:1,shares:10,price:24})
  assert.deepEqual(lot().shares,[75,25])
  await s.play({type:'accept'})
  assert.deepEqual(lot().shares,[65,35])
  assert.deepEqual(cash(),[494,941])
  await s.play({type:'buyShares',id:1,to:1,shares:35,price:45})
  await s.play({type:'accept'})
  assert.deepEqual(lot().shares,[100,0])
  await s.play({type:'unstake',id:1})
  assert.equal(lot().level,4)
  assert.deepEqual(cash(),[481,986])
  await s.exit()
  const file=JSON.parse(JSON.stringify(s.export()))
  assert.equal(file.proof.final,true)
  assert.equal(file.proof.sequence,12)
  assert(file.history.every(move=>move.signatures.length===2))
  assert.deepEqual((await replay(file,s.sessionId)).data.state,s.state)
  for (const type of ['ipo','sellShares','buyShares']) {
    const edited=structuredClone(file)
    edited.history.find(h=>h.action?.type===type).action.shares--
    await assert.rejects(verifyProof(edited),/signature/)
  }
})

test('a four-seat listed network survives rolls and settles at the round limit',async()=>{
  const s=await practice({names:['A','B','C','D'],piece:4,preset:'ipo',maxRounds:1})
  await s.play({type:'ipo',id:3,shares:30,price:25})
  await s.play({type:'bid',amount:25})
  await s.play({type:'pass'})
  await s.play({type:'pass'})
  assert.deepEqual(s.state.tiles[3].shares,[70,30,0,0])
  await s.play({type:'sellShares',id:3,to:2,shares:15,price:10})
  await s.play({type:'accept'})
  assert.deepEqual(s.state.tiles[3].shares,[55,30,15,0])
  for (let step=0;s.state.phase!=='over' && step<100;step++) {
    const actions=legalActions(s.state)
    const next=['roll','auction','pass','end'].map(t=>actions.find(a=>a.type===t)).find(Boolean)
    assert(next)
    await s.play(next)
  }
  assert.equal(s.state.phase,'over')
  assert(s.state.tiles.every(t=>t.owner===-1))
  assert.equal(s.state.players.reduce((n,p)=>n+p.balance,s.state.bank),4000)
  await s.exit()
  const verified=await replay(s.export(),s.sessionId)
  assert.equal(verified.data.rolls,4)
  assert.deepEqual(verified.data.state,s.state)
  assert.deepEqual(verified.proof.balances,s.state.players.map(p=>p.balance))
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

test('the zero-token path requires named, non-solo, deposit-free sessions', async()=>{
  const rewards={enroll(){throw Error('must not enroll')},attest(){throw Error('must not attest')}}
  await assert.rejects(practice({earn:true,rewards}),/Practice/)
  assert.throws(()=>peer({earn:true,escrow:rewards,rewards}),/free OPLY/)
  assert.throws(()=>peer({earn:true,tokenId:1,rewards}),/free OPLY/)
  assert.throws(()=>peer({earn:true,ante:20,rewards}),/free OPLY/)
  assert.throws(()=>peer({tokenId:0}),/ante and token/)
  if (TEST_NETWORK) {
    const s=peer({earn:true,rewards})
    assert.equal(s.token,'OPLY')
    assert.equal(s.tokenId,0)
    assert.equal(s.funded,false)
    await assert.rejects(s.invite(),/account invitation/)
    await assert.rejects(s.accept(),/Connect/)
    await assert.rejects(s.fund(),/wallet/)
    s.close()
  }
  const match=await practice({names:['One','Two']})
  const meta=match.export().meta
  meta.earn=true
  meta.token='CPL'
  meta.ante=100000
  Object.assign(meta.terms,{token:0,ante:'100000'})
  await assert.rejects(initial(meta),/terms/)
  meta.terms.network=CHAIN_ID
  await assert.rejects(initial(meta),/named match/)
  match.close()
})

test('maximum schedule completion binds the exact signed result and each ordered ticket',async()=>{
  const seats=await Promise.all(Array.from({length:4},()=>newSeat()))
  const terms={network:CHAIN_ID,accounts:['31','32','33','34'],token:0,ante:'100000',
    keys:seats.map(s=>s.key),commitments:seats.map(s=>s.commitment),nonce:await sha('example')}
  const keys=await importKeys(seats.map(s=>s.raw),terms)
  const c={session:await termsId(terms),hash:await sha('finished'),balances:[1200,900,800,1100],
    rolls:await Promise.all(Array.from({length:128},(_,i)=>sha('post-roll-'+i))),
    windows:Array.from({length:512},(_,i)=>5+Math.floor(i/10)),
    nonces:Array.from({length:512},(_,i)=>String((BigInt(Math.floor(i/4))<<56n)+BigInt(i%4)+23n))}
  const sigs=await Promise.all(seats.map(s=>signCompletion(s.sign,c,32)))
  const message=['cryptopoly/completed/v2',c.session,32,13,c.hash,c.balances.join(','),c.rolls.join(','),
    c.windows.join(','),c.nonces.join(',')].join('|')
  for (let i=0;i<keys.length;i++) {
    await checkCompletion(keys[i],c,32,sigs[i])
    assert(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys[i],Buffer.from(sigs[i],'hex'),
      new TextEncoder().encode(message)))
  }
  await assert.rejects(checkCompletion(keys[1],c,32,sigs[0]),/signature/)
  for (const change of [
    x=>{x.hash=x.session},x=>{x.session=x.hash},x=>x.balances.reverse(),x=>x.rolls.reverse(),
    x=>{x.rolls[2]=x.rolls[1]},x=>x.nonces.pop(),x=>x.windows.pop(),x=>{x.windows[2]++},
    x=>{x.nonces[7]='0'},x=>{x.nonces[8]='18446744073709551616'},x=>{x.nonces[2]='002'}
  ]) {
    const changed=structuredClone(c)
    change(changed)
    await assert.rejects(checkCompletion(keys[0],changed,32,sigs[0]),/signature|certificate/)
  }
  await assert.rejects(checkCompletion(keys[0],c,31,sigs[0]),/certificate/)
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
