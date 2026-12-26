import test from 'node:test'
import assert from 'node:assert/strict'
import {boardFor,createGame,groupSize,rent} from '../src/engine.js'
import {assetTerms,rateTable} from '../src/property-card.js'

const setup=()=>createGame(['Ada','Kai'],0,{openingRoll:true})
const current=terms=>terms.rows.flat().filter(c=>c.current).map(c=>c.value)

test('a purchase and auction preview the bidder’s active properties and all five complete-set stake levels',()=>{
  const s=setup(), board=boardFor(s)
  for(const size of [2,3]){
    const target=board.find(t=>t.kind==='property' && groupSize(s,t.id)===size)
    assert.ok(target)
    const {id,group,rent:base}=target
    s.hotGroup=group
    const others=board.filter(t=>t.group===group && t.id!==id)
    for(const t of others)s.tiles[t.id].owner=1
    const terms=assetTerms(s,id,1)
    assert.equal(terms.count,size)
    assert.equal(terms.projected,true)
    assert.equal(terms.actual,base*2.5)
    assert.deepEqual(current(terms),[terms.actual])
    assert.equal(terms.rows[0].length,size)
    assert.equal(rateTable(terms).includes('2 in set'),size===3)
    assert.match(rateTable(terms),/Hub/)
    assert.equal(assetTerms(s,id,0).actual,base*1.5)
    assert.equal(s.tiles[id].owner,-1)
    s.tiles[id].owner=1
    for(let level=0;level<=5;level++){
      s.tiles[id].level=level
      const earned=rent(s,id)
      assert.equal((level===0?terms.rows[0].at(-1):terms.rows[1][level-1]).value,earned)
      assert.deepEqual(current(assetTerms(s,id)),[earned])
    }
    s.tiles[id].shares=[20,80]
    assert.equal(assetTerms(s,id,0).actual,rent(s,id),'shares leave rent with the operator')
    s.tiles[others[0].id].mortgaged=true
    assert.equal(assetTerms(s,id).actual,rent(s,id))
    assert.deepEqual(current(assetTerms(s,id)),[],'a broken set cannot highlight the complete-set hub rate')
  }
})

test('exchange and pool cards use active sets, excluding mortgaged venues',()=>{
  const s=setup(), board=boardFor(s)
  for(const [kind,fees] of [['exchange',[20,45,80,125]],['pool',[3,8]]]){
    const venues=board.filter(t=>t.kind===kind)
    const id=venues[0].id
    assert.equal(venues.length,fees.length)
    for(const [i,tile] of venues.entries()){
      const preview=assetTerms(s,tile.id,1)
      assert.equal(preview.actual,fees[i])
      assert.deepEqual(preview.rows[0].map(c=>c.value),fees)
      assert.deepEqual(current(preview),[fees[i]])
      s.tiles[tile.id].owner=1
      assert.equal(preview.actual,rent(s,id,1))
    }
    s.tiles[id].mortgaged=true
    assert.equal(assetTerms(s,id).actual,0)
    assert.deepEqual(current(assetTerms(s,id)),[])
    assert.equal(assetTerms(s,venues[1].id).actual,fees.at(-2))
  }
})

test('legacy card still quotes a three-member set with the two-network bonus',()=>{
  const s=createGame(['Ada','Kai'])
  const t=boardFor(s).find(t=>t.kind==='property'&&t.group!==s.hotGroup)
  const rows=assetTerms(s,t.id,0).rows
  assert.deepEqual(rows[0].map(c=>c.value),[t.rent,1.25*t.rent,2*t.rent])
})
