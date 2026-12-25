import test from 'node:test'
import assert from 'node:assert/strict'
import { MARKETS } from '../src/market.js'
import {
  BOARD, GROUPS, isAsset, createGame, legalActions, applyAction, botAction, availableBank,
  rent, mortgageValue, redeemCost, sellValue, minBid, stakeCost, unstakeValue, totalStaked, ownershipMasks, rankings
} from '../src/engine.js'

const seats = ['Ada', 'Max', 'Rae', 'Lin']
const init = (n = 2, rounds = 12) => createGame(seats.slice(0, n), rounds)
const act = (s, ...actions) => actions.reduce((x, a) => applyAction(x,
  typeof a === 'string' ? { type: a } : Array.isArray(a) ? { type: 'roll', dice: a } : a), s)
const rejects = (s, ...actions) => actions.forEach(a => assert.throws(() => act(s, a)))
const buySecond = () => act(init(), [1, 1], 'buy')

function invariant(s) {
  const all = s.players.length * 1000
  const balances = s.players.map(p => p.balance)
  assert.ok([s.bank, availableBank(s), ...balances].every(n => n >= 0 && Number.isSafeInteger(n)))
  assert.ok(s.bank < all)
  assert.equal(balances.reduce((a,b) => a+b, 0) + s.bank, all)
  const m = ownershipMasks(s)
  assert.equal(m.seats.reduce((a,b) => a+b, m.bank), BOARD.reduce((a,b) =>
    a + (isAsset(b) ? 2 ** b.id : 0), 0))
  assert.equal(BigInt(m.mortgaged) & BigInt(m.bank), 0n)
  assert.ok(s.players[s.actor] && s.players[s.turn])
  assert.ok(s.round >= 1 && s.round <= s.maxRounds)
  assert.ok(s.log.length <= 48)
  assert.ok(s.managed <= 8)
  if (s.phase === 'over') {
    assert.deepEqual(legalActions(s), [])
    assert.ok(m.seats.every(x => !x))
    assert.equal(s.bank, availableBank(s))
  } else assert.ok(legalActions(s).length > 0)
}

test('board order, economy, default seats and group membership', () => {
  assert.equal(BOARD.length, 40)
  assert.deepEqual([0,10,19,30].map(i => BOARD[i].kind), ['start', 'jail', 'bonus', 'lock'])
  assert.equal(GROUPS.length, 9)
  assert.deepEqual(GROUPS[0],{name:'Light blue',color:'#63dbff'})
  assert.deepEqual(GROUPS[4],{name:'Cobalt',color:'#5786ff'})
  assert.equal(new Set(GROUPS.map(g => g.color)).size, 9)
  for (const [i, tile] of BOARD.entries()) assert.equal(tile.id, i)
  assert.deepEqual(BOARD.filter(t => !isAsset(t)).map(t => t.id),[0,4,10,14,19,30,36])
  assert.deepEqual(BOARD.filter(t => t.kind === 'event').map(t => t.id),[4,14,36])
  assert.deepEqual(BOARD.filter(t => t.kind === 'exchange').map(t => t.symbol),['CB','KRAKEN','OKX','BINANCE'])
  assert.deepEqual(BOARD.filter(t => t.kind === 'pool').map(t => t.symbol),['FOUNDRY','ANTPOOL'])
  assert.equal(MARKETS.length, 27)
  const networks = BOARD.filter(p => p.kind === 'property')
  assert.deepEqual(new Set(networks.slice(0,3).map(t=>t.name)),new Set(['BitShares','Hive','EOS']))
  assert.equal(new Set(networks.map(t => t.symbol)).size, 27)
  networks.forEach((p,i) => {
    for (const [field,value] of Object.entries(MARKETS[i])) assert.equal(p[field], value)
    assert.equal(p.id, [1,7,11,16,21,24,27,31,37][Math.floor(i/3)] + i%3)
    assert.equal(p.group, Math.floor(i/3))
    assert.equal(p.rank, 27-i)
    assert.equal(p.price, 80+10*i)
    assert.equal(p.rent, 32+4*i)
    if (i) assert.ok(p.cap > networks[i-1].cap)
  })
  const s = createGame()
  assert.deepEqual(s.players.map(p => p.name), ['You','Nova','Atlas'])
  assert.equal(s.maxRounds, 12)
  assert.equal(s.phase, 'roll')
  assert.ok(!Object.hasOwn(s, 'order') && !Object.hasOwn(s, 'doubles'))
  invariant(s)
  for (const bad of [null, 'not an array', ['A'], [...seats, 'x'], ['', 'B'],
    [' A', 'B'], ['A'.repeat(33), 'B'], ['A', 'B\nC'], ['A','\ud800'], new Array(2)]) {
    assert.throws(() => createGame(bad))
  }
  createGame(['🌕', '🔑'])
  for (const rounds of [-1,33,2.5,null,NaN,Infinity,'12']) assert.throws(() => init(3, rounds))
})

