// A local opponent can select one of these amounts once per lot. The model
// only sees public prices, holdings and positions, never names or other bids.
import {
  BOARD,
  GROUPS,
  auctionLimit,
  auctionCost,
  listPrice,
  rent,
  sellValue,
  sharesOf,
} from './engine.js'

export function bidMenu(state, seat, fallback) {
  const lot = state.auction
  const limit = auctionLimit(state, seat)
  if (!lot || !limit || limit < lot.price) return null
  const { id } = lot
  const asset = BOARD[id]
  const tile = state.tiles[id]
  const network = asset.kind === 'property'
  const relay = network && state.marketMode
  const ipo = lot.kind === 'ipo'
  const shares = ipo ? lot.shares : relay ? 80 : 100
  const list = listPrice(state, id)
  const wallet = state.players[seat].balance
  const scale = state.marketMode ? 100 : 1
  const units = (n) => Math.round(n * scale)
  const price = (n) => (state.marketMode ? n.toFixed(2) : String(n))

  // Whole credits in standard play, exact cents in Market. Include the
  // opening, a one-step improvement, and values around the lot and local
  // estimate. Avoid suggesting an entire bankroll for an inexpensive lot.
  const low = units(lot.price)
  const anchor = Math.max(low, units(fallback), units(ipo ? (list * shares) / 100 : list))
  const high = Math.min(units(limit), Math.round(anchor * 1.5))
  const levels = new Set([low, low + 1, units(fallback), high])
  for (const percent of [55, 65, 75, 85, 90, 100, 115, 125])
    levels.add(Math.round((anchor * percent) / 100))
  const amounts = [
    0,
    ...[...levels]
      .filter((n) => n >= low && n <= high)
      .sort((a, b) => a - b)
      .map((n) => n / scale),
  ]
  const options = amounts.map((bid) => {
    if (bid === 0) return 'Pass'
    const cost = auctionCost(state, bid)
    const fee = cost > bid ? ' (cost ' + price(cost) + ' with fee)' : ''
    return 'Bid ' + price(bid) + fee + ', keep ' + price(wallet - cost) + ' credits'
  })
  const kind = network ? GROUPS[asset.group].name + ' network' : asset.kind
  const related = BOARD.filter((t) => t.kind === asset.kind && t.group === asset.group)
  const context = [
    'Coinopoly solo ' +
      (state.marketMode ? 'Market' : 'standard') +
      ' round ' +
      state.round +
      '/' +
      state.maxRounds +
      '. You are seat ' +
      seat +
      ' with ' +
      price(wallet) +
      ' credits. Current turn belongs to seat ' +
      state.turn +
      '.',
    (ipo ? 'IPO from seat ' + lot.seller : 'Title auction') +
      ' for ' +
      asset.name +
      ', space ' +
      id +
      ', ' +
      kind +
      '. ' +
      (network ? 'Lot of ' + shares + ' out of 100 shares. ' : 'Entire venue. ') +
      'Minimum ' +
      price(lot.price) +
      '. List price ' +
      price(list) +
      '. Current gross rent ' +
      rent(state, id, 7) +
      ' on a roll of seven.',
    relay
      ? 'Rent follows ownership. Outside shares split funded reserves at closing. Current reserve ' +
        tile.cash +
        ', relay holds ' +
        tile.inventory +
        ' shares. ' +
        (ipo ? 'The buyer pays 3% extra.' : 'Your winning payment goes into the reserve.')
      : ipo
        ? 'You receive your share of rent and liquidation. Current whole resale ' +
          sellValue(state, id) +
          '.'
        : 'At closing recover 80% of the lower of winning bid and list, rounded down.',
    network
      ? 'Controlling the matching set boosts rent. Building needs ' +
        (relay ? '81 or more' : '100') +
        ' shares in each of the three networks.'
      : 'Owning multiple venues of the same kind increases their rents.',
    ...state.players.map((p, i) => {
      const held = related.map((t) => t.symbol + ' ' + sharesOf(state, t.id, i) + '%')
      const distance = (id - p.position + BOARD.length) % BOARD.length
      return (
        'Seat ' +
        i +
        ' cash ' +
        p.balance +
        ', ' +
        distance +
        ' spaces before lot' +
        (p.locked ? ' (locked)' : '') +
        ', holdings ' +
        held.join(', ')
      )
    }),
  ].join('\n')
  const purpose =
    'Choose your one final auction bid or pass. Highest eligible bid wins and pays the bid. ' +
    'Maximize closing credits while keeping enough cash for rent. All bids are for the entire lot.'
  return { amounts, options, context, purpose }
}
