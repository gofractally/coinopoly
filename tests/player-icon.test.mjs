import test from 'node:test'
import assert from 'node:assert/strict'
import {playerIcons, picturePath, seatIcon} from '../src/player-icon.js'

// Test the boundary with a small, deliberately non-robot image. The provider
// owns the drawing and its own rendering tests.
const frame = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>&quot; "#&amp;</title><circle cx="50" cy="50" r="36.75" fill="none" stroke="#000" stroke-width="1.2"/></svg>'
const metal = '<svg xmlns="http://www.w3.org/2000/svg"><title>plain frame</title></svg>'
const photo = 'data:image/png;base64,AAAA'
const table = (...accounts) => ({ ready: true, me: 0, introduction: { accounts } })

test('one ordered request serves repeated seats and panels, with each photo inside its own frame', async () => {
  const calls = []
  const icons = playerIcons(async (names, size) => {
    calls.push([names, size])
    return [frame, frame.replace('36.75','30'), '']
  }, async name => name === 'bob' ? photo : '', async (names, size) => {
    calls.push([names, size])
    return names.map(() => ({ svg: metal, inside: 5880 }))
  })
  const seats = table('alice','bob','carol')
  const ready = icons.setPlayerIcon('alice',true)
  for (const i of [0,1,2,1,0]) icons.seatIcon(seats,i,true)
  icons.seatIcon(table('bob'),0,true)
  await ready
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(calls,[[['alice','bob','carol'],48],[['bob'],48]])
  const alice = icons.seatIcon(seats,0,true)
  const bob = icons.seatIcon(seats,1,true)
  assert.match(alice,/src="data:image\/svg\+xml,/)
  assert.ok(alice.includes(encodeURIComponent(frame)))
  assert.doesNotMatch(alice,/<svg|<title|profile-photo/)
  assert.match(bob,/class="profile-photo"[^>]+width:58.8%;height:58.8%/)
  assert.ok(bob.includes(photo))
  assert.ok(bob.includes(encodeURIComponent(metal)))
  assert.ok(!bob.includes(encodeURIComponent(frame)))
  assert.doesNotMatch(icons.seatIcon(seats,2,true),/account-picture|profile-photo/)
  await Promise.resolve()
  assert.equal(calls.length,2)
})

test('an invalid ring metric leaves the photo usable and no inline markup', async () => {
  const icons = playerIcons(async () => [frame], async () => photo, async () => [{ svg: metal, inside: 10001 }])
  await icons.setPlayerIcon('alice', true)
  const own = icons.seatIcon(table('alice'), 0, true)
  assert.ok(own.includes(photo))
  assert.doesNotMatch(own, /account-picture|<svg|100.01%/)
})

test('only authenticated seats reach the picture provider, in batches of up to 64', async () => {
  const calls = []
  const icons = playerIcons(async names => {
    calls.push(names)
    return names.map(() => '')
  }, async () => '')
  icons.seatIcon({me:0, names:['@guest']},0,true)
  icons.seatIcon({...table('recovering'),recovery:true},0,true)
  icons.seatIcon(table('not an account'),0,true)
  icons.seatIcon(table('offline'),0,false)
  const list = Array.from({length:65},(_,i) => 'user'+i)
  for (const user of list) icons.seatIcon(table(user),0,true)
  await icons.setPlayerIcon('user0',true)
  assert.deepEqual(calls,[list.slice(0,64),list.slice(64)])
})

test('profile and account pictures fail independently and a late login cannot replace the active one', async () => {
  const seats = table('alice','bob')
  let release
  const icons = playerIcons(names => names[0] === 'alice'
    ? new Promise(resolve => {release = resolve})
    : Promise.reject(Error('no Accounts provider')),
    async name => name === 'alice' ? '' : photo)
  const old = icons.setPlayerIcon('alice',true)
  await Promise.resolve()
  await icons.setPlayerIcon('bob',true)
  release([frame])
  await old
  const bob = icons.seatIcon(seats,1,true)
  assert.ok(bob.includes(photo))
  assert.doesNotMatch(bob,/account-picture/)
  const missing = playerIcons(async () => [frame],async () => {throw Error('no Profiles')})
  await missing.setPlayerIcon('alice',true)
  assert.match(missing.seatIcon(seats,0,false),/account-picture/)
})

test('only a verified named table binds remote seats to Profiles', () => {
  const table = {ready:true, me:0, names:['You','@alice'], terms:{accounts:['bob','alice']}}
  const guest = seatIcon(table,1,false)
  assert.match(guest,/data-account=""/)
  assert.match(guest,/profile-guest/)
  assert.doesNotMatch(guest,/<svg/)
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