test('strict actions, deterministic pure transitions, and no roll mutation', () => {
  const s = init()
  const pristine = JSON.stringify(s)
  rejects(s, 'buy','end','bid','roll','pass','bail','accept','decline','auction',
    [0,2], [1,7], [1,2,3], [1.5,3], [null,2], ['1',1], new Array(2), null,
    { type:'roll', dice:[1,2], amount:9 }, { type:'offer', id:2, price:0, to:0 })
  const dice = [1,1]
  const moved = act(s,dice)
  dice[1] = 5
  assert.equal(JSON.stringify(s), pristine)
  assert.deepEqual(moved, act(JSON.parse(pristine), [1,1]))
  assert.equal(moved.phase, 'buy')
  rejects(moved, [3,3], 'end', { type:'sell', id:2 }, { type:'buy', id:2 })
  assert.deepEqual(act(moved,'buy'), buySecond())
})

test('purchases, two stakes, mortgage suspension, redemption, sale and active sets', () => {
  let s = buySecond()
  assert.equal(s.players[0].balance, 910)
  assert.equal(s.bank, 90)
  assert.equal(availableBank(s), 18)
  assert.equal(sellValue(s,2), 72)
  assert.equal(stakeCost(s,2), 45)
  assert.equal(rent(s,2), 54)
  assert.deepEqual(ownershipMasks(s).seats, [4,0])
  rejects(s, { type:'redeem', id:2 }, { type:'sell', id:'2' }, { type:'stake', id:1 })
  s = act(s, { type:'stake', id:2 })
  assert.equal(sellValue(s,2),108)
  invariant(s)
  s = act(s, { type:'stake', id:2 })
  assert.equal(sellValue(s,2),144)
  assert.equal(rent(s,2),108)
  assert.equal(stakeCost(s,2),0)
  rejects(s, { type:'stake', id:2 })
  const loan = mortgageValue(s,2)
  assert.equal(loan,96)
  s = act(s,{ type:'mortgage', id:2 })
  assert.equal(rent(s,2),0)
  assert.equal(totalStaked(s,2),90)
  rejects(s, { type:'unstake', id:2 })
  assert.equal(s.players[0].balance,820 + loan)
  assert.equal(redeemCost(s,2),106)
  assert.equal(sellValue(s,2),38)
  assert.equal(ownershipMasks(s).mortgaged,4)
  rejects(s,{ type:'offer', id:2, to:1, price:50 },{ type:'stake', id:2 },{ type:'mortgage', id:2 })
  assert.equal(act(s,{ type:'sell', id:2 }).players[0].balance,954)
  s = act(s,{ type:'redeem', id:2 },{ type:'sell', id:2 })
  assert.equal(s.players[0].balance,954)
  assert.equal(s.tiles[2].owner,-1)
  invariant(s)
  s = buySecond()
  s.players[0].position = 39
  s = act(s, 'end', [1,1], 'end', [1,1], 'buy')
  assert.equal(s.players[1].balance,946)
  assert.equal(s.hotGroup,1)
  assert.equal(rent(s,2),45)
  assert.equal(rent(s,1),40)
  s = act(s, 'end', [4,4], 'end', [1,1], 'buy')
  assert.equal(rent(s,2),72)
  s = act(s,{ type:'mortgage', id:1 })
  assert.equal(rent(s,2),45)
  invariant(s)
})

