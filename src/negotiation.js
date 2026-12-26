// The only model-controlled outcome here is a proposed trade. Consent, asset
// transfers, fees and signatures stay in the ordinary game action pipeline.
import {
  BOARD,
  applyAction,
  auctionCost,
  isAsset,
  listPrice,
  marketSpot,
  offerSeats,
  ownedInSet,
  rent,
  sellValue,
  sharesOf,
  validateDeal,
} from './engine.js'

const binding = new WeakMap()
const money = (x) => Math.round(x * 100) / 100
const check = (ok, message) => {
  if (!ok) throw Error(message)
}
const listed = (p, id) => BOARD[id]?.kind === 'property' && !!p.tiles[id].shares
const lot = (p, id) => (listed(p, id) && p.marketMode ? 99 : 100)
const nouns = [
  'buy',
  'sell',
  'trade',
  'offer',
  'take',
  'deal',
  'swap',
  'pay',
  'give',
  'want',
  'asking',
  'counter',
  'purchase',
  'interested',
  'spare',
  'acquire',
  'exchange',
  'bargain',
  'negotiate',
  'bid',
  'haggle',
]
const intent = new RegExp('\\b(' + nouns.join('|') + ')\\b', 'i')
export function tradingQuestion(text, followup = false) {
  // Preserve regular chat (including hypothetical rules questions).
  if (
    /\b(what if|if I|if you|can I still|what happens|how (do|can) I|how (do|does) (the|a)|where (are|is))\b/i.test(
      text,
    )
  )
    return false
  return (
    followup ||
    intent.test(text) ||
    /\b(how much|would you|will you|what about|credits?|for \d|shares? for)\b|◈/i.test(text)
  )
}

// A model may counter on price, but it cannot silently reverse the trade or
// substitute another named property. Prefer the longest match (Bitcoin Cash).
const byAlias = new Map(
  BOARD.filter(isAsset).flatMap((t) => [t.name, t.symbol].map((a) => [a.toLowerCase(), t.id])),
)
const aliases = [...byAlias.keys()]
  .sort((a, b) => b.length - a.length)
  .map((a) => a.replaceAll('.', '\\.'))
