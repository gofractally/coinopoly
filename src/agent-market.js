// Advice is local and optional. Every selectable order comes from an exact
// engine quote. A response is only an index, never an amount or an account.
import {
  BOARD,
  GROUPS,
  MARKET_BATCH_LIMIT,
  applyAction,
  auctionCost,
  listPrice,
  marketBotOrder,
  marketCash,
  marketScores,
  marketShares,
  quoteOrder,
  rent,
} from './engine.js'

const purpose =
  'Choose one relay trade for your seat or HOLD. Maximize closing credits. Compare immediate score change with future dividends, control and cash for rent. Avoid paying fees for a negligible benefit.'
const credits = (n) => n.toFixed(2)

// Expected visits on the next roll of each opponent who has a turn left.
// No future rolls, history or hidden orders enter the model request.
function traffic(state, seat, id) {
  return (
    state.players.reduce((sum, p, i) => {
      const rollsNext =
        i > state.turn ||
        (i === state.turn &&
          (state.phase === 'roll' ||
            state.offer?.returnPhase === 'roll' ||
            state.auction?.returnPhase === 'roll'))
      if (i === seat || (state.round === state.maxRounds && !rollsNext)) return sum
      const distance = (id - p.position + BOARD.length) % BOARD.length
      if (p.locked && distance % 2) return sum
      return sum + Math.max(0, 6 - Math.abs(distance - 7))
    }, 0) / 36
  )
}

function pending(s) {
  const ids = new Set([s.reserved, s.social?.pendingDeal?.action?.id])
  for (const deal of s.social?.pendingDeals || []) ids.add(deal?.action?.id)
  return ids
}

// The live auction side channel can reserve a bid not yet visible in
// the signed snapshot. Never disclose other bidders' amounts in the menu.
function available(s, state, seat) {
  const live = state.auction ? (s.auction?.eligible?.[seat] ?? s.auction?.bids?.[seat] ?? 0) : 0
  const signed = state.auction?.bidder === seat ? state.auction.bid : 0
  const extra = Math.max(0, auctionCost(state, live) - auctionCost(state, signed))
  return Math.max(0, Math.round((marketCash(state, seat) - extra) * 100) / 100)
}

