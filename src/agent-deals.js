// Off-board, solo negotiations. The model picks one numbered action. The
// caller still owns player consent, signing and committing the agreed deal.
import {
  BOARD,
  GROUPS,
  auctionCost,
  isAsset,
  marketSpot,
  purchaseRequest,
  rent,
  sellValue,
  sharesOf,
  validateDeal,
} from './engine.js'

const seats = ['Human', 'Nova', 'Atlas', 'Echo']
const types = new Set(['offer', 'buyAsset', 'sellShares', 'buyShares'])
const penny = (n) => Math.round(100 * n) / 100
const price = (p, n) => (p.marketMode ? penny(n) : Math.round(n))
const minimum = (p, a) => (p.marketMode ? (a.shares ? 0.02 : 0.01) : 1)

function practice(s) {
  if (!s.local || s.me !== 0 || s.funded || s.earn || s.recovery || s.deadline)
    throw Error('Solo practice only.')
  return s.state
}

function reserved(s, id) {
  return (
    id === s.reserved ||
    id === s.social?.pendingDeal?.action?.id ||
    s.social?.pendingDeals?.some((q) => q?.action?.id === id)
  )
}

// Chat and counteroffers can continue during the five-second interval.
// The session rechecks both clocks before committing an accepted trade.
function legal(s, p, from, a) {
  if (!a || !types.has(a.type) || s.finished || p.phase === 'over') return false
  try {
    const after = validateDeal(p, from, a)
    const { buyer } = parties(from, a)
    const live = p.auction ? (s.auction?.eligible?.[buyer] ?? s.auction?.bids?.[buyer] ?? 0) : 0
    return after.players[buyer].balance >= auctionCost(p, live)
  } catch {
    return false
  }
}

function context(p, actor, recent) {
  const lines = [
    'Coinopoly solo practice. You play ' +
      seats[actor] +
      '. Round ' +
      p.round +
      '/' +
      p.maxRounds +
      '. Highest closing credits wins. Hot color: ' +
      GROUPS[p.hotGroup].name +
      '.',
    p.marketMode
      ? 'Share trades cost each party 3% rounded up. Closing reserve and stake refunds go to players by relative holdings. Keep 81+ shares in each network of the color to build.'
      : 'Closing refunds for titles and nodes are split by shares. Need all 100 shares of each network in a group of three to build.',
    'Prices are total credits per lot, before fees. Closing value uses current reserves or refunds. Projected rent is an estimate for that lot over the remaining rounds. Matching venues increase their charges.',
    'Controls 0/3, 1/3 or 2/3 means the buyer has no set after the trade. Keep the chat line about your own cash or income goals. Leave out claims about ownership or sets.',
  ]
  if (recent?.length) {
    lines.push(
      'Recent negotiations. Avoid repeating pitches or reversing a recent trade without a clear gain. Only traded means a confirmed sale.',
    )
    for (const a of recent.slice(-4)) {
      const seller = a.buyer === a.to ? a.from : a.to
      lines.push(
        'Round ' +
          a.round +
          ' ' +
          a.status +
          ' · ' +
          seats[a.buyer] +
          ' buying ' +
          (a.shares ? a.shares + '% of ' : '') +
          BOARD[a.id].name +
          ' from ' +
          seats[seller] +
          ' for ' +
          a.price,
      )
    }
  }
  for (const [i, player] of p.players.entries()) {
    const positions = BOARD.filter((t) => isAsset(t) && sharesOf(p, t.id, i)).map(
      (t) => t.symbol + ' ' + sharesOf(p, t.id, i) + '%',
    )
    lines.push(
      seats[i] +
        ': ' +
        player.balance +
        ' credits, space ' +
        player.position +
        (player.locked ? ' (locked)' : '') +
        ', holdings ' +
        (positions.join(', ') || 'none'),
    )
  }
  return lines.join('\n').slice(0, 3200)
}

function parties(from, a) {
  return purchaseRequest(a.type) ? { buyer: from, seller: a.to } : { buyer: a.to, seller: from }
}

