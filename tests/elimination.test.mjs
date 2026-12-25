import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD, createGame, applyAction, legalActions, botAction, canIPO, rent, sharesOf, splitShares, sellValue, mortgageValue, availableBank } from '../src/engine.js'
import { practice } from '../src/protocol.js'
import { initial, verifyProof, newSeat, checkReveal } from '../src/receipts.js'

const game = (n=3) => createGame(['A','B','C','D'].slice(0,n),0)
const act = (s,type,params={}) => applyAction(s,{type,...params})
function asset(s,id,owner,level=0) {
  const basis = BOARD[id].price
  Object.assign(s.tiles[id],{owner,basis,level})
  const amount = basis*(1+level/2)
  s.players[owner].balance -= amount
  s.bank += amount
}
function cash(s,seat,amount) {
  s.bank += s.players[seat].balance-amount
  s.players[seat].balance = amount
}
function invariant(s) {
  const balances = s.players.reduce((total,p)=>total+p.balance,0)
  assert.ok(balances>0)
  assert.equal(s.bank+balances,1000*s.players.length)
  assert.ok(!s.players[s.actor].out)
  for (const tile of s.tiles) {
    if (tile.owner>=0) assert.ok(!s.players[tile.owner].out)
    if (tile.shares) assert.equal(tile.shares.reduce((sum,n)=>sum+n,0),tile.owner<0?0:100)
  }
}
test('investment alone never eliminates, forced financing precedes compulsory default',()=>{
  let s=game()
  asset(s,1,0)
  asset(s,2,1)
  cash(s,0,40)
  s=act(s,'stake',{id:1})
  assert.equal(s.players[0].balance,0)
  assert.ok(!s.players[0].out)
  s=act(s,'roll',{dice:[1,1]})
  assert.ok(s.tiles[1].mortgaged)
  assert.ok(!s.players[0].out)
  invariant(s)
  s=game()
  asset(s,1,0)
  asset(s,2,1,2)
  cash(s,0,0)
  s=act(s,'roll',{dice:[1,1]})
  assert.equal(s.players[0].out,'bankrupt')
  assert.equal(s.tiles[1].owner,-1)
  assert.equal(s.actor,1)
  assert.equal(s.phase,'roll')
  invariant(s)
  s=act(s,'resign')
  assert.equal(s.winner,2)
  assert.equal(s.phase,'over')
  invariant(s)
})
test('resignations release assets, skip seats across rounds and leave a positive winner',()=>{
  let s=game()
  asset(s,9,0,2)
  s=act(s,'resign')
  assert.equal(s.tiles[9].owner,-1)
  assert.equal(s.players[0].out,'resigned')
  assert.equal(s.actor,1)
  assert.ok(!legalActions(s).some(a=>a.type==='resign'))
  s.round=33
  for(let i=0;i<2;i++) s=act(act(s,'roll',{dice:[4,6]}),'end')
  assert.equal(s.round,34)
  assert.equal(s.actor,1)
  cash(s,2,0)
  s=act(s,'resign')
  assert.equal(s.winner,2)
  invariant(s)
  assert.throws(()=>act(s,'resign'))
  assert.throws(()=>act(createGame(),'resign'))
})
test('resignation on a bid or a counter never strands an out seat',()=>{
  let s=act(act(game(),'roll',{dice:[1,1]}),'auction')
  s=act(s,'resign')
  assert.equal(s.actor,2)
  s=act(s,'bid',{amount:45})
  assert.equal(s.actor,0)
  s=act(s,'resign')
  assert.equal(s.winner,2)
  invariant(s)
  s=game()
  asset(s,1,0)
  s=act(s,'offer',{id:1,to:1,price:80})
  s=act(s,'counter',{to:0,give:[],take:[1],giveCash:65,takeCash:0})
  s=act(s,'resign')
  assert.equal(s.actor,1)
  assert.equal(s.offer,null)
  assert.equal(s.phase,'roll')
  invariant(s)
})
test('retired seats are excluded from referral bonuses',()=>{
  let s=act(game(),'resign')
  // Seat 1, tile 4, round 1, roll 1+3. Choose a previous throw for the referral card.
  s.dice=[1,6]
  s=act(s,'roll',{dice:[1,3]})
  assert.equal(s.card.title,'Referral pool')
  assert.equal(s.players[0].balance,0)
  assert.equal(s.players[2].balance,1015)
  invariant(s)
})
test('atomic swaps preserve basis and stakes, counters reverse both roles',()=>{
  let s=game()
  asset(s,1,0,2); asset(s,2,0); asset(s,7,1); asset(s,8,1)
  const proposal={to:1,give:[1,2],take:[7,8],giveCash:5,takeCash:7}
  for (const invalid of [{to:0},{give:[1,1]},{give:[7]},{take:[3]},{giveCash:1.1},{takeCash:1001},{give:[1],giveShares:[{id:1,shares:1}]}])
    assert.throws(()=>act(s,'trade',{...proposal,...invalid}))
  assert.throws(()=>act(act(s,'mortgage',{id:2}),'trade',proposal))
  const before=s.players[0].balance
  s=act(s,'trade',proposal)
  proposal.give.pop()
  assert.deepEqual(s.offer.give,[1,2])
  s=act(s,'counter',{to:0,give:[7,8],take:[1,2],giveCash:25,takeCash:10})
  assert.equal(s.tiles[1].owner,0)
  s=act(s,'accept')
  assert.equal(s.players[0].balance,before+15)
  assert.equal(s.tiles[1].level,2)
  assert.equal(s.tiles[1].basis,80)
  assert.deepEqual([1,2,7,8].map(id=>s.tiles[id].owner),[1,1,0,0])
  assert.equal(s.actor,0)
  assert.equal(s.managed,2)
  invariant(s)
})
test('open solicitation visits live respondents in order and stops on acceptance',()=>{
  let s=game(4)
  asset(s,1,0); asset(s,8,1)
  s=act(s,'openTrade')
  assert.equal(s.offer.type,'request')
  assert.throws(()=>act(s,'accept'))
  assert.throws(()=>act(s,'counter',{to:2,give:[8],take:[],giveCash:0,takeCash:12}))
  assert.equal(botAction(s).type,'counter')
  s=applyAction(s,botAction(s))
  assert.equal(s.actor,0)
  s=act(s,'decline')
  assert.equal(s.actor,2)
  s=act(s,'resign')
  assert.equal(s.actor,3)
  s=applyAction(s,botAction(s))
  s=act(s,'accept')
  assert.equal(s.tiles[1].owner,3)
  assert.equal(s.phase,'roll')
  assert.equal(s.tradeQueue,undefined)
  invariant(s)
  s.managed=7
  s=act(s,'openTrade')
  s=act(s,'decline')
  assert.equal(s.actor,3)
  s=applyAction(s,botAction(s))
  assert.throws(()=>act(s,'counter',{to:3,give:[],take:[1],giveCash:30,takeCash:0}))
  s=act(s,'decline')
  assert.equal(s.phase,'roll')
  assert.throws(()=>act(s,'openTrade'))
})
function listed() {
  let s=game()
  for(const id of [1,2,3]) asset(s,id,0,1)
  assert.ok(canIPO(s,1))
  assert.throws(()=>act(s,'ipo',{id:1,shares:100,price:30}))
  s=act(s,'ipo',{id:1,shares:35,price:30})
  s=act(s,'bid',{amount:30})
  s=act(s,'pass')
  assert.equal(s.actor,0)
  assert.equal(s.players[0].balance,625)
  assert.equal(sharesOf(s,1,1),35)
  assert.ok(!canIPO(s,2))
  assert.ok(!legalActions(s).some(a=>a.id===1))
  return s
}
test('IPOs net rent dividends and forbid forced financing of shared assets',()=>{
  let s=listed()
  const gross=rent(s,1)
  assert.deepEqual(splitShares(s,1,10),[7,3,0])
  s.players[0].position=39
  s=act(s,'roll',{dice:[1,1]})
  assert.equal(s.players[0].balance,625+45-splitShares(s,1,gross)[1])
  s=act(s,'end')
  cash(s,1,1)
  s.players[1].position=0
  asset(s,7,2,2)
  s=act(s,'roll',{dice:[3,4]})
  assert.equal(s.players[1].out,'bankrupt')
  assert.equal(sharesOf(s,1,0),100)
  assert.equal(s.tiles[1].mortgaged,false)
  invariant(s)
})
test('whole holdings, share lots and cash transfer together, control survives until sold out',()=>{
  let s=listed()
  const trade={to:1,give:[2],take:[],giveShares:[{id:1,shares:45}],giveCash:10,takeCash:100}
  assert.throws(()=>act(s,'trade',{...trade,giveShares:[{id:1,shares:66}]}))
  assert.throws(()=>act(s,'trade',{...trade,takeShares:[{id:1,shares:2}]}))
  s=act(act(s,'trade',trade),'accept')
  assert.equal(s.tiles[1].owner,0)
  assert.equal(sharesOf(s,1,1),80)
  s=act(act(s,'trade',{...trade,give:[],giveShares:[{id:1,shares:20}]}),'accept')
  assert.equal(s.tiles[1].owner,1)
  assert.equal(sharesOf(s,1,1),100)
  invariant(s)
  const proceeds=[1,2].reduce((total,id)=>total+sellValue(s,id),s.players[1].balance)
  s=act(s,'resign')
  s=act(act(s,'roll',{dice:[5,5]}),'end')
  s=act(s,'resign')
  assert.equal(s.players[1].balance,proceeds)
  invariant(s)
})
test('signed elimination play crosses a dice chain rollover and binds timeout settings',async()=>{
  const match=await practice({names:['A','B'],maxRounds:0,idleSeconds:0})
  const {meta}=match.export()
  const {idleSeconds,openingRoll,...old}=meta
  assert.equal(openingRoll,true)
  assert.equal((await initial(old)).data.idleSeconds,120)
  assert.equal((await initial({...old,maxRounds:12})).data.idleSeconds,undefined)
  for (const bad of [-1,74,75.5,3601,null]) await assert.rejects(initial({...meta,idleSeconds:bad}))
  for (let rolls=0;rolls<257;) {
    const type={order:'roll',roll:'roll',auction:'pass',buy:'auction',end:'end'}[match.state.phase]
    await match.play({type})
    if (type==='roll') rolls++
  }
  const file=match.export()
  assert.deepEqual(await verifyProof(file),match.evidence)
  file.meta.idleSeconds=75
  await assert.rejects(verifyProof(file))
  file.meta.idleSeconds=idleSeconds
  const renew=file.history.filter(e=>e.action?.type==='roll')[254]
  renew.reveals[0].next='0'.repeat(64)
  await assert.rejects(verifyProof(file))
  match.close()
})

