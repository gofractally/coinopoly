import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyAction, botAction, canBuyAsset, createGame, createIpoGame, legalActions,
  marketCash, offerSeats, tradedSeats
} from '../src/engine.js'
import { practice, verifyProof } from '../src/protocol.js'

const names=['Buyer','Owner','Other']
const ask=(id,price,to=1)=>({type:'buyAsset',id,to,price})
const reply=(s,type)=>applyAction(s,{type})
function board(id,marketMode=false) {
  const game=createGame(names,5,{marketMode})
  const dice=id===5 ? [2,3] : id===6 ? [3,3] : [1,1]
  const roll={type:'roll',dice,...(marketMode ? {marketDie:1,marketCard:0} : {})}
  const owned=reply(applyAction(game,roll),'buy')
  return reply(owned,'end')
}

for (const marketMode of [false,true]) {
  test((marketMode?'Market':'Standard')+' venue request transfers the whole title only by consent',()=>{
    for (const id of [5,6]) {
      const s=board(id,marketMode)
      const price=marketMode ? 999.99 : 1000
      assert.equal(canBuyAsset(s,id,0),true)
      assert.equal(legalActions(s).some(a=>a.type==='buyAsset'),false)
      const pending=applyAction(s,ask(id,price,0))
      assert.equal(pending.actor,0)
      assert.equal(pending.offer.from,1)
      assert.equal(pending.offer.to,0)
      assert.equal(pending.managed,s.managed+1)
      assert.deepEqual(pending.players,s.players)
      assert.deepEqual(pending.tiles,s.tiles)
      assert.deepEqual(offerSeats(pending),[])
      assert.equal(botAction(pending).type,'accept')
      assert.equal(botAction(applyAction(s,ask(id,1,0))).type,'decline')
      if (marketMode) {
        assert.equal(marketCash(pending,1),.01)
        assert.equal(marketCash(pending,0),s.players[0].balance)
        const during=applyAction(pending,{type:'market',orders:[null,{seat:1,id:1,quantity:1,limit:20},null]})
        assert.equal(during.lastBatch[1].filled,false)
        assert.equal(reply(during,'accept').tiles[id].owner,1)
      }
      const declined=reply(pending,'decline')
      assert.deepEqual(declined.tiles,s.tiles)
      assert.deepEqual(declined.players,s.players)
      assert.equal(declined.actor,1)
      assert.equal(declined.phase,'roll')
      const sale=reply(pending,'accept')
      assert.equal(sale.tiles[id].owner,1)
      assert.equal(sale.tiles[id].basis,s.tiles[id].basis)
      assert.equal(sale.players[1].balance,marketMode ? .01 : 0)
      assert.equal(sale.players[0].balance,s.players[0].balance+price)
      assert.equal(sale.bank,s.bank)
      assert.deepEqual(sale.fees,s.fees)
      assert.deepEqual(tradedSeats(pending,{type:'accept'},sale),[])
      assert.equal(sale.actor,s.turn)
      assert.equal(sale.offer,null)
    }
  })
  test((marketMode?'Market':'Standard')+' rejects forged requests and unavailable sellers',()=>{
    const s=board(5,marketMode),valid=ask(5,80,0)
    for(const patch of [{id:0},{id:6},{id:'5'},{id:4.5},{to:1},{to:2},{to:-1},{to:'0'},
      {price:'100'},{price:0},{price:NaN},{price:Infinity},{price:-1},{price:1001},
      {price:marketMode?10.001:10.01},{from:0},{shares:100},{fee:1},{returnPhase:'end'}])
      assert.throws(()=>applyAction(s,{...valid,...patch}))
    for(const patch of [{managed:8},{actor:2},{phase:'offer'},{phase:'over'},{phase:'auction'}])
      assert.throws(()=>applyAction({...s,...patch},valid))
    for(const phase of ['roll','buy','end']) {
      const next=reply(applyAction({...s,phase},valid),'accept')
      assert.equal(next.phase,phase)
    }
  })
}

test('private and listed transfers preserve stake, basis and share cooldown scope',()=>{
  const s=createIpoGame(names)
  const buy=applyAction({...s,turn:1,actor:1},ask(1,190,0))
  assert.deepEqual(offerSeats(buy),[])
  const sale=reply(buy,'accept')
  assert.deepEqual(sale.tiles[1],{...s.tiles[1],owner:1})
  sale.tiles[1].shares=[0,100,0]
  sale.actor=sale.turn=0
  const back=applyAction(sale,ask(1,200))
  const done=reply(back,'accept')
  assert.deepEqual(done.tiles[1].shares,[100,0,0])
  assert.equal(done.tiles[1].owner,0)
  assert.deepEqual(tradedSeats(back,{type:'accept'},done),[0,1])
  sale.tiles[1].shares=[20,80,0]
  assert.throws(()=>applyAction(sale,ask(1,200)))
  assert.throws(()=>applyAction(board(2,true),ask(2,200,0)))
})

test('the whole-title request and response both require a unanimous replay', async t=>{
  const game=await practice({preset:'ipo',names},{liveAuction:true})
  t.after(()=>game.close())
  await game.play({type:'offer',id:1,to:1,price:150})
  await game.play({type:'accept'})
  await game.play(ask(1,200))
  assert.equal(game.state.actor,1)
  const request=game.export()
  assert.deepEqual(await verifyProof(request),game.evidence)
  await game.play({type:'accept'})
  assert.equal(game.state.tiles[1].owner,0)
  assert.equal(game.state.tiles[1].level,1)
  await game.exit()
  assert.deepEqual(await verifyProof(game.export()),game.evidence)
  for (const patch of [{price:201},{to:2},{type:'offer'},{shares:100}]) {
    const changed=game.export()
    Object.assign(changed.history[3].action,patch)
    await assert.rejects(verifyProof(changed))
  }
  const altered=game.export()
  altered.history[4].action.type='decline'
  await assert.rejects(verifyProof(altered))
})