// Like the engine's bidding policy, estimate the next visit from the public
// dice distribution, then spread later visits uniformly over the board.
function estimate(p, from, a) {
  const { id } = a
  const { buyer, seller } = parties(from, a)
  const quantity = a.shares ?? 100
  const tile = p.tiles[id]
  // Before landing the bank's 80 title shares are outside the player pool.
  // Only the actual private holders divide the funded cash on liquidation.
  const circulating = p.marketMode && tile.shares ? tile.shares.reduce((sum, n) => sum + n, 0) : 100
  const closing = circulating ? (sellValue(p, id) * quantity) / circulating : 0
  // A transferred title may lose its current set bonus, or join a better
  // group. Model this on a shallow copy only for pricing, never for settlement.
  let operator = tile.owner
  if (!tile.shares) operator = buyer
  else if (tile.owner >= 0) {
    const holdings = tile.shares.slice()
    holdings[seller] -= quantity
    holdings[buyer] += quantity
    if (p.marketMode && holdings[buyer] > 80) operator = buyer
    else if (!holdings[operator]) operator = holdings.indexOf(Math.max(...holdings))
  }
  let after = p
  if (operator !== tile.owner) {
    after = { ...p, tiles: p.tiles.slice() }
    after.tiles[id] = { ...tile, owner: operator }
  }
  const income = operator < 0 ? 0 : rent(after, id, 7)
  let visits = 0
  for (const [i, player] of p.players.entries()) {
    const preRoll =
      p.phase === 'roll' || p.offer?.returnPhase === 'roll' || p.auction?.returnPhase === 'roll'
    const turns = p.maxRounds - p.round + Number(i > p.turn || (i === p.turn && preRoll))
    if (!turns || i === buyer) continue
    const d = (id - player.position + BOARD.length) % BOARD.length
    const next = player.locked && d % 2 ? 0 : Math.max(0, 6 - Math.abs(7 - d)) / 36
    visits += next + (turns - 1) / BOARD.length
  }
  const value = closing + (income * visits * quantity) / 100
  const need = p.marketMode ? 81 : 100
  const set = BOARD.filter((t) => t.kind === 'property' && t.group === BOARD[id].group)
  const controlled = set.filter(
    (t) => sharesOf(p, t.id, buyer) + (t.id === id ? quantity : 0) >= need,
  ).length
  const completes = controlled === 3 && sharesOf(p, id, buyer) < need
  const breaks =
    set.length > 0 &&
    sharesOf(p, id, seller) - quantity < need &&
    set.every((t) => sharesOf(p, t.id, seller) >= need)
  return { buyer, seller, closing, value, controlled, completes, breaks }
}

function describe(p, from, a) {
  const { buyer, seller, closing, value, controlled, completes, breaks } = estimate(p, from, a)
  const t = BOARD[a.id]
  const lot = a.shares
    ? a.shares + (a.shares === 1 ? ' share of ' : ' shares of ')
    : 'whole title of '
  const group = t.kind === 'property' ? GROUPS[t.group].name : t.kind
  const spot = p.marketMode && a.shares ? ', spot ' + penny(marketSpot(p, a.id)) + '/share' : ''
  return (
    seats[buyer] +
    ' buys ' +
    lot +
    t.name +
    ' (' +
    group +
    ') from ' +
    seats[seller] +
    ' for ' +
    a.price +
    ' credits total. Closing value ' +
    penny(closing) +
    ', projected rent ' +
    penny(value - closing) +
    spot +
    (t.kind === 'property' ? ', buyer controls ' + controlled + '/3 after' : '') +
    (completes ? ', completes buyer set' : '') +
    (breaks ? ', breaks seller set' : '')
  )
}

