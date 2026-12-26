// Unsigned quotes live in this table only. Chat text never authorizes a
// transfer. A matched offer is validated again at the current signed head.
import { BOARD, offerSeats, purchaseRequest, validateDeal, marketBotOrder } from './engine.js'
import { makeQuote, dealMessage } from './negotiation.js'
import { proposeDeal, respondToDeal, reviewOffer } from './agent-deals.js'
import { chooseAgentOrder } from './agent-market.js'

const inverse = {
  buyAsset: 'offer',
  offer: 'buyAsset',
  buyShares: 'sellShares',
  sellShares: 'buyShares',
}
const reverse = (a, to) => ({ ...a, type: inverse[a.type], to })
const participant = (from, a) => (purchaseRequest(a.type) ? from : a.to)
const nominal = (a) =>
  (a.shares ? a.shares + (a.shares === 1 ? ' share of ' : ' shares of ') : '') + BOARD[a.id].name
function motive(text) {
  // The price, lot, parties and status all come from the game.
  return text &&
    text.length <= 145 &&
    !/[\d◈%$€]|\b(complet\w*|(?:full|whole|entire) (?:set|group)|(?:can|lets me|able to) (?:build|stake)|controls?|owns|owned|majority|monopoly|locked|guarantee\w*|sign\w*|https?|www|buy|sell|pay|accept|decline|reject|deal|agree|unless|if|instead|credits?|shares?|confirm|offer|trade|Nova|Atlas|Echo)\b/i.test(
      text,
    )
    ? text
    : ''
}
function waitForFill(s, from, a) {
  return offerSeats(s.state, { ...a, from }).some((i) => s.tradeRemaining(i) > 0)
}
function economics(p, from, a) {
  const t = p.tiles[a.id]
  return JSON.stringify([
    p.marketIndex,
    t.owner,
    t.shares,
    t.level,
    t.cash,
    p.hotGroup,
    // Reconsider meaningful shifts in liquidity without consuming the
    // next local job on every single-share fill.
    Math.round(p.players[from].balance / 50),
    Math.round(p.players[a.to].balance / 50),
  ])
}

