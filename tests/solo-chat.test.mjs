import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createGame, createIpoGame } from '../src/engine.js'
import { chatContext, soloConversation } from '../src/solo-chat.js'
function table(marketMode = false) {
  const names = ['You', 'Nova', 'Atlas', 'Echo']
  return { local: true, names, state: createIpoGame(names, 12, { marketMode }) }
}
test('AI sees the current game, not the wallet or draft orders', () => {
  const s = table(true)
  s.state.private = 'SECRET'
  s.queuedOrder = { account: 'SECRET' }
  s.names[0] = 'SECRET'
  const context = chatContext(s, 'Why are my Hive shares valuable?')
  assert.match(context, /Hive \(Light blue\).*level 1.*You 81%/)
  assert.match(context, /Market mode/)
  assert.match(context, /blocks building on ALL THREE \(BitShares, Hive, EOS\)/)
  assert(!context.includes('SECRET'))
  assert(context.length <= 3200)
  s.state = createGame()
  assert.match(chatContext(s, 'What can I do?'), /Standard mode/)
})
test('a burst waits from the last message and one named bot answers in context', async () => {
  const s = table(),
    sent = [],
    shown = []
  let done
  const replied = new Promise((resolve) => {
    done = resolve
  })
  const c = soloConversation(
    s,
    {
      async ask(payload, signal) {
        sent.push({ payload, signal })
        return 'A response from the provider'
      },
    },
    {
      status() {},
      random: () => 0.2,
      show(seat, text) {
        shown.push([seat, text])
        done()
      },
    },
  )
  c.send('Nova what do you think?')
  await wait(500)
  assert.equal(sent.length, 1)
  const then = performance.now()
  c.send('@Atlas, would you build?')
  assert(sent[0].signal.aborted)
  await Promise.race([replied, wait(4500, null, { ref: false })])
  assert.deepEqual(shown, [[2, 'A response from the provider']])
  assert(performance.now() - then >= 2000)
  assert.equal(sent[1].payload.messages.length, 2)
  assert.equal(sent[1].payload.seat, 'Atlas')
  c.send('Why?')
  await wait(480)
  assert.equal(sent[2].payload.seat, 'Atlas')
  assert.deepEqual(sent[2].payload.messages.at(-2), {
    speaker: 'Atlas',
    text: 'A response from the provider',
  })
  c.stop()
  assert(sent[2].signal.aborted)
})
test('no fake reply on provider failure or model reasoning, no reply after stop', async () => {
  const s = table(),
    status = [],
    shown = []
  let complete,
    calls = 0
  const c = soloConversation(
    s,
    {
      async ask() {
        if (++calls === 1) throw Error('Unavailable')
        if (calls === 2) return '<think>reasoning</think>'
        return new Promise((resolve) => {
          complete = resolve
        })
      },
    },
    { show: (x) => shown.push(x), status: (x) => status.push(x) },
  )
  for (let i = 0; i < 3; i++) {
    c.send('hello')
    await wait(470)
  }
  c.stop()
  complete('late response')
  c.send('closed')
  await wait(5)
  assert.equal(status.filter((x) => x.includes('unavailable')).length, 2)
  assert.deepEqual(shown, [])
  assert.equal(calls, 3)
})
test('live multiplayer messages never reach a model', async () => {
  const s = table()
  s.local = false
  let n = 0
  const c = soloConversation(
    s,
    {
      ask() {
        n++
      },
    },
    {
      status() {
        n++
      },
      show() {
        n++
      },
    },
  )
  c.send('hello')
  await wait(350)
  assert.equal(n, 0)
  c.stop()
})
