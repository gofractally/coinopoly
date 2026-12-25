import test from 'node:test'
import assert from 'node:assert/strict'
import { MARKETS } from '../src/market.js'
import {
  BOARD, HISTORICAL_BOARD, GROUPS, isAsset, createGame, legalActions, applyAction, botAction, availableBank,
  rent, createIpoGame, sharesOf, splitShares, canIPO, BID_LIMIT, sellValue, minBid, stakeCost, unstakeValue, totalStaked, ownershipMasks, rankings
} from '../src/engine.js'

const seats = ['Ada', 'Max', 'Rae', 'Lin']
const init = (n = 2, rounds = 12) => createGame(seats.slice(0, n), rounds)
const act = (s, ...actions) => actions.reduce((x, a) => applyAction(x,
  typeof a === 'string' ? { type: a } : Array.isArray(a) ? { type: 'roll', dice: a } : a), s)
const rejects = (s, ...actions) => actions.forEach(a => assert.throws(() => act(s, a)))
const buySecond = () => act(init(), [1, 1], 'buy')
// The other two networks were won at their opening auction bids. This
// leaves enough cash to stake even on the most expensive color.
function completeSet(s, id = 2) {
  const state = structuredClone(s)
  const owner = s.tiles[id].owner
  assert.equal(owner, s.actor)
  for (const t of BOARD.filter(t => t.group === BOARD[id].group && t.id !== id)) {
    assert.equal(state.tiles[t.id].owner, -1)
    const basis = t.price / 2
    state.tiles[t.id] = {owner, basis, level:0, shares:null}
    state.players[owner].balance -= basis
    state.bank += basis
  }
  invariant(state)
  return state
}
const stakeIds = s => legalActions(s).filter(a=>a.type==='stake').map(a=>a.id)

