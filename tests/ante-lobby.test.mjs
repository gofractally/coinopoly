import test from 'node:test'
import assert from 'node:assert/strict'
import { checkedStake, seatState } from '../src/ante-lobby.js'

const table = {
  id:'c'.repeat(64), seats:3, token:1, ante:'2251799813685247',
  accounts:['alice','bob'], status:'open', session:'', confirmed:0, claimed:0, remaining:3599,
}
const full = {...table, accounts:['alice','bob','carol'], status:'full', remaining:300}

test('funded lobby accepts exact integer strings and rejects malformed or contradictory payment records',()=>{
  const copy=structuredClone(table)
  assert.equal(checkedStake(table).ante,table.ante)
  assert.deepEqual(table,copy)
  for(const bad of [
    {ante:'2251799813685248'}, {ante:'0'}, {ante:1}, {ante:'1.5'}, {ante:'-1'},
    {token:0}, {token:'1'}, {token:2**32}, {id:'bad'}, {id:'A'.repeat(64)},
    {seats:5}, {remaining:-1}, {remaining:1.5}, {confirmed:8}, {claimed:8},
    {status:'full'}, {status:'unknown'}, {accounts:[]}, {accounts:full.accounts},
    {accounts:['alice','alice']}, {accounts:['alice<x>']},
  ]) assert.throws(()=>checkedStake({...table,...bad}))
  assert.throws(()=>checkedStake({...full,status:'active',session:'fake'}))
})

test('paid seats cannot be joined twice and only their owners can withdraw',()=>{
  const row=checkedStake(table)
  for(const account of row.accounts){
    const mine=seatState(row,account)
    assert(mine.paid && mine.refund && !mine.join && !mine.connect)
  }
  const guest=seatState(row,'carol')
  assert(guest.join && !guest.paid && !guest.refund && !guest.connect)
  const expired={...row,until:0}
  assert(!seatState(expired,'carol').join)
  assert(seatState(expired,'alice').refund)
  const withdrawn=checkedStake({...table,status:'cancelled',claimed:2})
  assert(!seatState(withdrawn,'bob').refund)
  assert(seatState(withdrawn,'alice').refund)
  assert(!seatState(withdrawn,'carol').join)
})

test('only the first payer can connect the full roster before confirmation',()=>{
  const row=checkedStake(full)
  assert(seatState(row,'alice').connect)
  for(const name of ['bob','carol','dave'])assert(!seatState(row,name).connect)
  const pending={...row,confirmed:2,session:'f'.repeat(64)}
  for(const name of full.accounts){
    const state=seatState(pending,name)
    assert(!state.join && !state.connect && !state.refund)
    assert(seatState({...pending,until:0},name).refund)
  }
  const active=checkedStake({...pending,status:'active',remaining:0,confirmed:7})
  const mine=seatState(active,'bob')
  assert.equal(mine.status,'active')
  assert(!mine.join && !mine.refund && !mine.connect)
})
