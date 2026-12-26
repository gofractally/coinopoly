import test from 'node:test'
import assert from 'node:assert/strict'
import {paidOptions,paidTable} from '../src/paid-table.js'
import {termsId} from '../src/receipts.js'

function fixture(){
  const names=['alice','bob']
  const row={id:'a'.repeat(64),seats:2,accounts:names,ante:'20000',token:1,
    remaining:300,status:'full',confirmed:0,session:''}
  const terms={network:'1'.repeat(64),accounts:['42','43'],token:1,ante:'20000',
    commitments:['2'.repeat(64),'3'.repeat(64)],keys:['02'+'5'.repeat(64),'03'+'6'.repeat(64)],nonce:'7'.repeat(64)}
  const calls=[]
  const source={network:terms.network,user:'alice',account:'42',room:null}
  const wallet={info:async()=>({...source}),stake:async()=>structuredClone(row),
    resolve:async n=>({account:terms.accounts[names.indexOf(n)]}),
    activate:async(id,terms)=>calls.push([id,terms]),join:()=>assert.fail('Second debit')}
  const opts=paidOptions(row)
  const open=(options=opts)=>paidTable(wallet,'alice',row.id,[...names],options)
  return {source,terms,row,calls,opts,open}
}
test('a paid invite must match the deposited asset, roster, timing and game rules',async()=>{
  const {open,row,opts}=fixture()
  for(const delta of [{ante:9},{anteUnits:'2'},{tokenId:2},{idleSeconds:0},{funded:false},{earn:true},{maxRounds:1}]){
    await assert.rejects(open({...opts,...delta}),/terms/)
  }
  row.remaining=0
  await assert.rejects(open(),/closed/)
})
test('roster and session changes are rejected before activation',async()=>{
  const {open,row,terms,calls,source}=fixture(), adapter=await open()
  await assert.rejects(adapter.join({...terms,accounts:['43','42']}),/changed/)
  await assert.rejects(adapter.join({...terms,ante:'40000'}),/changed/)
  row.session='c'.repeat(64)
  await assert.rejects(adapter.join(terms),/another session/)
  row.session=''
  row.accounts=['alice','carol']
  await assert.rejects(adapter.join(terms),/players/)
  row.accounts=['alice','bob']
  source.account='50'
  await assert.rejects(adapter.join(terms),/account changed/)
  assert.deepEqual(calls,[])
})
test('an existing deposit binds once and becomes a playable escrow only on activation',async()=>{
  const {open,row,terms,calls,source}=fixture(), adapter=await open(),session=await termsId(terms)
  await adapter.join(terms)
  row.session=session
  row.confirmed=1
  await assert.rejects(adapter.join(terms),/already confirmed/)
  const pending=await adapter.info(session)
  assert.equal(pending.stakeConfirmations,1)
  assert.equal(pending.room,null)
  row.status='active'
  await assert.rejects(adapter.info(session),/confirmation/)
  source.room={session,status:'active'}
  assert.equal((await adapter.info(session)).room.status,'active')
  assert.deepEqual(calls,[[row.id,terms]])
})
