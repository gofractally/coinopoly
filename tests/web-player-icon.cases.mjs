// Browser port of player-icon.test.mjs. Keep the original suite available for Node.
import test from 'node:test'
import assert from 'node:assert/strict'

import {accountMark, picturePath, seatIcon} from '../src/player-icon.js'

test('the player icon is stable per account and guests get a neutral silhouette', async () => {
  assert.equal(accountMark('alice'), accountMark('alice'))
  assert.notEqual(accountMark('bob'), accountMark('alice'))
  // These byte fixtures come from CommonApi's own person-coin tests.
  const hash = async size => {
    const bytes = new TextEncoder().encode(accountMark('alice7',size))
    const digest = await crypto.subtle.digest('SHA-256',bytes)
    return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
  }
  assert.equal(await hash(24),'3bcbc98778dc59f6db2c7ecd73033126690f2b8b105f229f358e116abd966ecb')
  assert.equal(await hash(64),'75a33a1a029cbe0277391990f495a4b7b803a95aba52bddd82963585a6b91ff1')
  assert.equal(accountMark(''), accountMark('not a login'))
})

test('only a verified named table binds remote seats to Profiles', () => {
  const table = {ready:true, me:0, names:['You','@alice'], terms:{accounts:['bob','alice']}}
  const guest = seatIcon(table,1,false)
  assert.match(guest,/data-account=""/)
  table.introduction = {accounts:['bob','charlie']}
  assert.match(seatIcon(table,1,false),/data-account="charlie"/)
  assert.match(seatIcon(table,0,false),/data-account="bob"/)
  table.ready = false
  assert.equal(seatIcon(table,1,false),guest)
  table.ready = table.recovery = true
  assert.equal(seatIcon(table,1,false),guest)
})

test('the public avatar proxy accepts only a profile picture path for this account', async () => {
  let answer, count=0
  const ask=async (url, init) => {
    ++count
    assert.equal(url, '/proxy/profiles/graphql')
    assert.equal(init.body, '{ avatar(account: "alice") }')
    return {ok:true, json:async()=>({data:{avatar:answer}})}
  }
  assert.equal(await picturePath('not a login', ask), undefined)
  assert.equal(count,0)
  for (const bad of ['https://other.test/avatar/alice', '/avatar/bob', '/avatar/../../wallet', '/avatar/#a?b', 7]) {
    answer=bad
    assert.equal(await picturePath('alice',ask),undefined)
  }
  answer=''
  assert.equal(await picturePath('alice',ask),'')
  answer='/avatar/alice'
  assert.equal(await picturePath('alice',ask),'/proxy/profiles/avatar/alice')
  answer='/avatar/#abc123'
  assert.equal(await picturePath('alice',ask),'/proxy/profiles/avatar/%23abc123')
})
