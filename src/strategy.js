// Optional host-supplied policy. Only a legal choice index crosses this boundary.
// The default offline policy can compute bids and valuations itself.
import { legalActions } from './engine.js'
import { botHistory } from './bot-history.js'
export async function selectBot(state, fallback, adapter = globalThis.cryptopolyStrategy, timeoutMs = 2000) {
  if (!adapter?.choose) return fallback(state)
  const moves = legalActions(state),
    controller = new AbortController()
  let timer
  try {
    // History is independent of the 48-line display log, which contains
    // player names. No strategy needs names to choose a move for a seat.
    const request = structuredClone({ task: 'cryptopoly.move.v1', state, moves, history: botHistory(state) })
    delete request.state.log
    for (const player of request.state.players) delete player.name
    const index = await Promise.race([
      Promise.resolve(adapter.choose(request, controller.signal)),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          controller.abort()
          resolve(-1)
        }, timeoutMs)
      }),
    ])
    if (Number.isInteger(index) && moves[index]) return moves[index]
  } catch {
    /* Invalid or unavailable providers use the local policy. */
  } finally {
    clearTimeout(timer)
  }
  return fallback(state)
}
