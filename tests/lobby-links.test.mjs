import { test } from 'node:test'
import assert from 'node:assert/strict'
import { roomRef, lobbyReview } from '../src/public-lobby.js'

test('room links accept only this Home network or a short host.code',()=>{
  const home='https://home.example.net:8443/@oply/'
  const ref='alice-2.0123456789ab'
  for(const value of [ref,home+'#invite='+ref]) {
    assert.deepEqual(roomRef(value,home),{host:'alice-2',code:'0123456789ab',ref})
  }
  for (const bad of ['https://elsewhere/#invite='+ref,'#invite='+ref,'//'+ref,
    'alice.1234','alice..0123456789ab','alice.0123456789abc','/roll',ref+'#a',ref+'?to=me',
    home+'#invite='+ref+'&join=1',home+'#invite=../'+ref,home+'#invite=<b>'+ref]) {
    assert.throws(()=>roomRef(bad,home))
  }
})

test('chat follows settings readiness even without new lobby posts',()=>{
  const paused={suspended:true,failed:false},ready={suspended:false,failed:false,status:'Local chat checks'}
  for(const phase of ['loading','locked','network']){
    const display=lobbyReview(paused,phase)
    assert.equal(display.paused,true)
    assert.equal(display.label.includes('Game settings'),false)
  }
  assert.equal(lobbyReview(ready,'network').paused,true)
  assert.equal(lobbyReview(ready,'permission').paused,false)
  assert.equal(lobbyReview({...ready,failed:true},'synced').paused,true)
})
