import test from 'node:test'
import assert from 'node:assert/strict'
import { bindTableChat, signTableChat, receiveTableChat, tableChatStatus } from '../src/receipts.js'

const id = 'a1'.repeat(32)
const terms = {accounts:['1', '2', '3']} // practice seat numbers, never account IDs
function seat(me, session=id, names=['alice','bob','carol']) {
  const s = {me, introduction:{accounts:names}}
  bindTableChat(s, terms, session, me)
  return s
}

// Test only the RTC transport and async UI boundary. The test bridge is
// deliberately opaque. Real K1 verification belongs to the multi-user run.
function fixture(t) {
  const expected = [], receipt = crypto.getRandomValues(new Uint8Array(151))
  globalThis.cryptopolyDock = {account:'alice'}
  const bridge = globalThis.cryptopolyEscrow = {
    async signTableChat(line, me) {
      const signature = crypto.getRandomValues(new Uint8Array(68))
      expected.push(structuredClone({...line, author:me, signature}))
      return signature
    },
    async verifyTableChat(line, me) {
      assert.equal(me,'bob')
      assert.deepEqual(line,expected.at(-1))
      return receipt
    }
  }
  t.after(()=>{
    delete globalThis.cryptopolyDock
    delete globalThis.cryptopolyEscrow
  })
  return {expected, receipt, bridge, dock:globalThis.cryptopolyDock}
}
const text = 'Good game 🎲'
test('named practice binds the session, authenticated roster, fresh nonce and exact UTF-8 text',async t=>{
  const {expected, receipt, dock} = fixture(t)
  const alice=seat(0), bob=seat(1)
  await signTableChat(alice,text)
  const seal = await signTableChat(alice,text)
  assert.equal(seal.length,84)
  assert.notDeepEqual(expected[0].nonce, expected[1].nonce)
  assert.deepEqual(expected[1],{
    session:new Uint8Array(32).fill(0xa1), seat:0, author:'alice', text,
    nonce:Uint8Array.from(seal.slice(0,16)), signature:Uint8Array.from(seal.slice(16))
  })
  dock.account='bob'
  for (const bad of [undefined, seal.slice(0,80), [...seal,1], [256,...seal.slice(1)]])
    await assert.rejects(receiveTableChat(bob,0,text,bad), /receipt/)
  for (const index of [0,16,20,83]) {
    const changed=seal.slice()
    changed[index]^=1
    await assert.rejects(receiveTableChat(bob,0,text,changed))
  }
  await assert.rejects(receiveTableChat(bob,0,text+'!',seal))
  await assert.rejects(receiveTableChat(bob,2,text,seal))
  await assert.rejects(receiveTableChat(seat(1,'a2'.repeat(32)),0,text,seal))
  await assert.rejects(receiveTableChat(seat(1,id,['eve','bob','carol']),0,text,seal))
  const delivered=await Promise.allSettled([receiveTableChat(bob,0,text,seal), receiveTableChat(bob,0,text,seal)])
  assert.equal(delivered.filter(item=>item.value===receipt).length,1)
  assert.equal(delivered.filter(item=>item.reason?.message==='Repeated table message').length,1)
  await assert.rejects(receiveTableChat(bob,0,text,seal),/Repeated/)
})
test('a missing or failing Vault never falls back to seat keys',async t=>{
  const {bridge, dock}=fixture(t)
  const alice=seat(0), bob=seat(1)
  assert.equal(tableChatStatus(alice),'')
  bridge.signTableChat=async()=>{ throw Error('Vault unavailable') }
  await assert.rejects(signTableChat(alice,text), /Vault unavailable/)
  delete bridge.signTableChat
  await assert.rejects(signTableChat(alice,text), /Vault/)
  dock.account='bob'
  await assert.rejects(receiveTableChat(bob,0,text,Array(84).fill(1)), /Vault/)
})
test('screen names and stale accounts cannot authorize a WebRTC message',async t=>{
  const {bridge,dock} = fixture(t)
  const alice=seat(0), bob=seat(1)
  for (const guest of [{me:0,names:['@alice','@bob','@carol']},{...alice,lan:true}]) {
    bindTableChat(guest,terms,id,0)
    await assert.rejects(signTableChat(guest,text), /invitation/)
  }
  const seal=await signTableChat(alice,text)
  bridge.signTableChat=async()=>{ dock.account='bob'; return new Uint8Array(68) }
  await assert.rejects(signTableChat(alice,text), /invited account/)
  bridge.verifyTableChat=async()=>{ bob.introduction.accounts[0]='eve'; return new Uint8Array(151) }
  await assert.rejects(receiveTableChat(bob,0,text,seal), /invited account/)
})

test('an offline browser with an open table still asks Vault for every signature and verification',async t=>{
  const {expected, receipt, bridge, dock}=fixture(t)
  const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:false}})
  t.after(()=>{
    if (previous) Object.defineProperty(globalThis,'navigator',previous)
    else delete globalThis.navigator
  })
  const alice=seat(0), bob=seat(1)
  assert.equal(tableChatStatus(alice),'')
  const seal=await signTableChat(alice,text)
  assert.equal(expected.length,1)
  dock.account='bob'
  await assert.rejects(receiveTableChat(bob,0,text+'!',seal))
  assert.equal(await receiveTableChat(bob,0,text,seal),receipt)
  bridge.signTableChat=async()=>{throw Error('No verified key')}
  await assert.rejects(signTableChat(bob,text),/No verified key/)
  dock.account='alice'
  await assert.rejects(signTableChat(bob,text),/invited account/)
})
