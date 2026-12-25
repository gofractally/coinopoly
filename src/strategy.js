// Optional host-supplied policy. Only a legal choice index crosses this boundary.
// The default offline policy can compute bids and valuations itself.
import { legalActions } from './engine.js'
export async function selectBot(state, fallback) {
  const adapter = globalThis.cryptopolyStrategy
  if (!adapter?.choose) return fallback(state)
  const moves = legalActions(state),
    controller = new AbortController()
  let timer
  try {
    const request = structuredClone({ task: 'cryptopoly.move.v1', state, moves })
    const index = await Promise.race([
      Promise.resolve(adapter.choose(request, controller.signal)),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          controller.abort()
          resolve(-1)
        }, 2000)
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
