import { test } from 'node:test'
import assert from 'node:assert/strict'
import { roomRef } from '../src/public-lobby.js'

test('room links accept only this Home network or a short host.code',()=>{
  const home='https://home.example.net:8443/@cryptopoly/'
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
