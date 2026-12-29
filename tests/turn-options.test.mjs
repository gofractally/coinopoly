import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createIpoGame, applyAction, stakeCost, rent, marketQuote, MARKET_INTERVAL } from '../src/engine.js'
import { rollsOnEnd, turnOptions, turnActivity } from '../src/turn-options.js'

function turn() {
  let game=createIpoGame(['Rhea','Orion'],0,{openingRoll:true,liveMarket:true})
  for (const dice of [[6,5],[2,1],[1,3]]) game=applyAction(game,{type:'roll',dice})
  assert.equal(game.phase,'end')
  return game
}

test('end-of-turn shortcuts respect active options and the management limit',()=>{
  const p=turn()
  const options=turnOptions(p)
  assert.deepEqual(options.building.map(a=>a.id),[1,2,3])
  assert.equal(options.trade,true)
  assert.equal(options.ipo,true)
  assert.equal(options.marketLabel,'Buy / sell')
  p.tiles[5].owner=1
  const q=turnOptions(p)
  assert.equal(q.marketLabel,'Buy / sell')
  assert.deepEqual(q.market.filter(a=>a.type==='makeOffer'),[{id:5,type:'makeOffer'}])
  p.tiles[5].mortgaged=true
  assert.ok(!turnOptions(p).market.some(a=>a.id===5))
  p.managed=8
  const capped=turnOptions(p)
  assert.equal(capped.trade || capped.ipo,false)
  assert.deepEqual(capped.market,[1,2,3].flatMap(id=>
    [{id,type:'buyMarket'},{id,type:'sellMarket'}]))
  assert.deepEqual(capped.building,[])
})

test('market shortcuts for an operator warn before selling control',()=>{
  const p=turn()
  const options=turnOptions(p)
  assert.ok(options.market.some(a=>a.id===2 && a.type==='buyMarket'))
  assert.ok(options.market.some(a=>a.id===2 && a.type==='sellMarket'))
  assert.equal(stakeCost(p,2),45)
  const state=applyAction(p,{...marketQuote(p,0,'sellMarket',2,3),seat:0,at:100})
  assert.equal(turnOptions(state).building.some(a=>a.stake),false)
  const bought=applyAction(state,{...marketQuote(state,0,'buyMarket',2,3),seat:0,at:100+MARKET_INTERVAL})
  assert.equal(turnOptions(bought).building.filter(a=>a.stake).length,3)
  assert.equal(rent(applyAction(bought,{type:'stake',id:2}),2)-rent(bought,2),27)
})

test('waiting status has a fixed vocabulary',()=>{
  assert.equal(turnActivity('trade'),'Preparing a trade')
  assert.equal(turnActivity('stake'),'Managing stakes')
  for(const kind of ['','constructor','__proto__','buy 99 BTC']) assert.equal(turnActivity(kind),'Finishing turn')
})

test('doubles combine end and roll only when there is no pre-roll choice',()=>{
  for (const historical of [false,true]) {
    let s=createIpoGame(['Rhea','Orion'],0,{openingRoll:true,historical,liveMarket:!historical})
    for (const dice of [[6,5],[2,1],[1,1]]) s=applyAction(s,{type:'roll',dice})
    assert.equal(s.phase,'end')
    assert.equal(s.doubles,1)
    assert.equal(rollsOnEnd(s),!historical)
    const next=applyAction(s,{type:'end'})
    assert.equal(next.actor,0)
    assert.equal(next.phase,'roll')
    assert.equal(turnOptions(next).trade,historical)
    assert.equal(rollsOnEnd(next),false)
    if (!historical) {
      assert.ok(turnOptions(next).market.some(a=>a.type==='buyMarket'))
      assert.equal(rollsOnEnd({...s,doubles:2}),true)
    }
  }
  assert.equal(rollsOnEnd(turn()),false)
})