function invariant(s) {
  const all = s.players.length * 1000
  const balances = s.players.map(p => p.balance)
  assert.ok([s.bank, availableBank(s), ...balances].every(n => n >= 0 && Number.isSafeInteger(n)))
  assert.ok(s.bank < all)
  assert.equal(balances.reduce((a,b) => a+b, 0) + s.bank, all)
  const m = ownershipMasks(s)
  assert.equal(m.seats.reduce((a,b) => a+b, m.bank), BOARD.reduce((a,b) =>
    a + (isAsset(b) ? 2 ** b.id : 0), 0))
  for (const t of s.tiles) {
    assert.ok(t.level >= 0 && t.level <= 5)
    if (!t.shares) continue
    assert.equal(t.shares.length,s.players.length)
    assert.ok(t.shares.every(x=>Number.isSafeInteger(x) && x>=0))
    assert.equal(t.shares.reduce((a,b)=>a+b,0),t.owner < 0 ? 0 : 100)
    if (t.owner >= 0) assert.ok(t.shares[t.owner]>0)
  }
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
  assert.deepEqual([0,19,20,30].map(i=>BOARD[i].name),['Block Reward','Bullish','The Moon','SEC'])
  assert.deepEqual([0,10,20,30].map(i => BOARD[i].kind), ['start', 'jail', 'bonus', 'lock'])
  assert.equal(GROUPS.length, 9)
  assert.deepEqual(GROUPS[0],{name:'Light blue',color:'#63dbff'})
  assert.deepEqual(GROUPS[4],{name:'Cobalt',color:'#5786ff'})
  assert.equal(new Set(GROUPS.map(g => g.color)).size, 9)
  for (const [i, tile] of BOARD.entries()) assert.equal(tile.id, i)
  assert.deepEqual(BOARD.filter(t => !isAsset(t)).map(t => t.id),[0,4,10,14,20,30,36])
  assert.deepEqual(BOARD.filter(t => t.kind === 'event').map(t => t.id),[4,14,36])
  assert.deepEqual(BOARD.filter(t => t.kind === 'exchange').map(t => [t.id,t.name]),[[5,'Mt. Gox'],[15,'Kraken'],[19,'Bullish'],[35,'Coinbase']])
  assert.deepEqual(BOARD.filter(t => t.kind === 'exchange').map(t => t.symbol),['MTGOX','KRAKEN','BULLISH','CB'])
  assert.deepEqual(BOARD.filter(t => t.kind === 'pool').map(t => t.symbol),['FOUNDRY','ANTPOOL'])
  assert.equal(MARKETS.length, 27)
  const networks = BOARD.filter(p => p.kind === 'property')
  assert.deepEqual(new Set(networks.slice(0,3).map(t=>t.name)),new Set(['BitShares','Hive','EOS']))
  assert.equal(new Set(networks.map(t => t.symbol)).size, 27)
  networks.forEach((p,i) => {
    for (const [field,value] of Object.entries(MARKETS[i])) assert.equal(p[field], value)
    assert.equal(p.id, [1,7,11,16,21,24,27,31,37][Math.floor(i/3)] + i%3)
    assert.equal(p.group, Math.floor(i/3))
    assert.equal(p.rank, 1 + networks.filter(t=>t.cap>p.cap).length)
    assert.equal(p.price, 80+10*i)
    assert.equal(p.rent, 32+4*i)
    if (i>=7 && i<24) assert.ok(p.cap > networks[i-1].cap)
  })
  assert.deepEqual(BOARD.slice(7,10).map(t=>t.symbol),['PPC','NMC','LTC'])
  assert.deepEqual(BOARD.slice(-3).map(t=>t.symbol),['ETH','BCH','BTC'])
  assert.deepEqual(BOARD.slice(-2).map(t=>t.price),[330,340])
  assert.equal(BOARD[37].rank,2)
  assert.equal(BOARD[38].rank,13)
  assert.equal(BOARD[39].rank,1)
  assert.equal(BOARD[8].source,'CoinPaprika')
  const s = createGame()
  assert.deepEqual(s.players.map(p => p.name), ['You','Nova','Atlas'])
  assert.equal(s.maxRounds, 12)
  invariant(s)
  for (const bad of [null, 'not an array', ['A'], [...seats, 'x'], ['', 'B'],
    [' A', 'B'], ['A'.repeat(33), 'B'], ['A', 'B\nC'], ['A','\ud800'], new Array(2)]) {
    assert.throws(() => createGame(bad))
  }
  createGame(['🌕', '🔑'])
  assert.equal(init(3,0).maxRounds,0)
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

test('one or two networks cannot build, completing the color unlocks every member', () => {
  let s=buySecond()
  assert.deepEqual(stakeIds(s),[])
  rejects(s,{type:'stake',id:2})
  s.players[0].position=39
  s=act(s,'end',[1,1],'end',[1,1],'buy')
  assert.deepEqual(stakeIds(s),[])
  rejects(s,{type:'stake',id:1},{type:'stake',id:2})
  s=act(s,'end',[4,4],'end',[1,1],'buy')
  assert.deepEqual(stakeIds(s),[1,2,3])
  const stake={type:'stake',id:2}
  const built=act(s,stake,stake,stake,stake)
  const split=act(built,{type:'offer',id:1,to:1,price:70},'accept')
  assert.equal(split.tiles[2].level,4)
  assert.deepEqual(stakeIds(split),[])
  rejects(split,stake,{type:'stake',id:3})
  const reduced=act(split,{type:'unstake',id:2})
  assert.equal(reduced.tiles[2].level,3)
  assert.equal(reduced.players[0].balance,split.players[0].balance+36)
  rejects(reduced,stake)
  invariant(reduced)
})

test('purchases, four nodes, validator hub, sale and active sets', () => {
  let s = buySecond()
  assert.equal(s.players[0].balance, 910)
  assert.equal(s.bank, 90)
  assert.equal(availableBank(s), 18)
  assert.equal(sellValue(s,2), 72)
  assert.equal(rent(s,2), 54)
  assert.deepEqual(ownershipMasks(s).seats, [4,0])
  rejects(s, { type:'unstake', id:2 }, { type:'sell', id:'2' }, { type:'stake', id:1 })
  s = completeSet(s)
  assert.equal(stakeCost(s,2), 45)
  s = act(s, { type:'stake', id:2 })
  assert.equal(sellValue(s,2),108)
  invariant(s)
  s = act(s, { type:'stake', id:2 })
  assert.equal(sellValue(s,2),144)
  assert.equal(rent(s,2),144)
  const add = {type:'stake',id:2}
  s=act(s,add,add)
  assert.equal(s.tiles[2].level,4)
  assert.equal(rent(s,2),198)
  s=act(s,add)
  assert.equal(s.tiles[2].level,5)
  assert.equal(rent(s,2),261)
  assert.equal(totalStaked(s,2),225)
  assert.equal(sellValue(s,2),252)
  assert.equal(availableBank(s),36)
  assert.equal(stakeCost(s,2),0)
  rejects(s,add)
  s = act(s,{type:'unstake',id:2})
  assert.equal(rent(s,2),198)
  assert.equal(s.tiles[2].level,4)
  s = act(s,{type:'sell',id:2})
  assert.equal(s.players[0].balance,847)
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
  s = act(s,{ type:'sell', id:1 })
  assert.equal(rent(s,2),45)
  invariant(s)
})

test('stake principal stays reserved and the bank releases one stake at a time', () => {
  const start = completeSet(buySecond())
  const stake = { type:'stake', id:2 }
  const release = { type:'unstake', id:2 }
  assert.equal(totalStaked(start,2),0)
  assert.equal(unstakeValue(start,2),0)
  rejects(start,release,{...stake,amount:1})
  let s = act(start,stake)
  assert.equal(totalStaked(s,2),45)
  assert.equal(unstakeValue(s,2),36)
  assert.equal(s.players[0].balance,775)
  assert.equal(availableBank(s),36)
  assert.equal(rent(s,2),117)
  s = act(s,stake)
  assert.equal(totalStaked(s,2),90)
  assert.equal(availableBank(s),36)
  assert.equal(rent(s,2),144)
  rejects(s,{...release,amount:45})
  const sold = act(s,{type:'sell',id:2})
  assert.equal(sold.players[0].balance,874)
  assert.equal(totalStaked(sold,2),0)
  invariant(sold)
  s=act(s,release)
  assert.equal(totalStaked(s,2),45)
  assert.equal(rent(s,2),117)
  assert.equal(s.players[0].balance,766)
  assert.equal(availableBank(s),45)
  s=act(s,release)
  assert.equal(totalStaked(s,2),0)
  assert.equal(availableBank(s),54)
  assert.equal(s.players[0].balance,802)
  rejects(s,release)
  assert.equal(act(s,{type:'sell',id:2}).players[0].balance,sold.players[0].balance)
  invariant(s)
})

test('stakes transfer with ownership and pay out once during automatic liquidation', () => {
  const stake = {type:'stake',id:2}
  const owned = act(completeSet(act(init(2,1),[1,1],'buy')),stake,stake)
  const traded = act(owned,{type:'offer',id:2,to:1,price:150},'accept')
  assert.equal(traded.tiles[2].owner,1)
  assert.equal(totalStaked(traded,2),90)
  assert.equal(rent(traded,2),108)
  rejects(traded,{type:'unstake',id:2})
  const last=act(traded,'end')
  rejects(last,stake)
  const released=act(last,{type:'unstake',id:2})
  assert.equal(released.players[1].balance,886)
  for (const s of [last,released]) {
    const over=act(s,[5,5],'end')
    assert.equal(over.phase,'over')
    assert.equal(over.players[1].balance,994)
    assert.equal(over.bank,54)
    assert.equal(totalStaked(over,2),0)
    invariant(over)
  }
})

test('bots weigh future rent against unrecoverable stake costs', () => {
  const early=act(init(4,32),[1,1],'buy')
  assert.notEqual(botAction(early).type,'stake')
  assert.deepEqual(botAction(completeSet(early)),{type:'stake',id:3})
  const last=completeSet(act(init(2,1),[5,5],'end',[1,1],'buy'))
  assert.deepEqual(stakeIds(last),[1,2,3])
  assert.deepEqual(botAction(last),{type:'end'})
  // Releasing a BTC stake can finance the fourth exchange and raise rent
  // across the set. Preserve the bot's emergency credit reserve as well.
  const buy=act(init(2,32),[2,3])
  buy.players[0].balance=170
  buy.bank=830
  for (const id of [15,19,35]) buy.tiles[id]={owner:0,basis:90,level:0,shares:null}
  buy.tiles[39]={owner:0,basis:340,level:1,shares:null}
  invariant(buy)
  const release=botAction(buy)
  assert.deepEqual(release,{type:'unstake',id:39})
  assert.deepEqual(botAction(act(buy,release)),{type:'buy'})
  buy.players[0].balance=100
  buy.bank=900
  assert.deepEqual(botAction(buy),{type:'auction'})
})

test('all 33 assets support purchases and sales with unsigned 40-bit masks', () => {
  const properties = BOARD.filter(isAsset)
  const bankMask = 2**40 - 1 - [0,4,10,14,20,30,36].reduce((n,i) => n+2**i,0)
  assert.equal(properties.length,33)
  assert.equal(ownershipMasks(init()).bank,bankMask)
  for (const t of properties) {
    let s=init()
    s.players[0].position = (t.id+BOARD.length-2)%BOARD.length
    s = act(s,[1,1],'buy')
    const bit = 2 ** t.id
    assert.equal(ownershipMasks(s).seats[0],bit)
    assert.equal(ownershipMasks(s).bank,bankMask-bit)
    rejects(s,{type:'stake',id:t.id})
    if (t.kind === 'property') {
      const group = BOARD.filter(p=>p.group===t.group).map(p=>p.id)
      const full = completeSet(s,t.id)
      assert.deepEqual(stakeIds(full),group)
      const built = act(full,{type:'stake',id:t.id})
      invariant(built)
      assert.equal(built.tiles[t.id].level,1)
      const sold = act(built,{type:'sell',id:t.id})
      assert.deepEqual(stakeIds(sold),[])
      invariant(sold)
    } else {
      assert.equal(stakeCost(s,t.id),0)
    }
    invariant(s)
    s = act(s,{type:'sell',id:t.id})
    assert.equal(ownershipMasks(s).bank,bankMask)
    invariant(s)
  }
})

test('exchanges and mining pools support auctions and transfers', () => {
  for (const id of [5,6,15,19,34,35]) {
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
    const sale = act(bought,{type:'offer',id,to:1,price:100},'accept')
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
  for (const [i,id] of [5,15,19,35].entries()) {
    const t=BOARD[id]
    assert.equal(t.kind,'exchange')
    assert.equal(t.price,180)
    assert.deepEqual(t.fees,[20,45,80,125])
    assert.ok(Object.isFrozen(t.fees))
    purchase(id)
    visit(s,5,[2,2],t.fees[i])
  }
  const fewer=act(s,{type:'sell',id:19})
  visit(fewer,5,[2,2],80)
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
  const onePool=act(s,{type:'sell',id:6})
  visit(onePool,34,[6,6],36)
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
  assert.equal(gas.card.title,'Gas Fee')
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
  const paid = act(bailed,[5,5])
  assert.equal(paid.players[0].position,20)
  assert.equal(paid.players[0].balance,975)
  assert.equal(paid.bank,60)
  assert.equal(paid.phase,'end')
  const cross = buySecond()
  cross.players[1].position = 38
  const next = act(cross, 'end', [1,1])
  assert.equal(next.players[1].balance,1018)
  assert.ok(next.log.some(x=>x.includes('mined a block')))
  assert.equal(availableBank(next),0)
  invariant(next)
  const grant = init()
  grant.players[1].balance -= 100
  grant.bank = 100
  grant.dice = [3,1]
  const etf = act(grant,[1,3])
  assert.equal(etf.card.title,'Spot Bitcoin ETFs')
  assert.equal(etf.players[0].balance,1060)
  invariant(etf)
})

test('each history deck draws its nine signed cards uniformly on each corresponding space', () => {
  assert.deepEqual([4,14,36].map(i=>HISTORICAL_BOARD[i].name),['Chance','Community','Chance'])
  assert.equal(new Set([...HISTORICAL_BOARD[4].cards,...HISTORICAL_BOARD[14].cards].map(c=>c.title)).size,18)
  for (const space of HISTORICAL_BOARD.filter(t=>t.kind==='event')) {
    const titles = space.cards.map(c=>c.title)
    assert.equal(titles.length,9)
    assert.ok(space.cards.every(c=>c.year>=2009 && c.year<=2025 && c.fact.length>35 && Object.isFrozen(c)))
    const frequency = new Map()
    for (let a=1; a<=6; a++) for (let b=1; b<=6; b++) {
      const s = init(4)
      s.players[0].position=space.id-4
      s.players[1].balance-=100
      s.bank=100
      s.dice = [a,b]
      const after = act(s,[1,3])
      const {title,rocket}=after.card
      assert.equal(after.card.space,space.id)
      assert.equal(space.cards[after.card.index].title,title)
      assert.equal(rocket,title==='Rocket to the Moon')
      frequency.set(title,1+(frequency.get(title)||0))
      assert.deepEqual(act(s,[1,3]),after)
      if (title==='Rocket to the Moon') {
        assert.equal(rocket,true)
        assert.deepEqual(after.players[0],{...s.players[0],position:20})
        assert.equal(after.phase,'end')
        assert.equal(after.bank,100)
        assert.deepEqual(after.tiles,s.tiles)
      }
      invariant(after)
    }
    assert.deepEqual(titles.map(t=>frequency.get(t)),titles.map(()=>4))
  }
  assert.equal(act(init(),[1,3]).players[0].position,20)
  // Crossing 0 while rolling to Chance still pays. The flight earns no
  // second payout and the next turn starts at the safe destination.
  const wrap=init()
  wrap.players[0].position=39
  wrap.players[1].balance=900
  wrap.bank=100
  wrap.dice=[2,3]
  const landed=act(wrap,[2,3])
  assert.equal(landed.card.rocket,true)
  assert.equal(landed.players[0].position,20)
  assert.equal(landed.players[0].balance,1045)
  assert.equal(landed.bank,55)
  assert.equal(act(landed,'end',[1,1],'buy','end',[1,1]).players[0].position,22)
  rejects(init(), {type:'roll', dice:[1,3], rocket:true})
})

function trigger(s, space, title) {
  const state = structuredClone(s)
  state.players[state.turn].position = space - 4
  for (let a=1; a<=6; a++) for (let b=1; b<=6; b++) {
    state.dice = [a,b]
    const drawn = act(state, [1,3])
    if (drawn.card.title === title) {
      invariant(drawn)
      return drawn
    }
  }
  assert.fail('Missing card ' + title)
}

test('historical draws move credits, reward stake levels and preserve the pot', () => {
  const s = createIpoGame(seats,12)
  const outcomes = {
    'Double Spend':-55, 'Gas Fee':-35, 'Market Crash':-50, 'Deregulation':54,
    'Capital Gains':-40, 'Legal Tender':36, 'Spot Bitcoin ETFs':54,
    'Block Found':50, 'Account Phished':-75, 'Staking Rewards':54,
    'UNI Airdrop':54, 'Bitcoin Faucet':-15, 'DAO Recovery':45,
    'Lost Hard Drive':-50, 'Bitcoin Pizza Day':-30, 'Gitcoin Grants':36,
  }
  for (const space of [4,14]) for (const card of HISTORICAL_BOARD[space].cards) {
    const drawn = trigger(s,space,card.title)
    if (card.effect==='lock') {
      assert.equal(drawn.players[0].locked,true)
      assert.equal(drawn.players[0].position,10)
    } else if (card.effect==='moon') assert.equal(drawn.players[0].position,20)
    else assert.equal(drawn.players[0].balance-595,outcomes[card.title],card.title)
  }
  s.players[3].balance-=200
  s.bank+=200
  assert.equal(trigger(s,14,'Staking Rewards').players[0].balance,595+20+3*15)
  const hub = act(s,...Array(4).fill({type:'stake',id:2}))
  assert.equal(trigger(hub,14,'Staking Rewards').players[0].balance,hub.players[0].balance+20+7*15)
})

test('Block Found pays from surplus first, then shares the gap in turn order without selling property', () => {
  const found = trigger(init(4),14,'Block Found')
  assert.deepEqual(found.players.map(p=>p.balance),[1050,983,983,984])
  const empty = init(3)
  empty.players[1].balance=0
  empty.players[2].balance=2000
  assert.deepEqual(trigger(empty,14,'Block Found').players.map(p=>p.balance),[1050,0,1950])
  const partial = buySecond()
  partial.phase='roll'
  const drawn = trigger(partial,14,'Block Found')
  assert.deepEqual(drawn.players.map(p=>p.balance),[960,968])
  assert.equal(availableBank(drawn),0)
  assert.deepEqual(drawn.tiles,partial.tiles)
})

test('cash shortages sell outright assets before a partial rent payment', () => {
  const s = act(completeSet(buySecond()),{ type:'stake',id:2 }, { type:'stake',id:2 }, 'end')
  s.tiles[7] = { owner:1, basis:BOARD[7].price, shares:null, level:0 }
  s.bank += 999
  s.players[1].balance = 1
  const after = act(s,[1,1])
  assert.equal(after.players[1].balance,0)
  assert.equal(after.tiles[7].owner,-1)
  assert.ok(after.log.some(x => x.includes('sold '+BOARD[7].name)))
  invariant(after)
  const last = init()
  last.players[0].balance=1
  last.players[1].balance=0
  last.bank=1999
  last.dice=[2,1]
  const fee = act(last,[1,3])
  assert.equal(fee.card.title,'Gas Fee')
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
  // Include a built color in a second set of runs so random choices exercise
  // unstaking even when no player assembles a full color in a standard game.
  for (const start of [init,preset]) for (const rounds of [1,8,12,32])
  for (const size of [2,3,4]) for (let trial=0; trial<6; trial++) {
    let s = start(size,rounds)
    let count = 0, rolls = 0
    while (s.phase !== 'over') {
      invariant(s)
      const choices = legalActions(s)
      for (const a of choices) if (a.type==='stake') {
        const group = BOARD.filter(t=>t.group===BOARD[a.id].group)
        assert.equal(group.length,3)
        assert.ok(group.every(t=>sharesOf(s,t.id,s.actor)===100))
      }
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
    'stake','unstake','sell','bail']) assert.ok(seen.has(type),type)
})

test('bid cap, permanent passes and management cap keep all games below 10,000 receipts', () => {
  // At most 8 portfolio intents and 8 replies, bail, roll, asset auction,
  // end, plus both auctions with 20 bids and at most one pass per seat.
  assert.equal(BID_LIMIT,20)
  assert.ok(4 * 32 * (16+4+2*(BID_LIMIT+4))+2 <= 10000)
  let s=act(createIpoGame(seats),{type:'ipo',id:1,shares:20,price:1})
  for (let i=0;i<BID_LIMIT;i++) {
    assert.equal(s.phase,'auction')
    assert.equal(s.auction.bids,i)
    assert.notEqual(s.actor,0)
    s=act(s,{type:'bid',amount:minBid(s)})
  }
  assert.equal(s.phase,'roll')
  assert.equal(s.actor,0)
  invariant(s)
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

const preset = (count=2, rounds=12) => createIpoGame(seats.slice(0,count),rounds)
const ipo = (id=2, shares=35, price=20) => ({type:'ipo',id,shares,price})
const bid = amount => ({type:'bid',amount})
const listed = (rounds=12) => act(preset(2,rounds),ipo(),bid(20))

test('the IPO tutorial charges full price for the first set and requires a node on each', () => {
  const s=preset(4)
  assert.equal(s.bank,405)
  assert.equal(availableBank(s),54)
  assert.equal(s.round,1)
  assert.equal(s.actor,0)
  assert.equal(s.phase,'roll')
  assert.deepEqual(s.players.map(p=>p.balance),[595,1000,1000,1000])
  assert.deepEqual(legalActions(s).filter(a=>a.type==='ipo').map(a=>a.id),[1,2,3])
  for (const id of [1,2,3]) {
    assert.equal(s.tiles[id].level,1)
    assert.equal(sharesOf(s,id,0),100)
    assert.equal(sharesOf(s,id,2),0)
    assert.ok(canIPO(s,id,0))
    assert.ok(!canIPO(s,id,1))
  }
  assert.equal(sharesOf(s,7,0),0)
  assert.equal(sharesOf(s,7,-1),0)
  rejects(s,ipo(5),ipo(7),ipo(1,0),ipo(1,100),ipo(1,1.5),ipo(1,1,0),ipo(1,1,3.5),ipo(1,1,4001))
  rejects(act(s,{type:'unstake',id:3}),ipo(1))
  rejects(act(s,{type:'sell',id:3}),ipo(1))
  rejects(init(),ipo())
  invariant(s)
})

test('a competitive IPO issues exactly once, pays the issuer, and restores the previous phase', () => {
  const s=preset(3)
  const opened=act(s,ipo(2,70,57))
  assert.equal(opened.actor,1)
  assert.equal(opened.auction.seller,0)
  assert.equal(opened.auction.kind,'ipo')
  assert.equal(opened.auction.shares,70)
  assert.equal(minBid(opened),57)
  rejects(opened,bid(56),bid(1001),ipo())
  const raised=act(opened,bid(57),bid(65))
  assert.equal(raised.actor,1)
  const done=act(raised,'pass')
  assert.equal(done.bank,s.bank)
  assert.equal(done.phase,'roll')
  assert.equal(done.actor,0)
  assert.deepEqual(done.tiles[2].shares,[30,0,70])
  assert.deepEqual(done.players.map(p=>p.balance),[660,1000,935])
  assert.equal(done.tiles[2].owner,0)
  rejects(done,ipo(1),ipo(2),{type:'unstake',id:2},{type:'sell',id:2},{type:'offer',id:2,to:1,price:15})
  assert.deepEqual(stakeIds(done),[])
  rejects(done,{type:'stake',id:2},{type:'stake',id:1})
  const next=act(done,[5,5],'end',[5,5],'end',[5,5],'end')
  assert.equal(next.tiles[2].level,1)
  assert.equal(next.round,2)
  assert.ok(canIPO(next,1,0))
  assert.ok(canIPO(next,3,0))
  rejects(next,ipo(2))
  const launch=act(next,[2,3],ipo(3,1,5),bid(5),'pass')
  assert.equal(launch.phase,'buy')
  assert.equal(launch.actor,0)
  assert.deepEqual(launch.tiles[3].shares,[99,1,0])
  invariant(launch)
})

test('failed IPO locks out repeat auctions that turn and never strands a seller', () => {
  const s=preset(3)
  for (const done of [act(s,ipo(),'pass','pass'),act(s,ipo(2,99,1500))]) {
    assert.equal(done.phase,'roll')
    assert.equal(done.ipoUsed,true)
    assert.equal(done.auction,null)
    assert.equal(done.tiles[2].shares,null)
    assert.deepEqual(done.players,s.players)
    rejects(done,ipo(2),ipo(3))
    invariant(done)
  }
  const end=act(s,[5,5],ipo(2,1,1),bid(1),'pass')
  assert.equal(end.phase,'end')
  assert.equal(end.actor,0)
  assert.deepEqual(end.tiles[2].shares,[99,1,0])
})

test('bidirectional share trades keep the operator until it sells out and break ties by seat', () => {
  let s=act(preset(3),ipo(2,50,25),bid(25),'pass')
  const sale={type:'sellShares',id:2,to:2,shares:50,price:100}
  rejects(s,{...sale,shares:51},{...sale,shares:0},{...sale,shares:1.2},{...sale,to:0},{...sale,to:3},
    {...sale,id:3},{...sale,price:1001},{...sale,price:0},{...sale,type:'buyShares'})
  const offered=act(s,sale)
  assert.equal(offered.offer.type,'sellShares')
  assert.equal(offered.offer.from,0)
  assert.equal(offered.actor,2)
  assert.deepEqual(act(offered,'decline').tiles,s.tiles)
  s=act(offered,'accept')
  assert.deepEqual(s.tiles[2].shares,[0,50,50])
  assert.equal(s.tiles[2].owner,1)
  assert.equal(s.players[2].balance,900)
  rejects(s,{type:'stake',id:2})
  const ask={type:'buyShares',id:2,to:1,shares:10,price:12}
  rejects(s,{...ask,shares:51},{...ask,price:721})
  s=act(s,ask,'accept')
  assert.deepEqual(s.tiles[2].shares,[10,40,50])
  assert.equal(s.tiles[2].owner,1)
  assert.equal(s.players[0].balance,708)
  assert.equal(s.players[1].balance,987)
  s=act(s,{...ask,shares:40},'accept')
  assert.equal(s.tiles[2].owner,0)
  assert.deepEqual(s.tiles[2].shares,[50,0,50])
  invariant(s)
})

test('one outside share blocks all new nodes until buyback, but not sibling withdrawals', () => {
  const listedOne=act(preset(),ipo(2,1,10),bid(10))
  assert.equal(listedOne.tiles[2].owner,0)
  assert.equal(sharesOf(listedOne,2,0),99)
  assert.deepEqual(stakeIds(listedOne),[])
  for(const id of [1,2,3]) rejects(listedOne,{type:'stake',id})
  rejects(listedOne,{type:'unstake',id:2})
  const released=act(listedOne,{type:'unstake',id:3})
  assert.equal(released.tiles[3].level,0)
  const whole=act(released,{type:'buyShares',id:2,to:1,shares:1,price:10},'accept')
  assert.deepEqual(stakeIds(whole),[1,2,3])
  const built=act(whole,{type:'stake',id:3},{type:'stake',id:2})
  assert.equal(built.tiles[3].level,1)
  assert.equal(built.tiles[2].level,2)
  invariant(built)
})

test('full buyback enables unstaking and whole sale without issuing a second time', () => {
  const back={type:'buyShares',id:2,to:1,shares:35,price:80}
  const closed=act(listed(),back,'accept')
  assert.deepEqual(closed.tiles[2].shares,[100,0])
  assert.equal(unstakeValue(closed,2),36)
  assert.equal(act(closed,{type:'unstake',id:2}).tiles[2].level,0)
  const transferred=act(closed,{type:'offer',id:2,to:1,price:10},'accept')
  assert.equal(transferred.tiles[2].owner,1)
  assert.equal(transferred.tiles[2].level,1)
  assert.deepEqual(transferred.tiles[2].shares,[0,100])
  const sold=act(closed,{type:'sell',id:2})
  assert.deepEqual(sold.tiles[2].shares,[0,0])
  const bought=act(sold,[1,1],'buy',{type:'stake',id:2},'end',[5,5],'end')
  assert.deepEqual(bought.tiles[2].shares,[100,0])
  rejects(bought,ipo(2))
  invariant(bought)
})

test('shareholder visits net their own dividend and liquidation splits each holding once', () => {
  const s=listed(1)
  assert.equal(rent(s,2),117)
  assert.deepEqual(splitShares(s,2,117),[76,41])
  assert.deepEqual(splitShares(s,2,108),[70,38])
  const operator=act(s,[1,1])
  assert.deepEqual(operator.players.map(p=>p.balance),[574,1021])
  const shareholder=act(operator,'end',[1,1])
  assert.deepEqual(shareholder.players.map(p=>p.balance),[650,945])
  const over=act(shareholder,'end')
  assert.deepEqual(over.players.map(p=>p.balance),[936,983])
  assert.equal(over.bank,81)
  assert.equal(over.winner,1)
  invariant(over)
  const tied=act(preset(),ipo(2,50,35),bid(35))
  assert.deepEqual(splitShares(tied,2,1),[1,0])
  assert.deepEqual(splitShares(tied,2,3),[2,1])
  for (let credits=0;credits<=1500;credits++) {
    const values=splitShares(s,2,credits)
    assert.equal(values[0]+values[1],credits)
    assert.ok(Math.abs(values[1]-credits*.35)<1)
  }
})

test('emergency sale never liquidates a shared asset or sells to fund a self-dividend', () => {
  const s=listed()
  s.players[1].balance+=s.players[0].balance-41
  s.players[0].balance=41
  const net=act(s,[1,1])
  assert.equal(net.players[0].balance,0)
  assert.equal(net.tiles[1].owner,0)
  assert.equal(net.tiles[3].owner,0)
  const poor=act(s,[5,5],'end')
  poor.players[0].balance+=poor.players[1].balance-3
  poor.players[1].balance=3
  const short=act(poor,[1,1])
  assert.equal(short.players[1].balance,0)
  assert.deepEqual(short.tiles[2].shares,[65,35])
  invariant(short)
})

test('bots bid at IPO, evaluate both sides of a trade, and sell back shares for a fair price', () => {
  const opening=act(preset(3),ipo(2,35,10))
  assert.equal(botAction(opening).type,'bid')
  const high=act(preset(3),ipo(2,1,950))
  assert.equal(botAction(high).type,'pass')
  const s=listed()
  for (const [type,price,expected] of [['buyShares',300,'accept'],['buyShares',1,'decline'],
    ['sellShares',1,'accept'],['sellShares',800,'decline']]) {
    const proposed=act(s,{type,id:2,to:1,shares:35,price})
    assert.equal(botAction(proposed).type,expected)
  }
  const issuer=act(preset(3),[5,5])
  assert.equal(botAction(issuer).type,'ipo')
})
