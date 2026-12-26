import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createIpoGame, applyAction, stakeCost, rent } from '../src/engine.js'
import { turnOptions, turnActivity } from '../src/turn-options.js'

function turn() {
  let game=createIpoGame(['Rhea','Orion'],0,{openingRoll:true})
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
  assert.equal(options.marketLabel,'Sell')
  p.tiles[5].owner=1
  const q=turnOptions(p)
  assert.equal(q.marketLabel,'Buy / sell')
  assert.deepEqual(q.market.filter(a=>a.type==='makeOffer'),[{id:5,type:'makeOffer'}])
  p.tiles[5].mortgaged=true
  assert.equal(turnOptions(p).marketLabel,'Sell')
  p.managed=8
  const capped=turnOptions(p)
  assert.equal(capped.trade || capped.ipo,false)
  assert.deepEqual(capped.market,[])
  assert.deepEqual(capped.building,[])
})

test('a single outside share blocks construction across the set until bought back',()=>{
  const p=turn()
  p.tiles[2].shares=[99,1]
  const before=turnOptions(p)
  assert.equal(before.building.some(a=>a.stake),false)
  assert.deepEqual(before.market.filter(a=>a.id===2).map(a=>a.type),['buyShares','sellShares'])
  const offer=applyAction(p,{type:'buyShares',to:1,id:2,shares:1,price:2})
  const bought=applyAction(offer,{type:'accept'})
  assert.equal(stakeCost(bought,2),45)
  assert.equal(turnOptions(bought).building.filter(a=>a.stake).length,3)
  const built=applyAction(bought,{type:'stake',id:2})
  assert.equal(rent(built,2)-rent(bought,2),27)
})

test('waiting status has a fixed vocabulary',()=>{
  assert.equal(turnActivity('trade'),'Preparing a trade')
  assert.equal(turnActivity('stake'),'Managing stakes')
  for(const kind of ['','constructor','__proto__','buy 99 BTC']) assert.equal(turnActivity(kind),'Finishing turn')
})
