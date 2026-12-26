import assert from 'node:assert/strict'
import test from 'node:test'
import { BOARD, applyAction, boardSlot, botAction, createGame, legalActions, tileAtSlot } from '../src/engine.js'

const names=['Ada','Lin','Rae','Max']
const start=(n=4,rounds=0)=>createGame(names.slice(0,n),rounds,{openingRoll:true,history:false})
const play=(s,type)=>applyAction(s,{type})
const roll=(s,a,b)=>applyAction(s,{type:'roll',dice:[a,b]})

test('opening rolls rank scores without moving pieces or changing seats, and only ties reroll',()=>{
  let s=start()
  assert.equal(s.phase,'order')
  assert.deepEqual(s.openingRolls,[[],[],[],[]])
  assert.deepEqual(s.order,[])
  assert.deepEqual(legalActions(s),[{type:'roll'}])
  assert.deepEqual(botAction(s),{type:'roll'})
  assert.throws(()=>play(s,'resign'),/unavailable/)
  assert.throws(()=>roll(s,0,7),/six-sided/)
  for (const [seat,dice] of [[0,[5,4]],[1,[3,3]],[2,[6,3]],[3,[2,4]]]) {
    assert.equal(s.actor,seat)
    s=roll(s,...dice)
  }
  assert.equal(s.phase,'order')
  assert.equal(s.actor,0)
  s=roll(s,2,3)
  assert.equal(s.actor,2)
  s=roll(s,3,2)
  assert.equal(s.actor,0)
  s=roll(s,1,6)
  assert.equal(s.actor,2)
  s=roll(s,1,2)
  assert.equal(s.actor,1)
  s=roll(s,6,6)
  assert.equal(s.actor,3)
  s=roll(s,1,1)
  assert.deepEqual(s.order,[0,2,1,3])
  assert.deepEqual(s.openingRolls,[[9,5,7],[6,12],[9,5,3],[6,2]])
  assert.deepEqual(s.players.map(p=>p.name),names)
  assert.deepEqual(s.players.map(p=>p.position),[0,0,0,0])
  assert.deepEqual(s.players.map(p=>p.balance),[1000,1000,1000,1000])
  assert.equal(s.phase,'roll')
  assert.equal(s.actor,0)
  assert.equal(s.doubles,0)
})

test('rolled order controls auction, trade and turn rotation, even when a seat leaves',()=>{
  let s=start(3)
  s=roll(roll(roll(s,4,4),2,2),5,6)
  assert.deepEqual(s.order,[2,0,1])
  s=play(roll(s,1,2),'auction')
  assert.equal(s.actor,2)
  assert.equal(s.auction.live,true)
  s=applyAction(s,{type:'raise',bidder:1,price:s.auction.price})
  assert.equal(s.auction.bidder,1)
  assert.equal(s.actor,2)
  s=play(s,'closeAuction')
  assert.equal(s.phase,'end')
  assert.equal(s.actor,2)
  s=play(s,'openTrade')
  assert.equal(s.actor,0)
  s=play(s,'decline')
  assert.equal(s.actor,1)
  s=play(s,'decline')
  assert.equal(s.actor,2)
  s=play(s,'end')
  assert.equal(s.actor,0)
  s=play(s,'resign')
  assert.equal(s.actor,1)
  s=play(roll(s,4,6),'end')
  assert.equal(s.actor,2)
  assert.equal(s.round,2)
  assert.deepEqual(s.order,[2,0,1])
})

test('two doubles yield extra turns but a third sends the player straight to jail',()=>{
  let s=start(2)
  s=roll(roll(s,4,5),2,3)
  s=roll(s,3,3)
  assert.equal(s.players[0].position,tileAtSlot(s,6))
  assert.equal(s.phase,'buy')
  assert.equal(s.doubles,1)
  s=play(play(s,'buy'),'end')
  assert.deepEqual(s.tiles[tileAtSlot(s,6)].shares,[80,0])
  assert.equal(s.phase,'roll')
  assert.equal(s.actor,0)
  assert.equal(s.round,1)
  s=play(play(roll(s,1,1),'buy'),'end')
  assert.equal(s.players[0].position,tileAtSlot(s,8))
  assert.deepEqual(s.tiles[tileAtSlot(s,8)].shares,[80,0])
  assert.equal(s.actor,0)
  assert.equal(s.doubles,2)
  s.players[0].position=tileAtSlot(s,38)
  const cash=s.players[0].balance
  const bank=s.bank
  s=roll(s,3,3)
  assert.equal(s.phase,'end')
  assert.equal(s.card.title,'Double Spend Attack')
  assert.deepEqual([s.players[0].position,s.players[0].locked],[10,true])
  assert.equal(s.players[0].balance,cash)
  assert.equal(s.bank,bank)
  assert.equal(s.doubles,0)
  s=play(s,'end')
  assert.equal(s.actor,1)
  assert.equal(s.round,1)
})

test('landing on SEC cancels the extra roll and the final round waits for the rolled last seat',()=>{
  let s=start(2,1)
  s=roll(roll(s,2,4),5,6)
  assert.deepEqual(s.order,[1,0])
  s.players[1].position=tileAtSlot(s,boardSlot(s,30)-2)
  s=roll(s,1,1)
  assert.equal(s.players[1].locked,true)
  assert.equal(s.doubles,0)
  s=play(s,'end')
  assert.equal(s.actor,0)
  assert.equal(s.phase,'roll')
  s=play(roll(s,4,6),'end')
  assert.equal(s.phase,'over')
})

test('both historical decks flip roughly ten percent of eligible cards at the extremes only',()=>{
  const favorable=new Set(['gain','staking','collect','block'])
  const initial=createGame(names.slice(0,3),32,{history:false})
  for (const target of [4,14,36]) {
    const cards=BOARD[target].cards
    const counts=[0,0,0]
    const changed=[0,0,0]
    for (let round=1;round<=32;round++) {
      for (let a=1;a<=6;a++) {
        for (let b=1;b<=6;b++) {
          const seat=(a+b+round)%3
          const base=structuredClone(initial)
          base.turn=base.actor=seat
          base.round=round
          base.players[seat].position=(target+40-7)%40
          base.dice=[a,b]
          const original=((6*a+b)+5*(6*4+3)+3*round+2*seat+target-1)%cards.length
          const effect=cards[original].effect
          const upside=favorable.has(effect)
          for (let rank=0;rank<3;rank++) {
            const order=[...base.players.keys()].filter(p=>p!==seat)
            order.splice(rank,0,seat)
            const result=roll({...base,order,doubles:0},4,3)
            const actual=result.card.index
            const eligible=effect!=='moon' && ((rank===0 && upside) || (rank===2 && !upside))
            if (!eligible) {
              assert.equal(actual,original)
              if (effect==='moon') assert.equal(result.players[seat].position,20)
              continue
            }
            counts[rank]++
            if (actual!==original) {
              changed[rank]++
              assert.equal(favorable.has(cards[actual].effect),!upside)
            }
          }
        }
      }
    }
    for (const rank of [0,2]) {
      const rate=changed[rank]/counts[rank]
      assert(rate>=0.06 && rate<=0.14,`unexpected flip rate ${rate} at ${target}`)
    }
    assert.equal(changed[1],0)
  }
})
