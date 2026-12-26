import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyAction,boardFor,createGame,legalActions} from '../src/engine.js'
import {botHistory} from '../src/bot-history.js'
import {strategyFromClient} from '../src/ai-client.js'
import {learnedBot} from '../src/learned.js'
import {selectBot} from '../src/strategy.js'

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
    for(const tile of boardFor(state).filter(t=>t.kind==='property')) {
      Object.assign(state.tiles[tile.id],{owner:0,basis:tile.price/2,shares:[25,25,25,25]})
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
        } else {
          assert(!Object.hasOwn(data,'route'))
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
