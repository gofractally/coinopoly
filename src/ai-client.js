import { BOARD } from './engine.js'
import { botRules, eliminationRules, orderedRules } from './bot-rules.js'
import { botHistory } from './bot-history.js'

// Transport for a host-granted, single-purpose AI session. Works in a tab
// or worker. A port is the capability. No URL or API key crosses this API.
export function queryClient(port) {
  let sequence = 0,
    active,
    closed = false
  function finish(error, value) {
    if (!active) return
    const a = active
    active = null
    clearTimeout(a.timer)
    a.signal?.removeEventListener('abort', a.cancel)
    if (error) a.reject(Error(error))
    else a.resolve(value)
  }
  function close() {
    if (!closed) {
      closed = true
      finish('AI session closed')
      port.close()
    }
  }
  port.onmessage = ({ data }) => {
    if (active && data?.id === active.id) finish(data.error, data.output)
  }
  port.onmessageerror = close
  port.addEventListener('close', close)
  port.start()
  return {
    close,
    async query(text, signal) {
      if (closed || active || signal?.aborted) throw Error('AI session unavailable')
      const id = ++sequence
      return new Promise((resolve, reject) => {
        function cancel() {
          port.postMessage({ op: 'cancel', id })
          finish('Cancelled')
        }
        active = { id, resolve, reject, signal, cancel, timer: setTimeout(cancel, 31000) }
        signal?.addEventListener('abort', cancel, { once: true })
        try {
          port.postMessage({ op: 'query', id, text })
        } catch {
          finish('Cannot send AI request')
        }
      })
    },
  }
}

// Every model sees the same complete practice rules and ordered public
// plays, including forced actions. Never send the UI log, identities or seeds.
const assets = BOARD.filter(t => t.price).map(t => [t.id, t.price, t.rent ?? 0, t.group ?? null])

export function strategyFromClient(client) {
  return {
    async choose({ state, moves, history = botHistory(state) }, signal) {
      if (moves.length === 1) return 0
      const { round, maxRounds, hotGroup, phase, actor, auction, offer, tiles, players } = state
      const request = {
        rules: maxRounds ? botRules : state.order ? orderedRules : eliminationRules,
        ...(state.order ? {order:state.order,openingRolls:state.openingRolls,doubles:state.doubles} : {}),
        ...(!maxRounds ? {
          shares: Object.fromEntries(tiles.flatMap((t,i)=>t.shares?[[i,t.shares]]:[])),
          ipoUsed: !!state.ipoUsed, inviteQueue: state.tradeQueue || [],
        } : {}),
        history,
        turn: state.turn, managed: state.managed, dice: state.dice, bank: state.bank,
        assetFields: ['square', 'price', 'baseRent', 'group'],
        assets,
        round,
        maxRounds,
        hotGroup,
        phase,
        actor,
        auction,
        offer,
        tileFields: ['owner', 'level', 'mortgaged', 'basis'],
        tiles: tiles.map(({ owner, level, mortgaged, basis }) => [owner, level, mortgaged, basis]),
        seats: players.map(({ balance, position, locked, out }) => ({ balance, position, locked, ...(out ? {out} : {}) })),
        moves,
      }
      // Preserve an ASCII-only wire format for the Rust plugin. A JSON newline
      // in the rulebook is escaped by JSON.stringify. No history is sliced.
      const text = JSON.stringify(request)
      const answer = JSON.parse(await client.query(text, signal))
      return answer.index
    },
  }
}
