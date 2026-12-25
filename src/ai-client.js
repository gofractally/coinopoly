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

// A public company can offer both a buy and a sale to each counterparty.
// Encode field names once per action type and preserve the legal move order.
const fields = {
  roll: [], bail: [], end: [], buy: [], auction: [], bid: ['amount'], pass: [],
  accept: [], decline: [], sell: ['id'], stake: ['id'], unstake: ['id'],
  offer: ['id','to','price'], ipo: ['id','shares','price'],
  sellShares: ['id','to','shares','price'], buyShares: ['id','to','shares','price'],
}

function encodeMoves(moves) {
  const moveTypes = [], codes = new Map()
  const encoded = moves.map(move => {
    const type = move.type
    if (!Object.hasOwn(fields,type)) throw Error('Unrecognized move')
    if (!codes.has(type)) {
      codes.set(type,moveTypes.length)
      moveTypes.push([type,...fields[type]])
    }
    const values = fields[type].map(key => move[key])
    if (!values.every(Number.isSafeInteger)) throw Error('Invalid move parameters')
    return [codes.get(type),...values]
  })
  return {moveTypes,moves:encoded}
}

function visible(source, keys) {
  if (!source) return null
  return Object.fromEntries(keys.filter(key=>Object.hasOwn(source,key)).map(key=>[key,source[key]]))
}

// This game-specific adapter sends anonymized public board information only.
export function strategyFromClient(client) {
  return {
    async choose({ state, moves }, signal) {
      if (moves.length === 1) return 0
      const { round, maxRounds, hotGroup, phase, actor, auction, offer, tiles, players } = state
      const request = {
        round,
        maxRounds,
        hotGroup,
        phase,
        actor,
        auction: visible(auction,['kind','id','bid','bidder','bids','passed','seller','shares','price']),
        offer: visible(offer,['type','id','from','to','shares','price']),
        tileFields: ['owner', 'level', 'shares', 'basis'],
        tiles: tiles.map(({ owner, level, shares, basis }) => [owner, level, shares, basis]),
        seats: players.map(({ balance, position, locked }) => ({ balance, position, locked })),
        ...encodeMoves(moves),
      }
      const text = JSON.stringify(request)
      if (text.length > 8192) throw Error('Move request exceeds the advisor grant')
      const answer = JSON.parse(await client.query(text, signal))
      if (!Number.isInteger(answer?.index) || !moves[answer.index]) throw Error('Invalid advisor choice')
      return answer.index
    },
  }
}
