import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attachLocalChat } from '../ui/local-chat.js'

const model = {
  ready: true,
  provider: 'local',
  connection: 'shared',
  model: 'local-chat',
  formats: ['chat'],
}
const payload = {
  seat: 'Nova',
  context: 'Hive has one node.',
  messages: [{ speaker: 'You', text: 'Nova, how is Hive doing?', private: 'SECRET' }],
  wallet: 'SECRET',
}
const done = (content) =>
  JSON.stringify({
    state: 'done',
    reply: JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }),
  })
function room(overrides = {}) {
  const host = { navigator: { onLine: true } }
  const state = { user: 'alice', session: 1 }
  const calls = []
  const methods = {
    ai_status: () =>
      JSON.stringify({
        models: [
          { ...model, provider: 'openai', model: 'cloud' },
          { ...model, model: 'tokens-only', capabilities: { chat: false } },
          model,
        ],
      }),
    ai_submit: () => 'job',
    ai_poll: () => done('Hive has one node.'),
    ai_cancel: () => {},
    ...overrides,
  }
  attachLocalChat(host, () => ({
    state: () => state,
    async call(name, args) {
      calls.push({ name, args })
      return methods[name](args)
    },
  }))
  return { calls, state, host, ask: host.coinopolyChat.ask }
}

test('existing host bridges and PsiDE preview never initialize Home AI', () => {
  const bridge = {}
  const load = () => assert.fail('Unexpected plugin initialization')
  const host = { coinopolyChat: bridge }
  attachLocalChat(host, load)
  assert.equal(host.coinopolyChat, bridge)
  const preview = { psiPreview: {} }
  attachLocalChat(preview, load)
  assert.equal(preview.coinopolyChat, undefined)
})

test('no calls before a message, only the local chat model, minimal data', async () => {
  const { calls, ask, host } = room()
  assert.equal(host.coinopolyChat.label, 'Home · Local AI')
  assert.equal(calls.length, 0)
  assert.equal(await ask(payload), 'Hive has one node.')
  assert.deepEqual(
    calls.map((c) => c.name),
    ['ai_status', 'ai_submit', 'ai_poll'],
  )
  const submission = calls[1].args
  assert.deepEqual(Object.keys(submission), ['connection', 'model', 'prompt'])
  assert.equal(submission.model, 'local-chat')
  assert.match(submission.prompt, /Nova[\s\S]*Hive has one node[\s\S]*how is Hive/)
  assert.doesNotMatch(submission.prompt, /SECRET/)
})

test('no cloud fallback, invalid requests, stale sessions or disconnected calls', async () => {
  const { calls, state, ask, host } = room({
    ai_status: () => JSON.stringify({ models: [{ ...model, provider: 'openai' }] }),
  })
  await assert.rejects(ask({ ...payload, messages: [{ speaker: 'Echo', text: 'test' }] }))
  await assert.rejects(ask({ ...payload, context: 'x'.repeat(3201) }))
  host.navigator.onLine = false
  await assert.rejects(ask(payload))
  host.navigator.onLine = true
  assert.equal(calls.length, 0)
  await assert.rejects(ask(payload), /Share a local chat/)
  assert.deepEqual(
    calls.map((c) => c.name),
    ['ai_status'],
  )
  state.user = ''
  await assert.rejects(ask(payload))
  const stale = room({
    ai_poll() {
      stale.state.session++
      return done('Too late')
    },
  })
  await assert.rejects(stale.ask(payload), /session/)
  assert.equal(stale.calls.length, 3)
})

test('declining approval does not retry, an unfinished job is cancelled once', async () => {
  const declined = room({
    ai_submit() {
      throw Error('Declined')
    },
  })
  await assert.rejects(declined.ask(payload), /Declined/)
  assert.equal(declined.calls.length, 2)
  for (const phase of ['ai_submit', 'ai_poll']) {
    const abort = new AbortController()
    const t = room({
      [phase]() {
        abort.abort()
        return phase === 'ai_submit' ? 'job' : new Promise(() => {})
      },
    })
    await assert.rejects(t.ask(payload, abort.signal), { name: 'AbortError' })
    assert.deepEqual(t.calls.at(-1), { name: 'ai_cancel', args: { id: 'job' } })
    assert.equal(t.calls.filter((x) => x.name === 'ai_cancel').length, 1)
  }
})