function menu(state, seat, reserved, cash) {
  const score = marketScores(state)[seat]
  const orders = [null]
  const options = ['HOLD · no trade']
  const offered = new Set()
  const networks = new Map()
  let size = purpose.length + options[0].length
  const titles = BOARD.filter((t) => t.kind === 'property' && !reserved.has(t.id)).map((t) => {
    const tile = state.tiles[t.id]
    return { t, tile, held: tile.shares[seat], visits: traffic(state, seat, t.id) }
  })
  titles.sort(
    (a, b) =>
      Number(b.tile.issued) - Number(a.tile.issued) || b.visits - a.visits || a.t.id - b.t.id,
  )
  function add(id, quantity) {
    if (options.length >= 40 || !quantity || reserved.has(id) || offered.has(id + ':' + quantity))
      return
    const { t, tile, held, visits } = titles.find((x) => x.t.id === id)
    if (
      marketShares(state, id, seat) + quantity < 0 ||
      tile.inventory - quantity < (tile.issued ? 1 : 2)
    )
      return
    offered.add(id + ':' + quantity)
    let quote
    try {
      quote = quoteOrder(state, id, seat, quantity)
    } catch {
      return
    }
    const buying = quantity > 0
    // Keep at least the price of bail in ready cash after discretionary buys.
    if (buying && cash - quote.total < 25) return
    const order = { seat, id, quantity, limit: quote.limit }
    // Use the rules themselves for the preview, including rounding, staking
    // refunds, redistribution to exchange owners and the title's actual backing.
    const after = applyAction(state, {
      type: 'market',
      orders: state.players.map((_, i) => (i === seat ? order : null)),
    })
    if (!after.lastBatch[seat]?.filled) return
    const diff = marketScores(after)[seat] - score
    const line =
      (buying ? 'BUY ' : 'SELL ') +
      Math.abs(quantity) +
      ' ' +
      t.symbol +
      (buying ? ' pay ' : ' receive ') +
      credits(quote.total) +
      ' incl fee ' +
      credits(quote.fee) +
      ', own ' +
      (held + quantity) +
      '%, close ' +
      (diff > 0 ? '+' : '') +
      credits(diff)
    if (size + line.length + 5 > 3800) return
    size += line.length + 5
    options.push(line)
    orders.push(order)
    networks.set(
      id,
      [
        t.symbol,
        t.name,
        GROUPS[t.group].name,
        held,
        tile.inventory,
        tile.issued ? 'yes' : 'no',
        listPrice(state, id),
        rent(state, id),
        visits.toFixed(2),
      ].join(' | '),
    )
  }
  const policy = marketBotOrder(state, seat)
  if (policy) add(policy.id, policy.quantity)
  // Always represent both sides of a portfolio before adding larger lots.
  for (const { t, held } of titles) if (held) add(t.id, -1)
  for (const { t } of titles) add(t.id, 1)
  for (const { t, held } of titles) {
    if (held > 1) add(t.id, -Math.min(4, held))
    if (held > 81) add(t.id, 81 - held)
    if (held > 0 && held < 80) add(t.id, 81 - held)
  }
  for (const { t, held } of titles) {
    add(t.id, 3)
    if (held >= 10) add(t.id, -10)
    add(t.id, 7)
  }
  const context = [
    'Coinopoly Market Mode. Round ' +
      state.round +
      '/' +
      state.maxRounds +
      '. Available cash ' +
      credits(cash) +
      ', closing score now ' +
      credits(score) +
      ', market index ' +
      credits(state.marketIndex * 100) +
      '.',
    '100 shares per network. Keep 81+ in all three of a color to build. Before the 80-share title is issued, rent is only potential. Issued rent follows shares.',
    'A 3% fee goes to exchange owners. Pay/receive is net. Close is the change in your score if liquidated immediately. Visits estimates rivals landing on their next rolls.',
    'Symbol | network | color | yours | relay | title issued | list | rent | visits',
    ...networks.values(),
  ].join('\n')
  if (context.length > 3200) throw Error('Market snapshot exceeds model limit')
  return { context, options, orders }
}

export async function chooseAgentOrder(s, signal) {
  signal?.throwIfAborted()
  const state = s.state,
    ask = s.askAgent,
    seat = s.seat ?? state?.actor
  if (
    !s.local ||
    !state?.marketMode ||
    typeof ask !== 'function' ||
    state.phase === 'over' ||
    s.me !== 0 ||
    s.funded ||
    s.earn ||
    s.deadline ||
    s.recovery ||
    !Number.isInteger(seat) ||
    !state.players[seat] ||
    seat === s.me ||
    s.finished ||
    s.busy ||
    s.orderPending ||
    s.tradeRemaining?.(seat) ||
    state.marketBatches[seat] >= MARKET_BATCH_LIMIT ||
    s.agentOrder?.state === state
  )
    return false
  if (
    s.seat === undefined &&
    state.phase === 'end' &&
    state.round === state.maxRounds &&
    seat === state.players.length - 1
  ) {
    s.agentOrder = { state, order: null }
    return false
  }
  const { context, options, orders } = menu(state, seat, pending(s), available(s, state, seat))
  if (orders.length === 1) {
    s.agentOrder = { state, order: null }
    return false
  }
  const index = await ask.call(s, seat, purpose, context, options, signal)
  signal?.throwIfAborted()
  if (
    s.state !== state ||
    (s.seat ?? state.actor) !== seat ||
    s.askAgent !== ask ||
    s.finished ||
    s.busy ||
    s.orderPending ||
    s.tradeRemaining?.(seat) ||
    s.agentOrder?.state === state
  )
    return false
  if (!Number.isSafeInteger(index) || index < 0 || index >= orders.length)
    throw Error('Invalid relay choice')
  const order = orders[index]
  if (
    order &&
    (pending(s).has(order.id) || (order.quantity > 0 && order.limit > available(s, state, seat)))
  )
    return false
  s.agentOrder = { state, order }
  return true
}
