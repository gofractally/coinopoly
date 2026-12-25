import test from 'node:test'
import assert from 'node:assert/strict'
import {accountMark, picturePath} from '../src/player-icon.js'

test('the player icon is stable per account and guests get a neutral silhouette', () => {
  assert.equal(accountMark('alice'), accountMark('alice'))
  assert.notEqual(accountMark('bob'), accountMark('alice'))
  assert.match(accountMark('alice'), /<rect/)
  assert.equal(accountMark(''), accountMark('not a login'))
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
