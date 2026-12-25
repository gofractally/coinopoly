import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyAction,createGame,legalActions} from '../src/engine.js'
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
    assert.match(data.rules,/Win by being last/)
    assert.deepEqual(data.shares[1],[75,25])
    return '{"index":1}'
  }}))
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
