import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyAction,boardFor,createGame,createIpoGame,legalActions,marketCost,marketProceeds} from '../src/engine.js'
import {botHistory} from '../src/bot-history.js'
import {strategyFromClient} from '../src/ai-client.js'
import {learnedBot} from '../src/learned.js'
import {selectBot} from '../src/strategy.js'

function practice() {
  let state=createIpoGame(['Private owner','Private visitor'],0,{openingRoll:true})
  for(const dice of [[6,5],[1,2]]) state=applyAction(state,{type:'roll',dice})
  // Even a developed table now starts with a forced roll. Visit Cold
  // Storage without being locked, then manage the holdings before ending.
  assert.deepEqual(legalActions(state),[{type:'roll'}])
  return applyAction(state,{type:'roll',dice:[4,6]})
}

test('both advisors see two-way pool quotes indexed to the same legal moves without names',async()=>{
  const state=practice(), moves=legalActions(state)
  const quotes=moves.flatMap(({type,id,shares},index)=>{
    if(type==='buyMarket') return [[index,marketCost(state,id,shares)]]
    if(type==='sellMarket') return [[index,marketProceeds(state,id,shares)]]
    return []
  })
  assert.equal(quotes.length,6)
  assert.deepEqual(moves.filter(move=>move.type==='ipo').map(move=>move.id),[1,2,3])
  for(const home of [true,false]) {
    const advisor=strategyFromClient({query(text){
      assert(!text.includes('Private'))
      const data=JSON.parse(text)
      assert.match(data.rules,/IPO for 80 shares.*20.*constant-product/)
      assert.match(data.rules,/20%.*pool cash permanently/)
      assert.match(data.rules,/80 shares in EACH/)
      assert.match(data.rules,/Roll first.*7s idle/)
      assert.match(data.rules,/ICO \(action ipo\).*once per turn.*all held shares.*No stake needed/)
      assert.equal(data.ipoUsed,false)
      assert.doesNotMatch(data.rules,/1\.\.99|unlisted member|own 100%|before rolling/)
      assert.deepEqual(data.pools[2],[20,31.5])
      assert.deepEqual(data.quotes,quotes)
      const decoded=home ? data.moves : data.moves.map(([code,...values])=>{
        const [type,...keys]=data.moveTypes[code]
        return {type,...Object.fromEntries(keys.map((key,i)=>[key,values[i]]))}
      })
      assert.deepEqual(decoded,moves)
      return JSON.stringify({index:quotes[0][0]})
    }},{home})
    assert.equal(await advisor.choose({state,moves}),quotes[0][0])
  }
  const bought=applyAction(state,{type:'buyMarket',id:2,shares:5})
  const sold=applyAction(bought,{type:'sellMarket',id:2,shares:5})
  assert.match(botHistory(sold),/buyMarket2x5 sellMarket2x5/)
})

test('offline policy respects the 80-share build threshold when trading with the pool',()=>{
  const state=practice()
  const choose=(s,id)=>{
    const options=legalActions(s).filter(move=>move.type==='end'||(move.type.endsWith('Market')&&move.id===id))
    return options[learnedBot.choose({state:s,moves:options})]
  }
  // Public snapshot at the start of a new turn, after a prior sale.
  const short=applyAction(state,{type:'sellMarket',id:2,shares:1})
  short.managed=0
  assert.deepEqual(choose(short,2),{type:'buyMarket',id:2,shares:1})
  assert.equal(choose(applyAction(short,choose(short,2)),2).type,'end')
  // Keep the essential 80 even when short on cash, but sell a spare share.
  const spare=applyAction(state,{type:'buyMarket',id:2,shares:1})
  spare.managed=0
  for(const s of [state,spare]){
    s.players[1].balance+=s.players[0].balance-50
    s.players[0].balance=50
  }
  assert.equal(choose(state,2).type,'end')
  assert.deepEqual(choose(spare,2),{type:'sellMarket',id:2,shares:1})
})

test('public history includes IPOs, lots and multi-asset counters, even after a cloned handoff', async()=>{
  let s=createGame(['Private sender','Private receiver'],0)
  for(const [i,cost] of [[1,80],[2,90],[3,100]]) {
    Object.assign(s.tiles[i],{owner:0,basis:cost,level:1})
    s.players[0].balance-=cost*1.5
    s.bank+=cost*1.5
  }
  const step=a=>{s=applyAction(s,a)}
  step({type:'ipo',id:1,shares:25,price:18})
  step({type:'bid',amount:18})
  step({type:'trade',to:1,give:[2],take:[],giveCash:11,takeCash:12,takeShares:[{id:1,shares:8}],giveShares:[]})
  step({type:'counter',to:0,give:[],take:[3],giveCash:20,takeCash:1,giveShares:[{id:1,shares:3}],takeShares:[]})
  assert.match(botHistory(s),/ipo1x25@18.*trade>1.*counter>0/)
  await selectBot(s,()=>assert.fail('unexpected fallback'),strategyFromClient({query(text){
    assert(!text.includes('Private'))
    const data=JSON.parse(text)
    assert.equal(data.history,botHistory(s))
    assert.match(data.rules,/last seat in play/)
    assert.deepEqual(data.shares[1],[75,25])
    return '{"index":1}'
  }},{home:true}))
  assert(legalActions(s)[learnedBot.choose({state:s,moves:legalActions(s),history:botHistory(s)})])
})
test('trained policy keeps scoring through a long elimination game and handles inactive seats',()=>{
  const s=createGame(['Zero','One','Two'],0)
  s.round=120
  s.players[2].out='bankrupt'
  const b=applyAction(s,{type:'roll',dice:[2,5]})
  const moves=legalActions(b)
  assert(['buy','auction'].includes(moves[learnedBot.choose({state:b,moves})].type))
})

