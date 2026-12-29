import { awaitingRoll, boardFor, boardSlot, canOpenTrade, legalActions, marketActions } from './engine.js'

// A current board requires the dice before any turn action. Older boards
// allow trades and portfolio changes first. Pool orders are independent.
export function rollsOnEnd(state) {
  if (state.phase !== 'end' || !state.doubles || state.actor !== state.turn) return false
  const player = state.players[state.turn]
  return !player.out && !player.locked && awaitingRoll({ ...state, phase:'roll' })
}

// Group legal intents for the current actor, without committing a move or
// interpreting an unowned property as an invitation to buy it from the bank.
export function turnOptions(state) {
  const trade = canOpenTrade(state)
  const board = boardFor(state)
  const actions = [...legalActions(state), ...marketActions(state,state.actor)]
  const available = type => new Set(actions.filter(a=>a.type===type).map(a=>a.id))
  const stake=available('stake'), unstake=available('unstake')
  const buyMarket=available('buyMarket'), sellMarket=available('sellMarket')
  const buyShares=available('buyShares'), sellShares=available('sellShares')
  const sell=available('sell'), mortgage=available('mortgage'), redeem=available('redeem')
  const market=[], building=[]
  for (const {id} of [...board].sort((a,b)=>boardSlot(state,a.id)-boardSlot(state,b.id))) {
    const tile=state.tiles[id]
    if (tile.owner<0) continue
    if (stake.has(id) || unstake.has(id))
      building.push({id,stake:stake.has(id),unstake:unstake.has(id)})
    if (buyMarket.has(id)) market.push({id,type:'buyMarket'})
    if (sellMarket.has(id)) market.push({id,type:'sellMarket'})
    if (buyShares.has(id)) market.push({id,type:'buyShares'})
    if (sellShares.has(id)) market.push({id,type:'sellShares'})
    if (trade && !tile.mortgaged && !tile.shares && tile.owner!==state.actor &&
        !state.players[tile.owner].out) market.push({id,type:'makeOffer'})
    if (sell.has(id)) market.push({id,type:'sell'})
    if (mortgage.has(id)) market.push({id,type:'mortgage'})
    if (redeem.has(id)) market.push({id,type:'redeem'})
  }
  const buy=market.some(a=>a.type==='buyMarket'||a.type==='buyShares'||a.type==='makeOffer')
  const sale=market.some(a=>a.type==='sellMarket'||a.type==='sellShares'||a.type==='sell')
  const marketLabel=buy ? (sale?'Buy / sell':'Buy') : (sale?'Sell':'Bank')
  const buildLabel=stake.size ? 'Stake' : 'Unstake'
  return {trade, market, marketLabel, building, buildLabel, ipo:actions.some(a=>a.type==='ipo')}
}

const labels = {
  trade:'Preparing a trade', market:'Reviewing offers and sales', stake:'Managing stakes',
  ipo:'Preparing an IPO', bank:'Reviewing bank options', portfolio:'Reviewing portfolio',
  review:'Reading a card',
}
export function turnActivity(kind,state) {
  if (kind==='ipo' && state?.route) return 'Preparing an ICO'
  return Object.hasOwn(labels,kind) ? labels[kind] : 'Finishing turn'
}