// One fair rotation among seats for local inference. Turn progression,
// dice and user input run independently. The host has one decision slot.
export function rivalDesk(s, { signal, enabled = () => true, now = () => performance.now() }) {
  const chat = s.social
  const outbound = (seat) => (chat.outboundQuotes || []).filter((q) => q.seat === seat)
  const reserved = (from, a) =>
    outbound(from).some((q) => q.action.id === a.id) ||
    outbound(a.to).some((q) => q.action.id === a.id)
  const seats = s.state.players
    .slice(1)
    .map((_, i) => ({ id: i + 1, trade: null, pitch: null, next: 'pitch' }))
  const threads = new Set(),
    checked = new WeakMap(),
    recent = []
  let cursor = 0,
    timer,
    running = false
  const active = () =>
    !signal.aborted &&
    s.local &&
    s.soloDeals &&
    !s.funded &&
    !s.earn &&
    !s.finished &&
    !s.deadline &&
    !s.recovery &&
    s.state.phase !== 'over' &&
    s.askAgent &&
    !s.orderPending &&
    !s.busy &&
    enabled()
  const feedback = (a, status) => {
    a.status = status
    a.label?.(status)
  }
  function remember(from, a, status) {
    const note = {
      from,
      to: a.to,
      id: a.id,
      shares: a.shares,
      buyer: participant(from, a),
      price: a.price,
      round: s.state.round,
      status,
    }
    recent.push(note)
    if (recent.length > 12) recent.shift()
    return note
  }
  function finish(t, status) {
    threads.delete(t)
    feedback(t, status)
    t.note.status = status
  }
  function post(from, a, sentence, why = '') {
    return chat.announce(from, '@' + s.names[a.to] + ', ' + sentence + (why ? ' ' + why : ''))
  }
  function broadcast(from, a, why, old) {
    const lot = nominal(a) + ' for ◈ ' + a.price + ' total'
    const body = old
      ? 'how about ' + lot + '?'
      : 'I’ll ' + (purchaseRequest(a.type) ? 'buy ' : 'sell you ') + lot + '.'
    const label = post(from, a, body, why)
    if (!label) return false
    if (old) finish(old, 'countered')
    const note = remember(from, a, 'proposed')
    const seen = old?.seen || new Set()
    seen.add(a.price)
    const thread = {
      from,
      a,
      note,
      seen,
      label: typeof label === 'function' ? label : null,
      reviewed: economics(s.state, from, a),
      time: now(),
    }
    threads.add(thread)
    feedback(thread, 'open')
    return true
  }
  function track(q) {
    const stamp = economics(s.state, q.seat, reverse(q.action, 0))
    const prev = checked.get(q)
    if (!prev) checked.set(q, { stamp, time: now() })
    return prev && now() - prev.time >= 3000 && prev.stamp !== stamp ? stamp : null
  }
  function next() {
    const p = s.state,
      time = now()
    // A counter replaces exactly one proposal. A changed funded balance is
    // a chance for its author to withdraw before the other bot accepts.
    for (const t of threads) {
      const { from, a } = t
      try {
        validateDeal(p, from, a)
      } catch {
        finish(t, 'expired')
        continue
      }
      const stamp = economics(p, from, a)
      if (stamp !== t.reviewed) return { type: 'review', seat: from, a, stamp, t }
      if (
        !chat.speakRemaining(a.to) &&
        time - t.time >= 600 &&
        !waitForFill(s, from, a) &&
        !reserved(from, a)
      )
        return { type: 'reply', seat: a.to, t }
    }
    for (const q of chat.pendingDeals) {
      const stamp = track(q)
      if (stamp) return { type: 'review', seat: q.seat, a: reverse(q.action, 0), stamp, q }
    }
    for (let i = 0; i < seats.length; i++) {
      const row = seats[cursor]
      cursor = (cursor + 1) % seats.length
      const seat = row.id
      const quiet = chat.speakRemaining(seat) > 0
      const exclude = [seat]
      if (chat.busyWith(seat)) {
        exclude.push(0)
        row.humanBusy = true
      } else if (row.humanBusy) {
        row.humanBusy = false
        row.pitch = null
      }
      for (const t of threads) {
        if (t.from === seat) exclude.push(t.a.to)
        else if (t.a.to === seat) exclude.push(t.from)
      }
      const partners = exclude.join(',')
      const pitch =
        !quiet &&
        exclude.length < p.players.length &&
        (row.pitch !== p || row.excluded !== partners)
      const trade = p.marketMode && row.trade !== p && !s.tradeRemaining(seat)
      if (!pitch && !trade) continue
      const type = trade && (!pitch || row.next === 'trade') ? 'trade' : 'pitch'
      row.next = type === 'pitch' ? 'trade' : 'pitch'
      return { type, seat, row, exclude }
    }
  }
  async function step() {
    if (running || !active()) return false
    const job = next()
    if (!job) return false
    const { seat, type, t, q, stamp, row } = job,
      p = s.state
    const fresh = () => active() && s.state === p
    let why = '',
      asked = false
    const table = {
      seat,
      local: true,
      me: 0,
      get state() {
        return s.state
      },
      auction: s.auction,
      tradeRemaining: s.tradeRemaining,
      recent,
      social: {
        get pendingDeals() {
          return [
            ...chat.pendingDeals.filter((q) => q.seat === seat),
            ...outbound(seat),
            ...[...threads]
              .filter((x) => x.from === seat || x.a.to === seat)
              .map((x) => ({ action: x.a })),
          ]
        },
      },
      askAgent(...args) {
        asked = true
        return type === 'trade'
          ? s.askAgent(...args)
          : s.askAgent(...args, (text) => {
              why = motive(text)
            })
      },
    }
    running = true
    try {
      if (type === 'review') {
        const result = await reviewOffer(table, seat, job.a, signal)
        if (!fresh()) return asked
        if (q && chat.pendingDeals.includes(q)) {
          checked.set(q, { stamp, time: now() })
          if (result === 'retract') chat.withdraw(q)
        } else if (t && threads.has(t)) {
          t.reviewed = stamp
          if (result === 'retract') finish(t, 'retracted')
        }
      } else if (type === 'reply') {
        const { from, a } = t
        const decision = await respondToDeal(table, from, a, signal, true)
        if (!fresh() || !threads.has(t) || chat.speakRemaining(seat) || reserved(from, a))
          return asked
        if (decision === 'accept') {
          if (waitForFill(s, from, a)) return asked
          validateDeal(p, from, a)
          // There is no await between checking the open status and claiming
          // the offer. The session also compares the exact signed snapshot.
          threads.delete(t)
          try {
            await s.settleDeal(from, a, p)
          } catch (e) {
            finish(t, 'expired')
            throw e
          }
          finish(t, 'traded')
          if (!signal.aborted)
            post(
              seat,
              { to: from },
              'agreed. ' +
                nominal(a) +
                ' traded for ◈ ' +
                a.price +
                ' · signed #' +
                String(s.evidence.sequence).padStart(3, '0') +
                '.',
              why,
            )
        } else if (decision === 'decline' || t.seen.has(decision.price)) {
          if (post(seat, { to: from }, 'I’ll pass.', why)) finish(t, 'declined')
        } else {
          const counter = reverse(decision, from)
          validateDeal(p, seat, counter)
          broadcast(seat, counter, why, t)
        }
      } else if (type === 'pitch') {
        const a = await proposeDeal(table, signal, job.exclude)
        if (!fresh()) return asked
        row.pitch = p
        row.excluded = job.exclude.join(',')
        if (!a || chat.speakRemaining(seat) || reserved(seat, a)) return asked
        if (a.to === 0) {
          const offer = makeQuote(
            s,
            seat,
            {
              side: purchaseRequest(a.type) ? 'sell' : 'buy',
              id: a.id,
              shares: a.shares ?? 100,
              price: a.price,
            },
            p,
          )
          if (chat.propose(offer, dealMessage(offer, why))) {
            remember(seat, a, 'proposed')
            row.humanBusy = true
            track(offer)
          }
        } else broadcast(seat, a, why)
      } else {
        let order
        try {
          await chooseAgentOrder(table, signal)
          order = table.agentOrder?.order
        } catch (e) {
          if (!fresh()) throw e
          order = marketBotOrder(p, seat)
        }
        if (!fresh()) return asked
        row.trade = p
        if (
          order &&
          !s.tradeRemaining(seat) &&
          !table.social.pendingDeals.some((x) => x.action.id === order.id)
        )
          await s.submitBotOrder(order, p)
      }
      return asked
    } finally {
      running = false
    }
  }
  async function cycle() {
    if (signal.aborted || s.finished) return
    let delay = 350
    try {
      const at = now()
      const consulted = await step()
      if (consulted) delay = Math.max(350, 1450 - (now() - at))
    } catch {
      // A simultaneous signed move makes an answer stale. Retry on the
      // next snapshot. Unavailable inference never accepts a negotiation.
      delay = 1250
    }
    if (!signal.aborted && !s.finished) timer = setTimeout(cycle, delay)
  }
  function start() {
    timer = setTimeout(cycle, 900)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        for (const t of threads) finish(t, 'withdrawn')
      },
      { once: true },
    )
  }
  return { step, start }
}