test('the operator can leave without selling the remaining investors’ network',()=>{
  let s=listed()
  const price=sellValue(s,1)
  assert.equal(mortgageValue(s,1),0)
  assert.throws(()=>act(s,'mortgage',{id:1}))
  s=act(act(s,'trade',{to:2,give:[],take:[],giveCash:0,takeCash:20,
    giveShares:[{id:1,shares:35}]}),'accept')
  assert.deepEqual(s.tiles[1].shares,[30,35,35])
  s=act(s,'resign')
  assert.equal(s.tiles[1].owner,1)
  assert.deepEqual(s.tiles[1].shares,[0,50,50])
  assert.equal(s.tiles[1].level,1)
  assert.equal(sellValue(s,1),price)
  assert.equal(s.tiles[2].owner,-1)
  invariant(s)
})

test('a short rent payment is split before the bankrupt visitor leaves',()=>{
  let s=listed()
  s=act(act(s,'roll',{dice:[5,5]}),'end')
  s=act(act(s,'roll',{dice:[5,5]}),'end')
  s.players[2].position=39
  // No bank bonus on this turn. The reserved credits stay untouched.
  cash(s,0,s.players[0].balance+availableBank(s))
  const transfer=s.players[2].balance-11
  s.players[0].balance+=transfer
  s.players[2].balance-=transfer
  const before=s.players.map(p=>p.balance)
  const amounts=splitShares(s,1,11)
  s=act(s,'roll',{dice:[1,1]})
  assert.equal(s.players[2].out,'bankrupt')
  assert.equal(s.players[0].balance,before[0]+amounts[0])
  assert.equal(s.players[1].balance,before[1]+amounts[1])
  assert.deepEqual(s.tiles[1].shares,[65,35,0])
  invariant(s)
})