test('stake principal stays reserved and the bank releases one stake at a time', () => {
  const start = buySecond()
  const stake = { type:'stake', id:2 }
  const release = { type:'unstake', id:2 }
  assert.equal(totalStaked(start,2),0)
  assert.equal(unstakeValue(start,2),0)
  rejects(start,release,{...stake,amount:1})
  let s = act(start,stake)
  assert.equal(totalStaked(s,2),45)
  assert.equal(unstakeValue(s,2),36)
  assert.equal(s.players[0].balance,865)
  assert.equal(availableBank(s),18)
  assert.equal(rent(s,2),81)
  s = act(s,stake)
  assert.equal(totalStaked(s,2),90)
  assert.equal(availableBank(s),18)
  assert.equal(rent(s,2),108)
  rejects(s,stake,{...release,amount:45})
  const sold = act(s,{type:'sell',id:2})
  assert.equal(sold.players[0].balance,964)
  assert.equal(totalStaked(sold,2),0)
  invariant(sold)
  s=act(s,release)
  assert.equal(totalStaked(s,2),45)
  assert.equal(rent(s,2),81)
  assert.equal(s.players[0].balance,856)
  assert.equal(availableBank(s),27)
  s=act(s,release)
  assert.equal(totalStaked(s,2),0)
  assert.equal(availableBank(s),36)
  assert.equal(s.players[0].balance,892)
  rejects(s,release)
  assert.equal(act(s,{type:'sell',id:2}).players[0].balance,sold.players[0].balance)
  invariant(s)
})

test('stakes transfer with ownership and pay out once during automatic liquidation', () => {
  const stake = {type:'stake',id:2}
  const owned = act(init(2,1),[1,1],'buy',stake,stake)
  const traded = act(owned,{type:'offer',id:2,to:1,price:150},'accept')
  assert.equal(traded.tiles[2].owner,1)
  assert.equal(totalStaked(traded,2),90)
  assert.equal(rent(traded,2),108)
  rejects(traded,{type:'unstake',id:2})
  const last=act(traded,'end')
  const released=act(last,{type:'unstake',id:2})
  assert.equal(released.players[1].balance,886)
  for (const s of [last,released]) {
    const over=act(s,[5,5],'end')
    assert.equal(over.phase,'over')
    assert.equal(over.players[1].balance,994)
    assert.equal(over.bank,36)
    assert.equal(totalStaked(over,2),0)
    invariant(over)
  }
})

test('bots weigh future rent against unrecoverable stake costs', () => {
  const early=act(init(4,32),[1,1],'buy')
  assert.deepEqual(botAction(early),{type:'stake',id:2})
  const last=act(init(2,1),[5,5],'end',[1,1],'buy')
  assert.deepEqual(botAction(last),{type:'end'})
  // Releasing a BTC stake can finance the fourth exchange and raise rent
  // across the set. Preserve the bot's emergency credit reserve as well.
  const buy=act(init(2,32),[2,3])
  buy.players[0].balance=170
  buy.bank=830
  for (const id of [15,20,35]) buy.tiles[id]={owner:0,basis:90,level:0,mortgaged:false}
  buy.tiles[39]={owner:0,basis:340,level:1,mortgaged:false}
  invariant(buy)
  const release=botAction(buy)
  assert.deepEqual(release,{type:'unstake',id:39})
  assert.deepEqual(botAction(act(buy,release)),{type:'buy'})
  buy.players[0].balance=100
  buy.bank=900
  assert.deepEqual(botAction(buy),{type:'auction'})
})

test('all 33 assets support purchases and mortgages with unsigned 40-bit masks', () => {
  const properties = BOARD.filter(isAsset)
  const bankMask = 2**40 - 1 - [0,4,10,14,19,30,36].reduce((n,i) => n+2**i,0)
  assert.equal(properties.length,33)
  assert.equal(ownershipMasks(init()).bank,bankMask)
  for (const t of properties) {
    let s=init()
    s.players[0].position = (t.id+BOARD.length-2)%BOARD.length
    s = act(s,[1,1],'buy')
    const bit = 2 ** t.id
    assert.equal(ownershipMasks(s).seats[0],bit)
    assert.equal(ownershipMasks(s).bank,bankMask-bit)
    if (t.kind === 'property') {
      s = act(s,{type:'stake',id:t.id})
    } else {
      assert.equal(stakeCost(s,t.id),0)
      rejects(s,{type:'stake',id:t.id})
    }
    invariant(s)
    s = act(s,{type:'mortgage',id:t.id})
    assert.equal(ownershipMasks(s).mortgaged,bit)
    invariant(s)
    s = act(s,{type:'sell',id:t.id})
    assert.equal(ownershipMasks(s).bank,bankMask)
    invariant(s)
  }
})

