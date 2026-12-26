// Optional advice for a solo opponent. The model receives a short public
// snapshot and can only point at one of our own engine-generated actions.
import {
  BOARD,
  GROUPS,
  botAction,
  legalActions,
  listPrice,
  marketClaim,
  purchaseRequest,
  rent,
  sellValue,
  sharesOf,
  stakeCost,
  unstakeValue,
} from './engine.js'

const aliases = ['You', 'Nova', 'Atlas', 'Echo']
const maxChoices = 14
function options(s) {
  if (!s || s.phase === 'over' || !aliases[s.actor] || s.actor === 0) return []
  const policy = botAction(s)
  // The local protocol generates dice. Live bids and relay orders have
  // separate menus because they can be cleared outside the active move.
  if (s.phase === 'roll') return [policy]
  const legal = legalActions(s)
  if (s.phase === 'offer' || s.phase === 'auction') return legal
  const cash = s.players[s.actor].balance
  if (s.phase === 'buy') {
    const choices = legal.filter((a) => a.type === 'buy' || a.type === 'auction')
    if (!s.managed && policy.type === 'unstake') choices.push(policy)
    return choices
  }
  if (s.phase !== 'end') return []
  const end = legal.find((a) => a.type === 'end')
  // One management action per turn avoids repeated prompts, undo loops
  // and unsolicited offers. No last-move churn before immediate liquidation.
  if (s.managed || (s.round === s.maxRounds && s.turn === s.players.length - 1)) return [end]
  const choices = [end]
  // All unsolicited private offers go through the chat negotiation path.
  if (['sell', 'stake', 'unstake', 'ipo'].includes(policy.type)) choices.push(policy)
  for (const a of legal) {
    if (choices.length >= maxChoices) break
    if (a.type === policy.type && a.id === policy.id) continue
    if (a.type === 'stake' && cash - stakeCost(s, a.id) >= 90) choices.push(a)
    if (a.type === 'unstake' && cash < 90) choices.push(a)
    if (a.type === 'ipo' && cash < 300) choices.push(a)
  }
  return choices
}

export function canAskAgent(state) {
  return options(state).length > 1
}

function asset(s, id) {
  const t = BOARD[id]
  const d = s.tiles[id]
  const group = t.kind === 'property' ? GROUPS[t.group].name : t.kind
  const held = sharesOf(s, id, s.actor)
  const shared = s.marketMode && t.kind === 'property'
  const worth = shared ? marketClaim(s, id, s.actor) : sellValue(s, id)
  return [
    t.name + ' (' + group + ')',
    'list ' + listPrice(s, id),
    'rent ' + rent(s, id, 7) + (t.kind === 'pool' ? ' on a roll of seven' : ''),
    'level ' + d.level,
    'you hold ' + held + '%',
    shared
      ? 'your reserve claim ' + worth
      : d.owner < 0
        ? 'resale after purchase ' + Math.floor(0.8 * listPrice(s, id))
        : 'whole resale ' + worth,
  ].join(', ')
}

function context(s, seat) {
  const facts = [
    'Solo Coinopoly, round ' +
      s.round +
      '/' +
      s.maxRounds +
      '. You play ' +
      seat +
      '. The seat labeled You is the human. Highest closing balance wins.',
    'Hot group ' +
      GROUPS[s.hotGroup].name +
      ' gets +50% base rent. A set of three raises rent and enables staking. Each node adds 75% base rent; a fifth makes a hub.',
    s.marketMode
      ? 'Market Mode. A title buys 80 shares. Need 81+ on each network to stake. Rent goes by share. Holders split the funded reserve at closing. IPO and share trades cost each party 3%.'
      : 'Standard mode. Need 100% in a set to stake. At closing, recover 80% of purchase and node costs, split by shares. Selling an IPO lot dilutes your future dividends.',
  ]
  for (const [i, p] of s.players.entries()) {
    const holdings = BOARD.filter((t) => sharesOf(s, t.id, i)).map(
      (t) => t.symbol + ' ' + sharesOf(s, t.id, i) + '%',
    )
    facts.push(
      aliases[i] +
        ': ' +
        p.balance +
        ' credits on space ' +
        p.position +
        (p.locked ? ', locked' : '') +
        ', holdings ' +
        (holdings.join(', ') || 'none'),
    )
  }
  if (s.phase === 'buy') {
    const id = s.players[s.actor].position
    facts.push('Buy at list price or let all seats bid on this title. ' + asset(s, id))
    if (BOARD[id].kind === 'property')
      facts.push(
        'Matching networks: ' +
          BOARD.filter((t) => t.group === BOARD[id].group)
            .map((t) => t.symbol)
            .join(', '),
      )
  }
  if (s.phase === 'offer') {
    const o = s.offer
    facts.push(
      'If you accept, you ' +
        (purchaseRequest(o.type) ? 'sell to ' : 'buy from ') +
        aliases[o.from] +
        ' a ' +
        (o.shares || 100) +
        '% lot for ' +
        o.price +
        ' credits total before fees. ' +
        asset(s, o.id),
    )
  }
  if (s.phase === 'auction') {
    const a = s.auction
    facts.push('Auction for ' + (a.shares ? a.shares + '% of ' : '') + asset(s, a.id))
  }
  return facts.join('\n').slice(0, 3200)
}

function describe(s, a) {
  if (a.type === 'stake')
    return 'Stake one node for ' + stakeCost(s, a.id) + ' on ' + asset(s, a.id)
  if (a.type === 'unstake')
    return 'Remove one node for ' + unstakeValue(s, a.id) + ' on ' + asset(s, a.id)
  if (a.type === 'ipo')
    return 'Auction ' + a.shares + '% at opening price ' + a.price + ' on ' + asset(s, a.id)
  if (a.type === 'sell') return 'Return to bank: ' + asset(s, a.id)
  if (a.type === 'bid') return 'Bid ' + a.amount
  return a.type
}

export async function chooseAgentMove(state, provider, signal) {
  signal?.throwIfAborted()
  const choices = options(state)
  if (!choices.length) throw Error('No computer move available')
  if (choices.length === 1) return choices[0]
  if (typeof provider?.ask !== 'function') throw Error('Local AI unavailable')
  const seat = aliases[state.actor]
  const decision = [
    'MOVE. Choose a listed action as ' +
      seat +
      '. Maximize closing credits. Balance income against preserving cash for rent. No other actions or amounts.',
    'Reply only with {"index":0} using the zero-based index of your choice.',
    ...choices.map((a, i) => i + '. ' + describe(state, a)),
  ].join('\n')
  if (decision.length > 4800) throw Error('Decision exceeds the local model limit')
  const raw = await provider.ask(
    { seat, context: context(state, seat), messages: [], decision },
    signal,
  )
  signal?.throwIfAborted()
  if (typeof raw !== 'string' || raw.length > 1000) throw Error('Invalid move answer')
  const selection = JSON.parse(raw)
  if (
    !Number.isSafeInteger(selection?.index) ||
    Object.keys(selection).length !== 1 ||
    !choices[selection.index]
  )
    throw Error('Unknown move index')
  return choices[selection.index]
}
