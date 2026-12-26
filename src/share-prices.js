// Rebuild this display index during play and replay. Prices never enter
// the signed game state, valuation rules, payouts or model transcript.
const tape = new WeakMap()
export function lastPrice(state,id) {
  const t=state.tiles[id]
  if (t.pool) return t.pool/(4*(100-t.shares.reduce((sum,x)=>sum+x,0)))
  return t.shares ? tape.get(state)?.prices[id] : undefined
}
export const fills = state => tape.get(state)?.fills ?? []
export const priceText = price => price.toFixed(2)
export function copyPrices(source, view) {
  if (tape.has(source)) tape.set(view, tape.get(source))
}

export function recordPrices(before, action, state) {
  const prior = tape.get(before)?.prices
  const trades = []
  // Only one share lot against credits establishes a price. A package can
  // move several lots at once without assigning a cash value to any of them.
  function transfer(id, shares, seller, buyer, amount, initiator) {
    if (!state.tiles[id].shares) return
    const price = amount > 0 ? amount / shares : undefined
    trades.push({ id, shares, buyer, seller, price, initiator })
  }
  const auction = before.auction
  if (action.type==='buyMarket' || action.type==='sellMarket') {
    const buy=action.type==='buyMarket', seat=action.seat ?? before.actor
    transfer(action.id,action.shares,buy?-1:seat,buy?seat:-1,Math.abs(state.bank-before.bank),seat)
  } else if (auction?.kind === 'ipo' && !state.auction && state.tiles[auction.id].shares) {
    // The final raise can close an auction. Read the completed settlement
    // instead of the previous high bid.
    const { id, seller, shares } = auction
    const buyer = state.tiles[id].shares.findIndex((n,i) =>
      i !== seller && n > (before.tiles[id].shares?.[i] ?? 0))
    if (buyer >= 0) transfer(id, shares, seller, buyer,
      before.players[buyer].balance - state.players[buyer].balance, buyer)
  } else if (action.type === 'accept' || action.type === 'settleTrade') {
    const o = action.type === 'settleTrade' ? action : before.offer
    if (o.give) {
      const {giveShares=[],takeShares=[]}=o
      const single = o.give.length + o.take.length + giveShares.length + takeShares.length === 1
      const side = (assets, lots, seller, buyer, amount) => {
        for (const id of assets) transfer(id,100,seller,buyer,single && amount,o.from)
        for (const {id,shares} of lots) transfer(id,shares,seller,buyer,single && amount,o.from)
      }
      side(o.give,giveShares,o.from,o.to,o.takeCash-o.giveCash)
      side(o.take,takeShares,o.to,o.from,o.giveCash-o.takeCash)
    } else {
      const buy = o.type === 'buyShares'
      transfer(o.id,o.shares || 100,buy ? before.actor : o.from,buy ? o.from : before.actor,o.price,o.from)
    }
  }
  if (!trades.length && !prior) return
  let prices = prior ?? {}
  for (const {id, price} of trades) if (price !== undefined) prices = {...prices,[id]:price}
  tape.set(state, {prices, fills:trades})
}
