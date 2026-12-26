import assert from 'node:assert/strict'
import test from 'node:test'
import {createIpoGame, applyAction} from '../src/engine.js'
import {fills, lastPrice, copyPrices, priceText} from '../src/share-prices.js'

function listing() {
  const start = createIpoGame(['Alice','Bob'],12,{openingRoll:true,historical:true})
  return [
    {type:'roll',dice:[6,5]}, {type:'roll',dice:[1,2]},
    {type:'ipo',id:1,shares:40,price:30}, {type:'raise',bidder:1,price:30}
  ].reduce((state,action)=>applyAction(state,action),start)
}
const deal = {type:'trade',to:1,give:[],take:[],giveCash:0,takeCash:10,giveShares:[{id:1,shares:8}]}

test('a cash offer updates only at settlement and a counter sets its own unit price',()=>{
  const first = listing()
  assert.equal(lastPrice(first,1),.75)
  const proposal = applyAction(first,deal)
  assert.equal(lastPrice(proposal,1),.75)
  assert.deepEqual(fills(proposal),[])
  const counter = applyAction(proposal,{type:'counter',to:0,give:[],take:[],giveCash:9,takeCash:0,takeShares:[{id:1,shares:8}]})
  assert.deepEqual(fills(counter),[])
  const accepted = applyAction(counter,{type:'accept'})
  assert.equal(lastPrice(accepted,1),9/8)
  assert.equal(fills(accepted)[0].initiator,1)
  assert.equal(priceText(lastPrice(accepted,1)),'1.13')
  assert.equal(lastPrice(first,1),.75)
  assert.equal(lastPrice(applyAction(proposal,{type:'accept'}),1),1.25)
})
test('a package does not invent a per-share price or add anything to the signed proof',()=>{
  const first = listing()
  const offer = applyAction(first,{...deal,give:[2]})
  const state = applyAction(offer,{type:'accept'})
  assert.equal(lastPrice(state,1),.75)
  assert.equal(fills(state).length,1)
  assert.equal(fills(state)[0].price,undefined)
  const view = structuredClone(state)
  assert.equal(lastPrice(view,1),undefined)
  copyPrices(state,view)
  assert.equal(lastPrice(view,1),.75)
  assert.deepEqual(view,state)
})