test('exchanges and mining pools support auctions, transfers and redemption', () => {
  for (const id of [5,6,15,20,34,35]) {
    const t = BOARD[id]
    const s = init()
    s.players[0].position = id-2
    const landing = act(s,[1,1])
    assert.equal(landing.phase,'buy')
    const auction = act(landing,'auction')
    assert.equal(minBid(auction),t.price/2)
    const won = act(auction,{type:'bid',amount:t.price/2},'pass')
    assert.equal(won.tiles[id].owner,1)
    invariant(won)
    const bought = act(landing,'buy')
    assert.equal(sellValue(bought,id),t.price*0.8)
    const loan = act(bought,{type:'mortgage',id})
    assert.equal(rent(loan,id),0)
    rejects(loan,{type:'offer',id,to:1,price:100})
    const active = act(loan,{type:'redeem',id})
    const sale = act(active,{type:'offer',id,to:1,price:100},'accept')
    assert.equal(sale.tiles[id].owner,1)
    assert.equal(sale.players[1].balance,900)
    invariant(sale)
  }
})

test('active exchanges and mining pools charge their own fee schedules on landing', () => {
  let s = init()
  const purchase = id => {
    if (s.phase==='end') {
      s.players[1].position=0
      s=act(s,'end',[5,5],'end')
    }
    s.players[0].position=id-2
    s=act(s,[1,1],'buy')
    invariant(s)
  }
  function visit(state,id,dice,expected) {
    const next=act(state,'end')
    next.players[1].position=id-dice[0]-dice[1]
    assert.ok(next.players[1].position>=0)
    const paid=act(next,dice)
    assert.equal(next.players[1].balance-paid.players[1].balance,expected)
    assert.equal(paid.players[0].balance-next.players[0].balance,expected)
    invariant(paid)
  }
  assert.equal(rent(s,6),21)
  for (const [i,id] of [5,15,20,35].entries()) {
    const t=BOARD[id]
    assert.equal(t.kind,'exchange')
    assert.equal(t.price,180)
    assert.deepEqual(t.fees,[20,45,80,125])
    assert.ok(Object.isFrozen(t.fees))
    purchase(id)
    visit(s,5,[2,2],t.fees[i])
  }
  const paused=act(s,{type:'mortgage',id:20})
  visit(paused,5,[2,2],80)
  visit(paused,20,[6,6],0)
  for (const [i,id] of [34,6].entries()) {
    const t=BOARD[id]
    assert.equal(t.kind,'pool')
    assert.equal(t.price,140)
    assert.deepEqual(t.fees,[3,8])
    assert.ok(Object.isFrozen(t.fees))
    purchase(id)
    for (let sum=2; sum<=12; sum++) {
      const first=Math.min(6,sum-1)
      visit(s,34,[first,sum-first],sum*t.fees[i])
    }
    visit(s,5,[2,2],125)
  }
  const onePool=act(s,{type:'mortgage',id:6})
  visit(onePool,34,[6,6],36)
  visit(onePool,6,[3,3],0)
})

test('auction rotates, permanent passes, minimum raises, all-pass and guaranteed sale reserves', () => {
  let s = act(init(3), [1,1], 'auction')
  assert.equal(s.actor,1)
  assert.equal(s.turn,0)
  assert.equal(minBid(s),45)
  rejects(s, 'end','buy',{ type:'bid',amount:44 },{ type:'bid',amount:1001 },{type:'bid',amount:61.5})
  const unsold = act(s,'pass','pass','pass')
  assert.equal(unsold.phase,'end')
  assert.equal(unsold.tiles[2].owner,-1)
  assert.equal(unsold.bank,0)
  s = act(s, { type:'bid', amount:60 })
  assert.equal(s.actor,2)
  assert.equal(minBid(s),66)
  rejects(s, { type:'bid', amount:65 })
  s = act(s, 'pass', { type:'bid', amount:70 })
  assert.equal(s.actor,1)
  assert.deepEqual(s.auction.passed,[2])
  s = act(s,'pass')
  assert.equal(s.phase,'end')
  assert.equal(s.actor,0)
  assert.equal(s.players[0].balance,930)
  assert.equal(s.tiles[2].basis,70)
  assert.equal(sellValue(s,2),56)
  assert.equal(availableBank(s),14)
  invariant(s)
  const high = act(init(),[1,1],'auction',{type:'bid',amount:1000})
  assert.equal(high.tiles[2].owner,1)
  assert.equal(high.players[1].balance,0)
  assert.equal(sellValue(high,2),72)
  invariant(high)
})