function shortlist(s, p, from, excluded) {
  // Generate from actual positions, independent of the active turn menu.
  // Listed networks use whole shares. Every price still gets a dry run.
  const templates = []
  for (const { id } of BOARD.filter(isAsset)) {
    if (reserved(s, id) || p.auction?.id === id || p.offer?.id === id) continue
    const held = sharesOf(p, id, from)
    for (let to = 0; to < p.players.length; to++) {
      if (to === from || excluded.has(to)) continue
      const theirs = sharesOf(p, id, to)
      if (p.tiles[id].shares) {
        const lot = p.marketMode ? 20 : 25
        if (held) templates.push({ type: 'sellShares', id, to, shares: Math.min(lot, held) })
        if (theirs) templates.push({ type: 'buyShares', id, to, shares: Math.min(lot, theirs) })
      } else if (held === 100) templates.push({ type: 'offer', id, to })
      else if (theirs === 100) templates.push({ type: 'buyAsset', id, to })
    }
  }
  const ranked = []
  for (const a of templates) {
    const { buyer, seller } = parties(from, a)
    const repeated = s.recent?.some(
      (r) =>
        r.id === a.id &&
        p.round - r.round <= 1 &&
        ((a.to === 0 && r.to === 0) ||
          (r.to === from && r.from === a.to) ||
          (r.to === a.to && r.from === from)),
    )
    const buyerCash = p.players[buyer].balance
    const sellerCash = p.players[seller].balance
    const owned = sharesOf(p, a.id, seller)
    const target = (p.marketMode ? 81 : 100) - sharesOf(p, a.id, buyer)
    // Offer the exact control deficit when possible, a block, or a small
    // minority stake. Also include any surplus above the control threshold.
    const lots = a.shares
      ? new Set([target, a.shares, Math.min(owned, 5), owned - (p.marketMode ? 81 : 100), 1])
      : [null]
    for (const n of lots) {
      if (n !== null && (n < 1 || n > owned || n > (p.marketMode ? 99 : 100))) continue
      const action = n === null ? { ...a } : { ...a, shares: n }
      const { value, closing, completes, breaks } = estimate(p, from, action)
      const asking = from === seller
      const factor = asking ? (sellerCash < 90 ? 0.96 : 1.06) : completes ? 1.06 : 0.94
      const gross = price(p, Math.max(closing, value * factor))
      action.price = Math.max(minimum(p, action), gross)
      const cents = Math.round(action.price * 100)
      const fee = p.marketMode && n !== null ? Math.ceil((3 * cents) / 100) : 0
      if (cents + fee > Math.round(buyerCash * 100)) continue
      const score =
        (repeated ? -45 : 0) +
        (completes ? 100 : 0) +
        (sellerCash < 90 ? 55 : 0) -
        (breaks ? 35 : 0) +
        (buyerCash - action.price < 80 ? -25 : 0) +
        Math.min(30, value - closing) +
        (n === target ? 10 : 0) +
        (n === null ? 5 : 0)
      ranked.push({ action, score })
    }
  }
  ranked.sort((a, b) => b.score - a.score)
  // Preserve a choice of partners and directions even on a crowded board.
  const first = [],
    rest = [],
    seen = new Set()
  for (const { action } of ranked) {
    const key = action.to + ':' + action.type
    if (seen.has(key)) rest.push(action)
    else first.push(action)
    seen.add(key)
  }
  const out = []
  for (const a of first.concat(rest)) {
    if (legal(s, p, from, a)) out.push(a)
    if (out.length >= 12) break
  }
  return out
}

async function choose(s, p, actor, purpose, options, signal) {
  signal?.throwIfAborted()
  if (!Number.isInteger(actor) || !seats[actor] || actor === 0 || !p.players[actor])
    throw Error('Computer opponent required.')
  if (purpose.length + options.join('\n').length > 4400) throw Error('Negotiation too long.')
  const count = options.length
  const selected = await s.askAgent(actor, purpose, context(p, actor, s.recent), options, signal)
  signal?.throwIfAborted()
  if (!Number.isInteger(selected) || selected < 0 || selected >= count)
    throw Error('Unknown deal choice.')
  if (s.state !== p || s.finished || s.deadline || s.recovery)
    throw Error('Board changed during negotiation.')
  return selected
}

