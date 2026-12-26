// Only completed, legal public actions enter the model transcript. Store one
// immutable link per step, never player names, UI log strings or signed data.
// Older snapshots keep their own prefix. A speculative branch cannot change it.
const heads = new WeakMap()

export function startBotHistory(state) {
  heads.set(state, null)
}

export function copyBotHistory(source, view) {
  if (heads.has(source)) heads.set(view, heads.get(source))
}

function describe(before, action) {
  switch (action.type) {
    case 'roll': return 'roll' + action.dice[0] + action.dice[1]
    case 'buy':
    case 'auction': return action.type + before.players[before.actor].position
    case 'raise': return 'raise' + action.bidder + '@' + action.price
    case 'bid': return 'bid' + action.amount
    case 'buyMarket':
    case 'sellMarket': return action.type+action.id+'x'+action.shares
    case 'offer': return 'offer' + action.id + '>' + action.to + '@' + action.price
    case 'buyShares':
    case 'sellShares': return action.type + action.id + 'x' + action.shares + '>' + action.to + '@' + action.price
    case 'ipo': return 'ipo'+action.id+'x'+action.shares+'@'+action.price
    case 'settleTrade':
    case 'trade':
    case 'counter': {
      const leg = side => [action[side+'Cash'],action[side],(action[side+'Shares']||[]).map(l=>[l.id,l.shares])]
      return (action.type==='settleTrade'?action.from+':':'')+action.type+'>'+action.to+JSON.stringify([leg('give'),leg('take')])
    }
    case 'stake':
    case 'unstake':
    case 'mortgage':
    case 'redeem':
    case 'sell': return action.type + action.id
    default: return action.type
  }
}

export function rememberBotMove(before, action, after) {
  const previous = heads.get(before)
  if (previous === undefined) return
  // Semicolons delimit turns. Inside a turn only an off-turn bidder or buyer
  // needs a seat number. The next unprefixed move is the turn owner's again.
  const { round, turn } = before
  const actor=action.seat ?? before.actor
  const group = !previous || previous.ended
    ? (previous ? ';' : '') + round + '/' + turn + ':'
    : ' '
  const prefix = actor === turn ? '' : actor + ':'
  heads.set(after, { previous, ended: action.type === 'end' || after.turn !== turn || after.round !== round, text: group + prefix + describe(before, action) })
}

export function botHistory(state) {
  const parts = []
  for (let head = heads.get(state); head; head = head.previous) parts.push(head.text)
  return parts.reverse().join('')
}