test('peer offers require consent, preserve basis, resume the previous phase, and respect action limits', () => {
  let s = buySecond()
  const offer = { type:'offer', id:2, to:1, price:150 }
  rejects(s,{...offer, to:0},{...offer, to:2},{...offer, price:0},
    {...offer, price:1001},{...offer, price:'10'},{...offer, id:1})
  s = act(s,offer)
  assert.equal(s.actor,1)
  rejects(s, [1,1],'end','sell',{ type:'accept',price:1 })
  const accepted = act(s,'accept')
  assert.equal(accepted.actor,0)
  assert.equal(accepted.phase,'end')
  assert.equal(accepted.tiles[2].owner,1)
  assert.equal(accepted.tiles[2].basis,90)
  assert.equal(accepted.players[0].balance,1060)
  assert.equal(accepted.players[1].balance,850)
  invariant(accepted)
  s = act(s, 'decline')
  assert.equal(s.tiles[2].owner,0)
  for (let i = 1; i < 8; i++) s = act(s,offer,'decline')
  rejects(s, offer)
  assert.deepEqual(legalActions(s),[{type:'end'}])
  s = act(s, 'end', [1,1], 'end', [1,2], offer, 'decline')
  assert.equal(s.phase,'buy')
  assert.equal(s.actor,0)
})

test('lock timeout, bail, even release, ordinary visits, bonuses and gas', () => {
  const s = init()
  assert.equal(act(s,[5,5]).players[0].locked,false)
  s.players[0].position = 24
  const jailed = act(s,[5,1])
  assert.equal(jailed.players[0].position,10)
  assert.equal(jailed.players[0].locked,true)
  const gas = act(jailed,'end',[2,2])
  assert.equal(gas.card.title,'Gas fee')
  const turn = act(gas,'end')
  assert.equal(turn.bank,35)
  const bailed = act(turn,'bail')
  assert.equal(bailed.bank,60)
  assert.equal(bailed.players[0].locked,false)
  assert.equal(bailed.phase,'roll')
  const blocked = act(turn,[3,4])
  assert.equal(blocked.players[0].locked,false)
  assert.equal(blocked.phase,'end')
  assert.equal(blocked.players[0].position,10)
  const released = act(turn,[4,4])
  assert.equal(released.players[0].position,18)
  assert.equal(released.players[0].locked,false)
  assert.equal(released.phase,'buy')
  invariant(released)
  const paid = act(bailed,[4,5])
  assert.equal(paid.players[0].position,19)
  assert.equal(paid.players[0].balance,1015)
  const cross = buySecond()
  cross.players[1].position = 38
  const next = act(cross, 'end', [1,1])
  assert.equal(next.players[1].balance,1018)
  assert.equal(availableBank(next),0)
  invariant(next)
  const grant = init()
  grant.players[1].balance -= 100
  grant.bank = 100
  grant.dice = [3,1]
  const airdrop = act(grant,[1,3])
  assert.equal(airdrop.card.title,'Airdrop')
  assert.equal(airdrop.players[0].balance,1060)
  invariant(airdrop)
})

test('all eight Signal cards are reachable, deterministic and solvent', () => {
  const titles = new Set()
  for (let a=1; a<=6; a++) for (let b=1; b<=6; b++) {
    const s = init(4)
    s.dice = [a,b]
    const after = act(s,[1,3])
    titles.add(after.card.title)
    assert.deepEqual(act(s,[1,3]),after)
    invariant(after)
  }
  assert.equal(titles.size,8)
})