export async function proposeDeal(s, signal, excludedSeats = []) {
  signal?.throwIfAborted()
  const p = practice(s)
  const from = s.seat ?? p.actor
  if (s.finished || p.phase === 'over' || !Number.isInteger(from) || !from || !p.players[from])
    return null
  const options = shortlist(s, p, from, new Set(excludedSeats))
  if (!options.length) return null
  const i = await choose(
    s,
    p,
    from,
    'Select a concrete opening offer as ' +
      seats[from] +
      '. Seek a useful trade to improve income or raise cash. Consider likely acceptance and preserve rent money. Pass if none makes sense. No trade has happened.',
    [...options.map((a) => 'PROPOSE: ' + describe(p, from, a)), 'PASS: make no offer.'],
    signal,
  )
  if (i === options.length) return null
  if ((s.seat ?? p.actor) !== from || reserved(s, options[i].id) || !legal(s, p, from, options[i]))
    throw Error('Offer no longer available.')
  return options[i]
}

async function reply(s, from, offer, signal, allowCounter, author, originalPrice) {
  signal?.throwIfAborted()
  const p = practice(s)
  if (!legal(s, p, from, offer)) throw Error('Offer no longer available.')
  const actor = author ? from : offer.to
  const { seller, value } = estimate(p, from, offer)
  const selling = actor === seller
  const actions = ['accept']
  const options = ['ACCEPT: ' + describe(p, from, offer)]
  if (allowCounter) {
    const step = p.marketMode ? 0.01 : 1
    const adjusted = offer.price * (selling ? 1.1 : 0.9)
    const target = selling ? Math.max(value, adjusted) : Math.min(value, adjusted)
    const next = selling ? offer.price + step : offer.price - step
    const bids = new Set([target, (target + offer.price) / 2, next].map((x) => price(p, x)))
    for (const amount of bids) {
      if (options.length >= 3) break
      if (amount === offer.price || amount < minimum(p, offer)) continue
      const counter = { ...offer, price: amount }
      if (!legal(s, p, from, counter)) continue
      actions.push(counter)
      options.push('COUNTER: ' + describe(p, from, counter))
    }
  }
  actions.push('decline')
  options.push('DECLINE: no trade.')
  const i = await choose(
    s,
    p,
    actor,
    'You are ' +
      seats[actor] +
      ', the ' +
      (selling ? 'seller' : 'buyer') +
      '. Review this ' +
      (author
        ? 'counteroffer' + (originalPrice ? ' against your original price of ' + originalPrice : '')
        : 'offer') +
      '. Choose the terms that help your final balance. Account for income, set control, fees and available cash. Nothing is executed.',
    options,
    signal,
  )
  if (!legal(s, p, from, typeof actions[i] === 'string' ? offer : actions[i]))
    throw Error('Offer no longer available.')
  return actions[i]
}

// A counter is always expressed as the original author's action, never a
// reversed sale. Only that author can then agree to the revised terms.
export function respondToDeal(s, from, offer, signal, allowCounter = true) {
  return reply(s, from, offer, signal, allowCounter, false)
}
export function confirmCounter(s, from, counter, signal, originalPrice) {
  return reply(s, from, counter, signal, false, true, originalPrice)
}

// Reconsider only an opponent's own standing offer. A human can never lose
// their offer by delegating someone else's review to the model.
export async function reviewOffer(s, from, action, signal) {
  signal?.throwIfAborted()
  const p = practice(s)
  if (from === s.me) return 'keep'
  if (!Number.isInteger(from) || !p.players[from]) throw Error('Computer opponent required.')
  if (!legal(s, p, from, action)) return 'retract'
  const role = parties(from, action).buyer === from ? 'buyer' : 'seller'
  const i = await choose(
    s,
    p,
    from,
    'You are ' +
      seats[from] +
      ', the ' +
      role +
      '. Review your own open offer against current prices, holdings, future rent and fees. Keep it if it still benefits you. Retract it if the economics have changed against you. No sale has taken place.',
    ['KEEP: ' + describe(p, from, action), 'RETRACT: withdraw your open offer without trading.'],
    signal,
  )
  return i === 1 || !legal(s, p, from, action) ? 'retract' : 'keep'
}
