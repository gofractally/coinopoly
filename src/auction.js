import { auctionWinner, auctionLimit, auctionCost, botAuctionBid, marketCash } from './engine.js'
import { bidMenu } from './agent-bid.js'

const WINDOW = 10_000,
  EXTENSION = 5_000,
  MAX_DURATION = 60_000
const cents = (n) => Math.round(n * 100)
const requireBid = (ok, message) => {
  if (!ok) throw Error(message)
}

// Interim offers travel directly over the authenticated seat channels. The
// opening state hash keeps this lot distinct from a later auction of the same
// title. Only the agreed vector is proposed for unanimous state signatures.
export function createAuction({ s, head, send, submit, change, now = () => performance.now() }) {
  let live = null,
    timer,
    closed = false
  s.auction = null
  const state = () => head().data.state
  const online = () => (s.local || s.connected) && !s.finished && !s.deadline && !s.recovery
  const stop = () => {
    clearTimeout(timer)
    const previous = live
    live = null
    s.auction = null
    for (const bot of previous?.bots || []) bot.request?.abort()
  }
  function wake(delay) {
    clearTimeout(timer)
    timer = setTimeout(tick, Math.max(0, Math.ceil(delay)))
  }

  // Ask each eligible solo seat independently against the same public
  // opening. A provider may queue internally. Never wait on one seat to
  // dispatch another, and never grant extra auction time to the provider.
  function consult(a) {
    if (a.consulted || !a.bots.length) return
    a.consulted = true
    const ask = s.askAgent
    if (typeof ask !== 'function' || now() >= a.cutoff) return
    a.provider = ask
    const p = state()
    for (const bot of a.bots) {
      if (live !== a || !online() || now() >= a.cutoff) break
      const menu = bidMenu(p, bot.i, bot.amount)
      if (!menu) continue
      const request = new AbortController()
      bot.request = request
      bot.at = a.cutoff
      const done = (index) => {
        if (a !== live || bot.request !== request || request.signal.aborted) return
        bot.request = null
        bot.at = bot.ready
        if (
          now() < a.cutoff &&
          online() &&
          s.askAgent === ask &&
          Number.isSafeInteger(index) &&
          index >= 0 &&
          index < menu.amounts.length
        )
          bot.amount = menu.amounts[index]
        wake(0)
      }
      try {
        const result = ask(bot.i, menu.purpose, menu.context, menu.options, request.signal)
        Promise.resolve(result).then(done, () => done(null))
      } catch {
        done(null)
      }
    }
  }

  function cancelChoice(bot) {
    bot.request?.abort()
    bot.request = null
    bot.at = bot.ready
  }
  function fallback(a) {
    a.provider = null
    for (const bot of a.bots) {
      if (a.final[bot.i]) continue
      cancelChoice(bot)
      bot.amount = botAuctionBid(state(), bot.i)
    }
  }
  // Deduct a simultaneous share purchase before making a new offer. Search
  // whole cents because an IPO fee can round up to the next cent.
  function personalLimit(p) {
    const order = s.queuedOrder
    const limit = auctionLimit(p, s.me)
    if (!p.marketMode || !(order?.quantity > 0)) return limit
    const available = cents(marketCash(p, s.me)) - cents(order.limit)
    let lo = 0,
      hi = cents(limit)
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      if (cents(auctionCost(p, mid / 100)) <= available) lo = mid
      else hi = mid - 1
    }
    return lo / 100
  }
  // Crossing market messages can change a seat's budget. Keep the original
  // offers and derive the same eligible vector on every signed parent state.
  function eligible(p) {
    return live.bids.map((amount, i) => (amount <= auctionLimit(p, i) ? amount : 0))
  }
  function snapshot() {
    const p = state(),
      a = live,
      bids = eligible(p)
    const high = auctionWinner(p, bids)
    const minimum =
      high < 0 ? p.auction.price : p.marketMode ? (cents(bids[high]) + 1) / 100 : bids[high] + 1
    s.auction = {
      id: p.auction.id,
      hash: a.hash,
      bids: a.bids.slice(),
      eligible: bids,
      final: a.final.slice(),
      high,
      minimum,
      limit: personalLimit(p),
      reserved: auctionCost(p, bids[s.me]),
      deadline: Math.round(a.epoch + a.until),
      closing: a.final.every(Boolean),
      error: a.error,
    }
  }
  function announce() {
    const a = live
    if (!a || s.local) return
    try {
      send({ type: 'auctionBid', auction: a.hash, amount: a.bids[s.me], final: a.final[s.me] })
      a.unsent = false
    } catch (e) {
      // A broken channel must never turn into an inferred pass. Retry the
      // same or higher offer, preserving a final declaration once made.
      if (a !== live) return
      a.unsent = true
      a.error = e.message
      snapshot()
      change()
    }
  }
  function apply(i, amount, final) {
    const a = live
    const previous = Math.max(...s.auction.eligible)
    a.bids[i] = amount
    a.final[i] = final
    if (amount > previous && amount <= auctionLimit(state(), i)) {
      a.until = Math.min(a.end, Math.max(a.until, now() + EXTENSION))
    }
    snapshot()
    wake(0)
    change()
  }
  s.bid = (amount) => {
    requireBid(live && online() && !live.final[s.me] && now() < live.until, 'Bidding has closed.')
    const p = state()
    if (amount !== 0) {
      requireBid(
        valid(p, amount) && amount >= s.auction.minimum && amount > live.bids[s.me],
        'Enter a higher bid with the correct precision.',
      )
      requireBid(amount <= personalLimit(p), 'This bid exceeds your available cash.')
    }
    // A pass locks the offer already made. It cannot withdraw a winning bid.
    apply(s.me, amount || live.bids[s.me], amount === 0)
    announce()
  }
  s.checkAuctionOrder = (order) => {
    if (!live || order?.quantity <= 0) return
    const p = state()
    requireBid(
      cents(order.limit) + cents(s.auction.reserved) <= cents(marketCash(p, s.me)),
      'Part of your cash is reserved for the auction.',
    )
  }
  function valid(p, n) {
    return (
      typeof n === 'number' &&
      n >= p.auction.price &&
      (p.marketMode
        ? Number.isSafeInteger(cents(n)) && cents(n) / 100 === n
        : Number.isSafeInteger(n))
    )
  }
  function receive(i, m) {
    if (!live || m.auction !== live.hash) return false
    requireBid(
      !s.local &&
        Number.isInteger(i) &&
        i >= 0 &&
        i < live.bids.length &&
        i !== s.me &&
        i !== state().auction.seller,
      'Wrong auction seat.',
    )
    const { amount, final } = m
    requireBid(
      m.type === 'auctionBid' &&
        typeof final === 'boolean' &&
        (valid(state(), amount) || (final && amount === 0)),
      'Invalid auction offer.',
    )
    // The seat, not a packet field, identifies the bidder. A delayed lesser
    // offer does not undo a raise, even if the final packet arrived first.
    const seen = live.bids[i]
    if (!final && amount <= seen) return true
    if (live.final[i] && final && amount === seen) return true
    requireBid(!live.final[i] && amount >= seen, 'Conflicting final auction bid.')
    apply(i, amount, final)
    return true
  }
  function validate(action) {
    if (action.type !== 'award') {
      requireBid(!live || !['bid', 'pass'].includes(action.type), 'Use the live auction.')
      return true
    }
    requireBid(
      live && Array.isArray(action.bids) && action.bids.length === live.bids.length,
      'No matching live auction.',
    )
    if (!live.final.every(Boolean)) return false
    const bids = eligible(state())
    requireBid(
      bids.every((value, i) => value === action.bids[i]),
      'Auction totals disagree.',
    )
    return true
  }
  async function award(a) {
    if (a.awarding || (!s.local && state().actor !== s.me)) return
    if (s.busy) {
      if (now() < a.end + WINDOW) wake(80)
      return
    }
    a.awarding = true
    const parent = head()
    try {
      await submit({ type: 'award', bids: eligible(state()) })
    } catch (e) {
      if (live !== a || !online()) return
      a.awarding = false
      // Re-evaluate after a crossing signed trade. Never replace the head of
      // an unacknowledged proposal with a second, competing award.
      if (head() !== parent || s.busy || /pending move|wait for|busy/i.test(e.message)) {
        if (now() < a.end + WINDOW) return wake(100)
      }
      a.error = e.message
      snapshot()
      change()
    }
  }
  function tick() {
    const a = live
    if (!a || closed) return
    if (s.finished || s.deadline || s.recovery) return stop()
    if (!online()) {
      if (now() < a.end + WINDOW) wake(500)
      return
    }
    // A restored solo table can attach its provider after signed replay.
    consult(a)
    if (a.provider && a.provider !== s.askAgent) fallback(a)
    const t = now()
    if (a.unsent) announce()
    for (const bot of a.bots) {
      if (!a.final[bot.i] && t >= bot.at) {
        cancelChoice(bot)
        apply(bot.i, bot.amount, true)
        if (live !== a) return
      }
    }
    const last = s.auction.high === s.me && a.final.every((done, i) => done || i === s.me)
    if (!a.final[s.me] && (last || t >= a.until)) {
      apply(s.me, a.bids[s.me], true)
      announce()
    }
    if (a.unsent) {
      if (t < a.end + WINDOW) wake(500)
      return
    }
    if (a.final.every(Boolean)) return void award(a)
    const due = a.bots.filter((b) => !a.final[b.i]).map((b) => b.at)
    if (!a.final[s.me]) due.push(a.until)
    if (due.length) wake(Math.min(...due) - t)
    // Never convert a silent remote seat into a pass on our own clock.
  }
  function commit(next) {
    if (closed) return
    const p = next.data.state,
      lot = p.auction
    if (next.proof.final || !lot || p.phase !== 'auction' || lot.bids || lot.bidder !== -1)
      return stop()
    if (!live || (next.auctionOpening && live.hash !== next.auctionOpening.hash)) {
      stop()
      const start = now()
      live = {
        hash: next.auctionOpening?.hash || next.proof.hash,
        bids: p.players.map(() => 0),
        final: p.players.map((_, i) => i === lot.seller),
        until: start + WINDOW,
        cutoff: start + WINDOW / 2,
        end: start + MAX_DURATION,
        epoch: Date.now() - start,
        bots: [],
        awarding: false,
        error: '',
      }
      if (s.local)
        p.players.forEach((_, i) => {
          if (i !== s.me && i !== lot.seller) {
            const ready = start + 650 + 300 * live.bots.length
            live.bots.push({ i, amount: botAuctionBid(p, i), at: ready, ready })
          }
        })
    } else if (live.provider && live.parent !== next.proof.hash) {
      // A crossing trade changed the signed budget. Preserve finalized
      // offers and discard any pending model choice for the older state.
      fallback(live)
    }
    live.parent = next.proof.hash
    snapshot()
    wake(0)
    if (s.local && typeof s.askAgent === 'function') consult(live)
  }
  function close() {
    closed = true
    stop()
  }
  return { commit, receive, validate, close, checkOrder: s.checkAuctionOrder }
}