test('cash shortages use mortgage proceeds, then sell before a partial rent payment', () => {
  const s = act(buySecond(),{ type:'stake',id:2 }, { type:'stake',id:2 }, 'end')
  s.tiles[1] = { owner:1, basis:80, mortgaged:false, level:0 }
  s.bank += 999
  s.players[1].balance = 1
  const after = act(s,[1,1])
  assert.equal(after.players[1].balance,0)
  assert.equal(after.tiles[1].owner,-1)
  assert.ok(after.log.some(x => x.includes('mortgaged '+BOARD[1].name)))
  assert.ok(after.log.some(x => x.includes('sold '+BOARD[1].name)))
  invariant(after)
  const last = init()
  last.players[0].balance=1
  last.players[1].balance=0
  last.bank=1999
  last.dice=[2,1]
  const fee = act(last,[1,3])
  assert.equal(fee.card.title,'Gas fee')
  invariant(fee)
  assert.equal(fee.players[0].balance,1)
})

test('the last turn settles all holdings once, with support for ties', () => {
  const over = act(init(2,1),[1,1],'buy','end',[1,1],'end')
  assert.equal(over.phase,'over')
  assert.equal(over.winner,0)
  assert.equal(over.bank,18)
  assert.equal(over.players[0].balance,1036)
  assert.equal(over.players[1].balance,946)
  assert.deepEqual(rankings(over),[0,1])
  rejects(over,'end',[2,3],{ type:'sell',id:2 })
  invariant(over)
  const tie = act(init(2,1),[5,5],'end',[5,5],'end')
  assert.equal(tie.winner,null)
  assert.equal(botAction(tie),null)
  invariant(tie)
})

test('seeded strategy and mixed-action runs always terminate with conserved credits', () => {
  let seed = 547
  const pick = n => Math.floor(n * (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296)
  const seen = new Set()
  for (const rounds of [1,8,12,32]) for (const size of [2,3,4]) for (let trial=0; trial<6; trial++) {
    let s = init(size,rounds)
    let count = 0, rolls = 0
    while (s.phase !== 'over') {
      invariant(s)
      const choices = legalActions(s)
      const ai = botAction(s)
      assert.deepEqual(ai,botAction(s))
      const intent = trial%2 ? choices[pick(choices.length)] : ai
      const a = intent.type === 'roll' ? { ...intent, dice:[pick(6)+1,pick(6)+1] } : intent
      if (a.type === 'roll') rolls++
      seen.add(a.type)
      s = applyAction(s,a)
      assert.ok(++count < 5000)
    }
    invariant(s)
    assert.equal(rolls,rounds*size)
  }
  for (const type of ['roll','end','buy','auction','bid','pass','offer','accept','decline',
    'mortgage','redeem','stake','unstake','sell','bail']) assert.ok(seen.has(type),type)
})

test('largest possible game fits the 10,000-entry proof replay limit', () => {
  let bid = Math.min(...BOARD.filter(t => t.price).map(t => t.price / 2))
  let attempts = 0
  while (bid <= 4000) {
    attempts++
    bid = minBid({auction:{bid,bidder:0}})
    assert.ok(attempts < 50)
  }
  // At most 8 management actions and 8 replies, bail, roll, auction start,
  // bid attempts, at most 4 passes, end. Include genesis and final exit.
  assert.ok(4 * 32 * (16 + 1 + 1 + 1 + attempts + 4 + 1) + 2 <= 10000)
})

test('optional strategy sees a copy, chooses a legal index, and safely falls back', async () => {
  const { selectBot } = await import('../src/strategy.js')
  const s = act(init(),[1,1])
  const original = JSON.stringify(s)
  const fallback = () => ({ type:'buy' })
  try {
    assert.deepEqual(await selectBot(s,fallback),{ type:'buy' })
    globalThis.cryptopolyStrategy = {
      choose({task,state,moves},signal) {
        assert.equal(task,'cryptopoly.move.v1')
        assert.equal(signal.aborted,false)
        state.players[0].balance = 0
        const choice = moves.findIndex(a => a.type === 'auction')
        moves[choice].type = 'sell'
        return choice
      }
    }
    assert.deepEqual(await selectBot(s,fallback),{ type:'auction' })
    assert.equal(JSON.stringify(s),original)
    for (const choose of [() => -1,() => 1000,() => '1',() => ({type:'sell'}),async () => {throw Error('offline')}]) {
      globalThis.cryptopolyStrategy = {choose}
      assert.deepEqual(await selectBot(s,fallback),{ type:'buy' })
    }
  } finally {
    delete globalThis.cryptopolyStrategy
  }
})
