// A pool decision is independent of the turn's strategy request. All solo
// opponents use the local valuation policy, including Home-advised seats.
// The advisor never receives a stream of background requests.
import { botMarketAction } from './engine.js'

export function marketBots(choose = botMarketAction, now = () => performance.now()) {
  const tables = new WeakMap()
  return function poll(s, watch) {
    if (!s?.local || s.finished || s.paused || s.deadline || s.recovery ||
        s.busy || s.marketPending || s.exitVotes?.some(Boolean) ||
        !s.state?.route || s.state.phase === 'over' || (watch && !watch.moves)) return
    const state = s.state, count = state.players.length
    const time = now()
    let table = tables.get(s)
    if (!table) {
      // Stagger first looks and rotate priority. No seat holds the floor
      // while thinking, waiting for a quote, or cooling down.
      table = { first: watch ? 0 : 1, pending:false,
        seats:state.players.map((_,i)=>({next:time+900+350*i})) }
      tables.set(s,table)
    }
    if (table.pending) return
    for (let offset = 0; offset < count; offset++) {
      const seat = (table.first + offset) % count
      const review = table.seats[seat]
      if ((!watch && seat === s.me) || state.players[seat].out ||
          review.next > time || s.marketRemaining(seat) > 0 ||
          review.checked === state) continue
      // Do not spend an escrowed offer's participants' next trading slot
      // while a bot is deciding whether to accept that specific share deal.
      if (state.phase === 'offer' && (state.offer?.from===seat || state.offer?.to===seat) &&
          (state.offer?.giveShares?.length || state.offer?.takeShares?.length ||
           ['buyShares','sellShares'].includes(state.offer?.type))) continue
      const order = choose(state,seat)
      review.checked = state
      review.next = time + 800
      if (!order) continue
      table.first = (seat + 1) % count
      table.pending = true
      // Sign only against the exact quote. Reconsider on a fresh state
      // if a turn or another trader took precedence.
      return Promise.resolve().then(()=>s.tradeMarket(order,seat)).finally(()=>{
        table.pending = false
      })
    }
  }
}
