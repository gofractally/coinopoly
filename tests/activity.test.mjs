import test from 'node:test'
import assert from 'node:assert/strict'
import { tableControls } from '../src/protocol.js'
import { createGame } from '../src/engine.js'

const hash = 'ab'.repeat(32)
const otherHash = 'cd'.repeat(32)
const packet = (activity, parent = hash) => ({ type: 'social', item: { activity, parent } })

// Exercise the same controls and authenticated sender index as both WebRTC
// transports, with a separate UI copy and a fixed authoritative checkpoint.
function fixture(t, me = 1, local = false) {
  const game = createGame(['Ada', 'Bea', 'Cal'])
  const checkpoint = { data: { state: game }, proof: { hash } }
  const events = [], sent = [], social = []
  const s = {
    me, local, state: structuredClone(game), ready: true, connected: true, idleSeconds: 75,
    exitVotes: [false, false, false],
    social: { receive: (item, seat) => social.push({ item, seat }) },
  }
  const controls = tableControls(s, {
    state: () => checkpoint, closed: () => false, blocked: () => false, connected() {},
    send: m => sent.push(m), direct: assert.fail, emit: e => events.push(e), fail: assert.fail,
  })
  controls.commit()
  t.after(() => controls.clearDeals())
  return { s, controls, sent, events, social, checkpoint }
}

test('only the current actor sends a short activity and checkpoint, never menu contents', t => {
  const { s, sent, checkpoint } = fixture(t, 0)
  const saved = structuredClone(checkpoint)
  for (const kind of ['trade', 'market', 'stake', 'portfolio', 'ipo', 'review', 'bank', '']) {
    assert.equal(s.setActivity(kind), true)
    assert.deepEqual(sent.pop(), packet(kind))
  }
  for (const bad of ['unknown', 'trade 25', null, undefined, { kind: 'trade' }, ['bank']])
    assert.equal(s.setActivity(bad), false)
  for (const [key, value] of Object.entries({
    connected: false, ready: false, recovery: true, finished: true, deadline: 1, paused: true,
  })) {
    const previous = s[key]
    s[key] = value
    assert.equal(s.setActivity('bank'), false)
    s[key] = previous
  }
  assert.equal(fixture(t, 2).s.setActivity('trade'), false)
  assert.equal(fixture(t, 0, true).s.setActivity('trade'), false)
  assert.equal(s.activity, '')
  assert.deepEqual(sent, [])
  assert.deepEqual(checkpoint, saved)
})

test('a heartbeat extends twelve seconds without restarting idle, offer or auction clocks', t => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const tick = ms => { now += ms; t.mock.timers.tick(ms) }
  for (const phase of ['end', 'offer', 'auction']) {
    const { s, events, controls, checkpoint } = fixture(t)
    s.state.phase = checkpoint.data.state.phase = phase
    if (phase === 'auction') s.state.auction = checkpoint.data.state.auction = { live: true }
    controls.commit()
    const original = structuredClone(checkpoint)
    tick(1000)
    assert.equal(controls.receive(0, packet('stake')), true)
    assert.equal(s.activity, 'stake')
    tick(4000)
    controls.receive(0, packet('stake'))
    assert.equal(s.idleRemaining(), 70)
    if (phase === 'offer') assert.equal(s.offerRemaining(), 25)
    if (phase === 'auction') assert.equal(s.auctionRemaining(), 2)
    tick(11999)
    assert.equal(s.activity, 'stake')
    assert.deepEqual(events, ['activity'])
    tick(1)
    assert.equal(s.activity, '')
    assert.deepEqual(events, ['activity', 'activity'])
    assert.deepEqual(checkpoint, original)
    assert.equal(s.idleRemaining(), 58)
  }
})

test('stale checkpoints, forged seats and unknown kinds cannot set or clear activity', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { s, controls, events, checkpoint, social } = fixture(t)
  controls.receive(0, packet('market'))
  s.state.actor = 2 // the UI copy cannot change who may send
  controls.receive(2, packet(''))
  controls.receive(2, packet('trade'))
  controls.receive(0, packet('review', otherHash))
  controls.receive(0, packet({ text: 'hello' }))
  controls.receive(0, packet('contact me'))
  controls.receive(0, { type: 'social', item: { activity: 'ipo', parent: hash, seat: 0 } })
  controls.receive(0, { type: 'social', item: { activity: 'trade', parent: hash, text: 'hello' } })
  assert.deepEqual(events, ['activity'])
  assert.equal(s.activity, 'market')
  assert.deepEqual(social, [])
  controls.receive(0, packet(''))
  assert.equal(s.activity, '')
  controls.receive(0, packet('review'))
  assert.equal(s.activity, 'review')
  checkpoint.proof.hash = otherHash
  controls.commit()
  assert.equal(s.activity, '')
  controls.receive(0, packet('review'))
  t.mock.timers.tick(13000)
  assert.equal(s.activity, '')
  assert.deepEqual(events, ['activity', 'activity', 'activity'])
  controls.receive(2, { type: 'social', item: { voice: 'on' } })
  controls.receive(0, { type: 'social', item: { text: 'Hello' } })
  assert.deepEqual(social, [{ item: { voice: 'on' }, seat: 2 }, { item: { text: 'Hello' }, seat: 0 }])
})

test('pause and disconnect clear activity and cancel pending timeouts', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { s, controls, events } = fixture(t)
  controls.receive(0, packet('trade'))
  s.requestPause()
  for (const seat of [0, 2])
    controls.receive(seat, { type: 'pause', seat, parent: hash, intent: 'request' })
  assert.ok(s.paused)
  assert.equal(s.activity, '')
  controls.receive(0, packet('bank'))
  assert.equal(s.activity, '')
  s.resume()
  controls.receive(0, packet('portfolio'))
  assert.equal(s.activity, 'portfolio')
  s.connected = false
  controls.clearDeals()
  controls.receive(0, packet('review'))
  assert.equal(s.activity, '')
  t.mock.timers.tick(13000)
  assert.equal(events.filter(e => e === 'activity').length, 2)
})