test('bank auction honors an outstanding bid when the turn owner resigns',()=>{
  let s=act(act(game(4),'roll',{dice:[1,1]}),'auction')
  s=act(s,'bid',{amount:45})
  s=act(act(s,'pass'),'pass')
  assert.equal(s.actor,0)
  s=act(s,'resign')
  assert.equal(s.tiles[2].owner,1)
  assert.equal(s.players[1].balance,955)
  assert.equal(s.actor,1)
  assert.equal(s.phase,'roll')
  invariant(s)
})

test('an IPO can fail, cannot repeat in the turn, and excludes a retiring bidder',()=>{
  let s=game(4)
  for (const id of [1,2,3]) asset(s,id,0,1)
  const start=s.players[0].balance
  const a={id:1,shares:50,price:30}
  const noBid=act(s,'ipo',{...a,price:1001})
  assert.equal(noBid.phase,'roll')
  assert.equal(noBid.players[0].balance,start)
  assert.equal(noBid.tiles[1].shares,undefined)
  assert.throws(()=>act(noBid,'ipo',a))
  s=act(s,'ipo',a)
  s=act(s,'bid',{amount:30})
  s=act(s,'resign')
  assert.equal(s.actor,3)
  s=act(s,'pass')
  assert.deepEqual(s.tiles[1].shares,[50,50,0,0])
  assert.equal(s.players[0].balance,start+30)
  assert.equal(s.actor,0)
  invariant(s)
})

