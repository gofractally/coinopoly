// node tests/live-market-simulation.mjs
// Deterministic clock and dice for engine stress only. No accounts, keys,
// browser or network. Give each bot recurring opportunities to act out of
// turn, then advance one normal gameplay step. Check each intermediate fill.
import assert from 'node:assert/strict'
import { applyAction, availableBank, botAction, botMarketAction, createIpoGame, marketShares } from '../src/engine.js'

let seed=1500008932
function pick(n) {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  return seed%n
}
function accounting(s) {
  assert.equal(s.players.reduce((sum,x)=>sum+x.balance,s.bank),s.players.length*1000)
  assert(s.players.every(p=>Number.isSafeInteger(p.balance) && p.balance>=0))
  assert(availableBank(s)>=0)
  for (const [id,t] of s.tiles.entries()) if (t.pool) {
    assert(t.shares.every(q=>Number.isInteger(q) && q>=0 && q<=100))
    assert(t.shares[t.owner]>0 && !s.players[t.owner].out)
    assert(marketShares(s,id)>=1 && marketShares(s,id)<=99)
  }
}
const result={games:0,finished:0,steps:0,buys:0,sales:0,afterQuota:0}
for (let n=2;n<=4;n++) {
  const seats=Array.from({length:n},(_,i)=>'Bot'+i)
  for (let game=0;game<50;game++) {
    result.games++
    // Cap long elimination games. The remaining games have 12 rounds.
    let s=createIpoGame(seats,game%3?12:0,{openingRoll:true,liveMarket:true})
    for (let i=0;i<500 && s.phase!=='over';i++) {
      for (let seat=0;seat<n;seat++) {
        if (pick(4)===0) continue
        const at=100000+i*1700
        const order=botMarketAction(s,seat,at)
        if (!order) continue
        if (order.type==='sellMarket') result.sales++
        else result.buys++
        if (s.managed>=8) result.afterQuota++
        const id=order.id
        const product=s.tiles[id].pool*marketShares(s,id)
        const bank=availableBank(s)
        s=applyAction(s,{...order,at,seat})
        assert(s.tiles[id].pool*marketShares(s,id)>=product)
        assert.equal(availableBank(s),bank)
        accounting(s)
      }
      let action=botAction(s)
      assert(action && !action.type.endsWith('Market'))
      if (action.type==='roll') action={...action,dice:[pick(6)+1,pick(6)+1]}
      result.steps++
      s=applyAction(s,action)
      accounting(s)
    }
    if(s.phase==='over') result.finished++
  }
}
assert(result.buys && result.sales && result.afterQuota)
console.log(result)
