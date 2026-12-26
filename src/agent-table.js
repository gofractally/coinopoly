// Home runs one local decision job per player account at a time. Serialize
// short requests without sharing the other players' answers or the chat lane.
import { botAction } from './engine.js'
import { chooseAgentMove, canAskAgent } from './agent-move.js'
import { rivalDesk } from './agent-talk.js'

const aliases = ['You', 'Nova', 'Atlas', 'Echo']
export function setAgents(s, provider, { notice = () => {}, waiting = () => {}, canRun } = {}) {
  s.agents?.stop()
  if (
    !s.local ||
    s.me !== 0 ||
    s.funded ||
    s.earn ||
    s.finished ||
    s.deadline ||
    s.recovery ||
    !provider?.decisions ||
    typeof provider.ask !== 'function'
  )
    return
  let tail = Promise.resolve(),
    inFlight = 0
  const life = new AbortController()
  const active = () =>
    s.local &&
    !s.finished &&
    !s.deadline &&
    !s.recovery &&
    !s.funded &&
    !s.earn &&
    !life.signal.aborted &&
    s.askAgent === askAgent
  function fallback() {
    if (!s.modelFallbacks) notice('Local AI unavailable · continuing with built-in strategy')
    s.modelFallbacks = (s.modelFallbacks || 0) + 1
  }
  function submit(payload, signal) {
    inFlight++
    const job = tail.then(async () => {
      signal.throwIfAborted()
      if (!active()) throw Error('Table closed')
      const controller = new AbortController()
      const run = AbortSignal.any([life.signal, signal, controller.signal])
      let timer, abort
      try {
        const interrupted = new Promise((_, reject) => {
          abort = () => reject(run.reason)
          run.addEventListener('abort', abort, { once: true })
          timer = setTimeout(() => controller.abort(Error('Local AI timed out')), 8000)
        })
        const value = await Promise.race([provider.ask(payload, run), interrupted])
        run.throwIfAborted()
        return value
      } finally {
        clearTimeout(timer)
        run.removeEventListener('abort', abort)
      }
    })
    tail = job.then(
      () => {
        inFlight--
      },
      () => {
        inFlight--
      },
    )
    return job
  }
  const moveProvider = { ask: submit }
  function check(p, signal) {
    signal.throwIfAborted()
    if (!active() || s.state !== p) throw Error('Table changed')
  }
  async function askAgent(seat, purpose, context, options, signal, onSpeech) {
    const p = s.state
    check(p, signal)
    if (
      !Number.isInteger(seat) ||
      seat === 0 ||
      !aliases[seat] ||
      !p.players[seat] ||
      !options.length
    )
      throw Error('Invalid seat or decision')
    const talk = typeof onSpeech === 'function'
    const decision = [
      (talk ? 'MOVE TALK. ' : 'MOVE. ') + purpose,
      talk
        ? 'Choose a listed index. In reply, say one short first-person sentence to your trading partner about your own motives. Aim for 5 to 12 words. Leave all details of the trade to the game. Avoid names, numbers, conditions, sets and ownership claims.'
        : 'Reply only with {"index":0} using the zero-based index of your choice.',
      ...options.map((line, i) => i + '. ' + line),
    ].join('\n')
    if (context.length > 3200 || decision.length > 4800)
      throw Error('Decision exceeds local model limits')
    const bidding = !talk && options[0] === 'Pass'
    try {
      const raw = await submit({ seat: aliases[seat], context, messages: [], decision }, signal)
      check(p, signal)
      if (typeof raw !== 'string' || raw.length > 1000) throw Error('Invalid model answer')
      const obj = JSON.parse(raw)
      if (
        !Number.isSafeInteger(obj?.index) ||
        obj.index < 0 ||
        obj.index >= options.length ||
        Object.keys(obj).length !== (talk ? 2 : 1)
      )
        throw Error('Invalid choice')
      if (talk) {
        if (
          typeof obj.reply !== 'string' ||
          obj.reply.length > 360 ||
          !obj.reply.trim() ||
          /<\/?think\b/i.test(obj.reply)
        )
          throw Error('Invalid table line')
        onSpeech(
          obj.reply.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, ' ').trim(),
        )
      }
      s.modelChoices = (s.modelChoices || 0) + 1
      const key = talk ? 'talk' : bidding ? 'bid' : 'market'
      const stats = (s.agentStats ??= { talk: 0, bid: 0, market: 0 })
      stats[key]++
      return obj.index
    } catch (e) {
      if (active() && s.state === p && (!signal.aborted || p.phase === 'auction')) fallback()
      throw e
    }
  }
  async function plan(p, signal) {
    check(p, signal)
    const asks = canAskAgent(p)
    if (asks) waiting(aliases[p.actor], 'Consulting local AI')
    let action
    try {
      action = await chooseAgentMove(p, moveProvider, signal)
      check(p, signal)
      if (asks) s.modelChoices = (s.modelChoices || 0) + 1
    } catch {
      check(p, signal)
      fallback()
      return { action: botAction(p) }
    }
    return { action }
  }
  s.askAgent = askAgent
  const desk =
    s.soloDeals && s.social
      ? rivalDesk(s, {
          signal: life.signal,
          enabled: () => active() && !inFlight && (!canRun || canRun()),
        })
      : null
  s.continuousAgents = !!desk
  s.agents = {
    plan,
    desk,
    stop() {
      life.abort()
      if (s.askAgent === askAgent) {
        s.askAgent = null
        s.agents = null
        s.agentOrder = null
        s.continuousAgents = false
      }
    },
  }
  if (canRun && desk) desk.start()
}