test('expiry declines one counter and then starts the next live invitation',async t=>{
  let now=0
  t.mock.method(performance,'now',()=>now)
  const m=await practice({names:['A','B','C'],maxRounds:0,idleSeconds:0})
  t.after(()=>m.close())
  while (m.state.phase==='order') await m.play({type:'roll'})
  const [first,,last]=m.state.order
  await m.play({type:'openTrade'})
  await m.play({type:'counter',to:first,give:[],take:[],giveCash:2,takeCash:1})
  now=29999
  assert.equal(await m.expireOffer(),false)
  now=30000
  await assert.rejects(m.play({type:'accept'}),/expired/)
  assert.equal(await m.expireOffer(),true)
  assert.equal(m.state.actor,last)
  assert.equal(m.offerRemaining(),30)
  await m.play({type:'decline'})
  assert.equal(m.state.actor,first)
  assert.deepEqual(m.state.players.map(p=>p.balance),[1000,1000,1000])
  await m.play({type:'resign'})
  await m.play({type:'resign'})
  assert.equal(m.state.winner,last)
  assert.deepEqual(await verifyProof(m.export()),m.evidence)
})

test('chain rollover retries retain exactly the same pending commitment',async()=>{
  const seat=await newSeat(0)
  for(const i of [254,510]) {
    const head=await seat.reveal(i-1)
    const [a,b]=await Promise.all([seat.reveal(i),seat.reveal(i)])
    assert.deepEqual(a,b)
    await checkReveal(head,a,i)
    await assert.rejects(checkReveal(head,a.value,i))
    await checkReveal(a.value,await seat.reveal(i+1),i+1)
    await checkReveal(a.next,await seat.reveal(i+2),i+2)
  }
})