const assetPattern = new RegExp('\\b(' + aliases.join('|') + ')\\b', 'gi')
export function dealConstraints(p, seat, previous, question) {
  const msg = question.toLowerCase().replaceAll('’', "'")
  const ids = [...new Set(Array.from(msg.matchAll(assetPattern), (m) => byAlias.get(m[0])))]
  if (ids.length > 1) return { multiple: true }
  const id = ids[0] ?? previous?.id
  let side
  if (
    /\b(from me|i(?:'ll| will| can| want to| would like to)? sell|sell you|you (?:buy|pay|give me)|buy my|buy .{0,36} of my|offer me|pay me|my .{0,14} for)\b/.test(
      msg,
    )
  )
    side = 'sell'
  else if (
    /\b(from you|i(?:'ll| will| can| want to| would like to)? (?:buy|pay|give you)|sell me|you sell|your|pay you|buy back)\b/.test(
      msg,
    )
  )
    side = 'buy'
  else if (previous && previous.id === id) side = previous.side
  else if (id !== undefined && !!sharesOf(p, id, 0) !== !!sharesOf(p, id, seat))
    side = sharesOf(p, id, seat) ? 'buy' : 'sell'
  return { side, id }
}

export function matchTerms(constraints, deal) {
  check(!constraints.multiple, 'Negotiate one property at a time.')
  check(
    constraints.id === undefined || constraints.id === deal?.id,
    'The named property did not match.',
  )
  check(!constraints.side || constraints.side === deal?.side, 'The buyer and seller did not match.')
}

export function decisionFor(p, seat, previous, question, firm) {
  const prompt = [
    'DEAL. You are ' +
      p.players[seat].name +
      ', trading with the human. Decide freely whether to agree, counter or refuse in your own interest.',
    'Return JSON only: {"reply":"one short conversational line","deal":null} OR {"reply":"one short line","deal":{"side":"sell","id":2,"shares":5,"price":8}}. Example values only.',
    'HUMAN perspective: sell means human sells to you, buy means human buys from you. "Buy my X" means sell. "Sell me X" means buy.',
    'The deal is YOUR firm offer which the human can accept. Respond with a deal for an agreement or counter, never promise a deal in text alone. For a deal, give one brief reason in your own voice. Avoid numbers or repeating the transaction in prose. The card displays all terms. Nothing is executed yet.',
    'If no trade is requested, terms are unclear, you decline or the asset is unavailable, reply with deal:null. Never substitute a different asset. No swaps, loans, bank or future actions.',
    'Use only available holdings below. Price is the TOTAL credits for the lot, excluding fees. Multiply per-share quotes. Whole titles require shares=100. Respect quantity, your cash and fair value. Counter unreasonable prices.',
    p.marketMode
      ? 'Price to two decimals. Share lots 1 to 99, 3% fee each, minimum 0.02. Whole venues have no fee.'
      : 'Positive whole credit prices. Only listed shares can be split.',
    'Human cash ' + p.players[0].balance + ', your cash ' + p.players[seat].balance + '.',
    previous ? 'Last terms (human perspective): ' + JSON.stringify(previous) : '',
    'asset id | name | human owns | you own | indicative credits per share or title | current rent',
  ]
  const sorted = BOARD.filter(isAsset)
    .map((t) => {
      const held = [0, seat].map((i) => sharesOf(p, t.id, i))
      if (!held.some(Boolean)) return null
      const parts = listed(p, t.id)
      const unit = parts ? ' shares' : ' title'
      const value = parts
        ? p.marketMode
          ? marketSpot(p, t.id)
          : sellValue(p, t.id) / 100
        : Math.max(listPrice(p, t.id), sellValue(p, t.id))
      const entry = [
        t.id,
        t.name + ' ' + t.symbol,
        ...held.map((q) => (q ? (parts ? q : 1) + unit : '0')),
        money(value),
        rent(p, t.id, 7),
      ].join(' | ')
      return {
        entry,
        priority:
          question.toLowerCase().includes(t.name.toLowerCase()) || t.id === previous?.id ? 1 : 0,
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.priority - a.priority)
  const { side, id, multiple } = firm || dealConstraints(p, seat, previous, question)
  const locked = []
  if (firm)
    locked.push(
      'Human firm offer: ' +
        JSON.stringify(firm) +
        '. Return these exact terms to accept. A different price is a counteroffer. Never change side, property or quantity. Return deal:null to decline.',
    )
  if (multiple)
    locked.push('Multiple assets mentioned. Return deal:null and ask which single asset.')
  if (side) {
    const you = side === 'buy' ? 'SELLER' : 'BUYER',
      human = side === 'buy' ? 'BUYER' : 'SELLER'
    locked.push(
      'Mandatory direction: You (' +
        p.players[seat].name +
        ') are ' +
        you +
        ', human is ' +
        human +
        '. Every non-null deal MUST use "side":"' +
        side +
        '", including counters. Keep the requested asset and quantity.',
    )
    locked.push('FIXED SIDE ' + side)
  }
  if (id !== undefined) locked.push('FIXED ID ' + id)
  return (
    prompt
      .concat(sorted.map((r) => r.entry))
      .join('\n')
      .slice(0, 4390) +
    '\n' +
    locked.join('\n')
  )
}

// A firm price survives a market move or rent payment. Changes in the title,
// either party's lot or development invalidate the original consent.
function identity(p, id, seat) {
  const t = p.tiles[id]
  return JSON.stringify([t.owner, t.level, t.basis, t.issued, t.shares?.[0], t.shares?.[seat]])
}
export function makeQuote(s, seat, terms, p = s.state) {
  check(
    s.local &&
      s.me === 0 &&
      !s.funded &&
      !s.earn &&
      !s.finished &&
      !s.recovery &&
      !s.deadline &&
      p.phase !== 'over',
    'Solo practice only.',
  )
  check(Number.isInteger(seat) && seat > 0 && !!p.players[seat], 'Choose a seated opponent.')
  check(
    terms && Object.keys(terms).sort().join(',') === 'id,price,shares,side',
    'Missing trade terms.',
  )
  const { side, id, shares, price } = terms
  check(
    (side === 'buy' || side === 'sell') && Number.isInteger(id) && isAsset(BOARD[id]),
    'Invalid asset or direction.',
  )
  const buy = side === 'buy',
    buyer = buy ? 0 : seat,
    seller = buy ? seat : 0
  const parts = listed(p, id)
  check(
    Number.isInteger(shares) && shares > 0 && shares <= lot(p, id) && (parts || shares === 100),
    parts
      ? 'Choose a whole number of shares within the lot limit.'
      : 'A private title must be traded in full.',
  )
  check(shares <= sharesOf(p, id, seller), 'The seller does not hold that amount.')
  check(typeof price === 'number', 'Use a numeric price.')
  const gross = Math.round(price * 100)
  check(
    Number.isSafeInteger(gross) &&
      price === gross / 100 &&
      (p.marketMode ? gross >= (parts ? 2 : 1) : Number.isInteger(price) && price > 0),
    'Invalid price for this game.',
  )
  const fee = parts && p.marketMode ? Math.ceil((gross * 3) / 100) : 0
  check(
    gross + fee <= Math.round(p.players[buyer].balance * 100),
    'Buyer cannot cover the price and fees.',
  )
  const action = Object.freeze({
    type: parts ? (buy ? 'buyShares' : 'sellShares') : buy ? 'buyAsset' : 'offer',
    id,
    to: seat,
    price,
    ...(parts ? { shares } : {}),
  })
  const lostControl =
    !buy &&
    BOARD[id].kind === 'property' &&
    ownedInSet(p, id, 0).length === 3 &&
    sharesOf(p, id, 0) - shares < (p.marketMode ? 81 : 100)
  const quote = Object.freeze({
    seat,
    terms: Object.freeze({ ...terms }),
    action,
    parts,
    fee: fee / 100,
    buyer,
    seller,
    pay: (gross + fee) / 100,
    receive: (gross - fee) / 100,
    lostControl,
    round: p.round + (p.turn !== 0 ? 1 : 0),
    asset: identity(p, id, seat),
  })
  binding.set(quote, s)
  return quote
}

// Dismissal and the start of signing both consume the same one-use binding.
// This also protects against a stale button or a delayed provider callback.
export function revokeQuote(s, q) {
  return binding.get(q) === s && binding.delete(q)
}

export function quoteState(s, q) {
  const p = s.state
  if (
    binding.get(q) !== s ||
    !s.local ||
    s.me !== 0 ||
    s.finished ||
    s.funded ||
    s.earn ||
    s.deadline ||
    s.recovery ||
    p.phase === 'over' ||
    (!s.soloDeals && (p.round > q.round || (p.round === q.round && p.turn !== 0))) ||
    identity(p, q.action.id, q.seat) !== q.asset
  )
    return { expired: true, label: 'Offer expired' }
  try {
    const latest = makeQuote(s, q.seat, q.terms)
    if (latest.lostControl !== q.lostControl) throw Error('Control changed')
  } catch {
    return { expired: true, label: 'Terms no longer valid' }
  }
  if (!s.soloDeals && (p.turn !== 0 || p.actor !== 0 || !['roll', 'end', 'buy'].includes(p.phase)))
    return { label: 'On your turn' }
  if (s.busy || s.orderPending || (!s.soloDeals && s.auction))
    return { label: 'Waiting for the board', retry: true }
  const ms = Math.max(
    0,
    ...offerSeats(p, { ...q.action, from: 0 }).map((i) => s.tradeRemaining?.(i) || 0),
  )
  if (ms > 0) return { label: 'Accept in ' + Math.ceil(ms / 1000) + 's', ms }
  try {
    if (s.soloDeals) {
      const bid = s.auction?.eligible?.[q.buyer] || 0
      if (bid && money(auctionCost(p, bid) + q.pay) > p.players[q.buyer].balance)
        return { label: 'Cash reserved for auction', retry: true }
      validateDeal(p, 0, q.action)
    } else {
      const offered = applyAction(p, q.action)
      applyAction(offered, { type: 'accept' })
    }
    return { ready: true, label: 'Accept deal' }
  } catch {
    if (p.auction || p.offer) return { label: 'Trade reserved', retry: true }
    return { expired: true, label: 'Terms no longer valid' }
  }
}

export async function signDeal(s, q) {
  const availability = quoteState(s, q)
  check(availability.ready, availability.label)
  check(revokeQuote(s, q), 'Offer expired')
  if (s.soloDeals) return s.settleDeal(0, q.action)
  // Legacy games must replay the original pair of on-turn signed actions.
  await s.play(q.action)
  const { offer, actor, phase } = s.state
  check(
    !s.finished &&
      phase === 'offer' &&
      actor === q.seat &&
      offer?.from === s.me &&
      Object.keys(q.action).every((k) => offer[k] === q.action[k]),
    'The offer changed. No acceptance sent.',
  )
  await s.play({ type: 'accept' })
}

// Render terms from the same object that will be signed. A model sometimes
// paraphrases a correct offer with buyer and seller switched.
export function dealMessage(q, text) {
  const { side, id, price, shares } = q.terms
  const subject =
    (q.parts ? shares + ' ' + (shares === 1 ? 'share' : 'shares') + ' of ' : '') + BOARD[id].name
  const terms =
    'I’ll ' + (side === 'buy' ? 'sell you ' : 'buy ') + subject + ' for ◈ ' + price + ' total.'
  const reason =
    text.length <= 145 &&
    !/[\d◈%$€]|\b(buy|pay|bought|sell|sold|selling|buying|traded|if|unless|confirm|deal|agree|decline|reject|swap|give|take|offer|cannot|can’t|won’t)\b/i.test(
      text,
    )
  return reason ? terms + ' ' + text : terms
}