test('discard incomplete, hidden reasoning and oversized responses', async () => {
  for (const body of ['<think>internal</think>', 'x'.repeat(361), '', null]) {
    const t = room({ ai_poll: () => done(body) })
    await assert.rejects(t.ask(payload), /short chat/)
  }
})

test('MOVE requests use an empty history and return one raw JSON choice', async () => {
  const choice = '{"index":2}'
  const t = room({ ai_poll: () => done(choice) })
  assert.equal(t.host.coinopolyChat.decisions, true)
  const task = { ...payload, messages: [], decision: 'MOVE. 0. end 1. stake 2. offer' }
  assert.equal(await t.ask(task), choice)
  const prompt = t.calls[1].args.prompt
  assert.match(prompt, /MOVE\. 0\. end 1\. stake 2\. offer/)
  assert.match(prompt, /Hive has one node/)
  assert.doesNotMatch(prompt, /Plain text only|SECRET/)
  for (const invalid of [
    '{"index":0,"dice":[1,1]}',
    '{"index":-1}',
    '{"index":"2"}',
    'hello',
    '{"index":0}' + ' '.repeat(1000) + 'x',
  ]) {
    const p = room({ ai_poll: () => done(invalid) })
    await assert.rejects(p.ask(task))
  }
  for (const decision of ['OTHER', 'MOVE ' + 'x'.repeat(4800), ['MOVE']]) {
    const p = room()
    await assert.rejects(p.ask({ ...task, decision }))
    assert.equal(p.calls.length, 0)
  }
})

test('DEAL returns a concise reply with a whole or partial lot from the human perspective', async () => {
  const task = { ...payload, decision: 'DEAL choose an offer' }
  const lot = { side: 'buy', id: 2, shares: 25, price: 24.5 }
  for (const deal of [null, lot, { ...lot, side: 'sell', shares: 100 }]) {
    const answer = JSON.stringify({ reply: 'Yes. '.repeat(70), deal })
    assert.ok(answer.length > 360)
    const p = room({ ai_poll: () => done(answer) })
    assert.equal(await p.ask(task), answer)
    assert.match(p.calls[1].args.prompt, /HUMAN perspective/)
    assert.doesNotMatch(p.calls[1].args.prompt, /SECRET/)
  }
  for (const deal of [
    { ...lot, shares: 0 },
    { ...lot, shares: 101 },
    { ...lot, shares: 1.5 },
    { ...lot, side: 'trade' },
    { ...lot, id: 40 },
    { ...lot, price: -1 },
    { ...lot, to: 3 },
  ]) {
    const p = room({ ai_poll: () => done(JSON.stringify({ reply: 'OK', deal })) })
    await assert.rejects(p.ask(task))
  }
  const long = room({ ai_poll: () => done(JSON.stringify({ reply: 'x'.repeat(361), deal: null })) })
  await assert.rejects(long.ask(task))
})

test('MOVE TALK requires an index and a short public line without additional action fields', async () => {
  const task = { ...payload, messages: [], decision: 'MOVE TALK. Choose an offer.' }
  const value = { index: 2, reply: 'I want some exposure to the rent.' }
  const text = JSON.stringify(value)
  const t = room({ ai_poll: () => done(text) })
  assert.equal(await t.ask(task), text)
  assert.match(t.calls[1].args.prompt, /zero-based index/)
  for (const invalid of [
    { index: 1 },
    { index: -1, reply: 'hi' },
    { ...value, reply: '' },
    { ...value, amount: 500 },
    { ...value, deal: {} },
  ]) {
    const r = room({ ai_poll: () => done(JSON.stringify(invalid)) })
    await assert.rejects(r.ask(task))
  }
})