test('a circuit and a restored earlier game can share one advisor without mixing their maps', async()=>{
  for(const modern of [true,false,true]) {
    let state=createGame(['Private A','Private B','Private C','Private D'],0,{openingRoll:true})
    if(!modern) delete state.route
    for(let i=0;i<4;i++) state=applyAction(state,{type:'roll',dice:[6-i,6]})
    state=applyAction(state,{type:'roll',dice:[4,6]})
    for(const tile of boardFor(state).filter(t=>t.kind==='property')) {
      const market=modern ? {pool:tile.price/2,shares:[20,20,20,20]} : {shares:[25,25,25,25]}
      Object.assign(state.tiles[tile.id],{owner:0,basis:tile.price/2,...market})
      state.bank+=tile.price/2
    }
    const cash=4000-state.bank
    state.players.forEach((p,i)=>{p.balance=Math.floor(cash/4)+Number(i<cash%4)})
    const moves=legalActions(state)
    assert(moves.length>100)
    assert(moves[learnedBot.choose({state,moves})])
    for(const home of [false,true]) {
      const strategy=strategyFromClient({query(text){
        const data=JSON.parse(text)
        assert(!text.includes('Private'))
        if(!home)assert(text.length<=8192)
        if(modern) {
          assert.equal(data.route[25],19)
          assert.match(data.rules,/complete pair or trio/)
          assert.equal(data.quotes.length,44)
          assert.equal(Object.keys(data.pools).length,22)
        } else {
          assert(!Object.hasOwn(data,'route'))
          assert(!Object.hasOwn(data,'pools'))
          assert(!Object.hasOwn(data,'quotes'))
          if(home)assert.match(data.rules,/triplets starting/)
        }
        if(home)assert.equal(data.assets.length,modern?28:33)
        return '{"index":0}'
      }},{home})
      assert.equal(await strategy.choose({state,moves}),0)
    }
  }
})

test('ordered 2-4 seat games use the enhanced rulebook, full history and legal offline choices',async()=>{
  for (const count of [2,3,4]) {
    let s=createGame(['Private A','Private B','Private C','Private D'].slice(0,count),0,{openingRoll:true})
    const step=a=>{s=applyAction(s,a)}
    for(let i=0;i<count;i++) {
      const moves=legalActions(s)
      assert.equal(s.phase,'order')
      assert.equal(moves[learnedBot.choose({state:s,moves})].type,'roll')
      step({type:'roll',dice:[i+1,2]})
    }
    assert.equal(s.actor,count-1)
    // Slot two is a Community draw. Six still lands on a network.
    step({type:'roll',dice:[3,3]})
    assert.equal(s.players[s.actor].position,1)
    const moves=legalActions(s),history=botHistory(s)
    const decision=learnedBot.choose({state:s,moves,history})
    assert(['auction','buy'].includes(moves[decision].type))
    const advisor=strategyFromClient({query(text){
      assert(!text.includes('Private'))
      const data=JSON.parse(text)
      assert.equal(data.doubles,1)
      assert.deepEqual(data.order,s.order)
      assert.deepEqual(data.openingRolls,s.openingRolls)
      assert.deepEqual(data.route,s.route)
      assert.equal(data.assets.length,28)
      assert.deepEqual(data.assets.filter(row=>row[3]===0),[[7,60,24,0],[9,70,28,0]])
      assert.match(data.rules,/Copper 7:60:24\/9:70:28/)
      assert.match(data.rules,/Chance \(4\/13\/36\).*Community \(8\/14\/18\)/)
      assert.match(data.rules,/Income Tax \(12\).*10%.*100.*Gas Fee \(23\).*75/)
      assert.doesNotMatch(data.rules,/triplets starting|all three networks/)
      assert.match(data.rules,/Mortgage/)
      assert.match(data.rules,/hub/)
      assert.match(data.rules,/three doubles/)
      assert.equal(data.history,history)
      return '{"index":0}'
    }},{home:true})
    assert.equal(await advisor.choose({state:s,moves,history}),0)
  }
})
