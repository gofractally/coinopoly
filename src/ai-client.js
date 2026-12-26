import { boardFor, tileAtSlot, marketShares, marketCost, marketProceeds, poolCash } from './engine.js'
import { circuitRules, rulesFor } from './bot-rules.js'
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

// A public company can offer both a buy and a sale to each counterparty.
// Encode field names once per action type and preserve the legal move order.
const fields = {
  roll: [], bail: [], end: [], buy: [], auction: [], bid: ['amount'], pass: [],
  raise:['bidder','price'], closeAuction:[],
  mortgage:['id'], redeem:['id'], openTrade:[], resign:[],
  trade:['to','giveCash','takeCash','give','take','giveShares','takeShares'],
  counter:['to','giveCash','takeCash','give','take','giveShares','takeShares'],
  accept: [], decline: [], sell: ['id'], stake: ['id'], unstake: ['id'],
  offer: ['id','to','price'], ipo: ['id','shares','price'],
  buyMarket: ['id','shares'], sellMarket: ['id','shares'],
  sellShares: ['id','to','shares','price'], buyShares: ['id','to','shares','price'],
}

export function encodeMoves(moves) {
  const moveTypes = [], codes = new Map()
  const encoded = moves.map(move => {
    const type = move.type
    if (!Object.hasOwn(fields,type)) throw Error('Unrecognized move')
    if (!codes.has(type)) {
      codes.set(type,moveTypes.length)
      moveTypes.push([type,...fields[type]])
    }
    const values = fields[type].map(key => wireField(key, move[key]))
    return [codes.get(type),...values]
  })
  return {moveTypes,moves:encoded}
}

function visible(source, keys) {
  if (!source) return null
  return Object.fromEntries(keys.filter(key=>Object.hasOwn(source,key)).map(key=>[key,source[key]]))
}

function wireField(key, value) {
  if (key==='giveShares' || key==='takeShares') {
    if (!Array.isArray(value ?? [])) throw Error('Invalid share lots')
    return (value || []).map(({id,shares})=>{
      if (!Number.isSafeInteger(id) || !Number.isSafeInteger(shares)) throw Error('Invalid share lot')
      return {id,shares}
    })
  }
  if (key==='give' || key==='take') {
    if (!Array.isArray(value) || !value.every(Number.isSafeInteger)) throw Error('Invalid assets')
    return value
  }
  if (!Number.isSafeInteger(value)) throw Error('Invalid move parameters')
  return value
}

// Every model sees the same complete practice rules and ordered public
// plays, including forced actions. Never send the UI log, identities or seeds.
export function strategyFromClient(client, {home = false} = {}) {
  return {
    async choose({ state, moves, history = botHistory(state) }, signal) {
      if (moves.length === 1) return 0
      const {round,maxRounds,hotGroup,phase,actor,tiles,players}=state
      const board=boardFor(state)
      const assets=board.filter(t=>t.price).map(t=>[t.id,t.price,t.rent ?? 0,t.group ?? null])
      const offer=visible(state.offer,['type','id','from','to','shares','price','giveCash','takeCash','give','take','giveShares','takeShares'])
      if (offer) for (const key of ['give','take','giveShares','takeShares']) {
        if (Object.hasOwn(offer,key)) offer[key]=wireField(key,offer[key])
      }
      const auction=visible(state.auction,['kind','id','bid','bidder','bids','passed','seller','shares','price'])
      if (home) {
        if (auction && ['roll','buy','end'].includes(state.auction.returnPhase)) auction.returnPhase=state.auction.returnPhase
        if (offer && ['roll','buy','end'].includes(state.offer.returnPhase)) offer.returnPhase=state.offer.returnPhase
      }
      const shared = {
        round,maxRounds,hotGroup,phase,actor,auction,offer,
        ...(state.order ? {order:state.order,openingRolls:state.openingRolls,doubles:state.doubles} : {}),
        // Reconstruct the public route from the engine. Never copy arbitrary
        // extra fields or a participant's name from the supplied state.
        ...(state.route ? {
          route:board.map((_,slot)=>tileAtSlot(state,slot)),
          ipoUsed:!!state.ipoUsed,
          // Quotes are total credits for each legal lot, separate from the
          // action so a model can never substitute its own price.
          pools:Object.fromEntries(board.flatMap(({id,kind})=>{
            if (kind!=='property' || tiles[id].owner<0) return []
            return [[id,[marketShares(state,id),poolCash(state,id)]]]
          })),
          quotes:moves.flatMap(({type,id,shares},i)=>{
            if (type==='buyMarket') return [[i,marketCost(state,id,shares)]]
            if (type==='sellMarket') return [[i,marketProceeds(state,id,shares)]]
            return []
          }),
        } : {}),
        seats: players.map(({balance,position,locked,out})=>({balance,position,locked,...(out?{out:true}:{})})),
      }
      let request
      if (home) {
        request = {
          ...shared, rules: rulesFor(state),
          shares:Object.fromEntries(tiles.flatMap((t,i)=>t.shares?[[i,t.shares]]:[])),
          ...(!state.route ? {ipoUsed:!!state.ipoUsed} : {}),inviteQueue:state.tradeQueue || [],
          history,turn:state.turn,managed:state.managed,dice:state.dice,bank:state.bank,
          assetFields:['square','price','baseRent','group'],assets,
          tileFields:['owner','level','mortgaged','basis'],
          tiles:tiles.map(t=>[t.owner,t.level,!!t.mortgaged,t.basis]),moves,
        }
      } else {
        // Preserve the existing compact port protocol and its 8 KiB limit.
        request = {
          ...shared, tileFields:['owner','level','shares','basis'],
          ...(state.route ? {rules:circuitRules(state)} : {}),
          tiles:tiles.map(t=>[t.owner,t.level,t.shares,t.basis]),
          ...(state.order ? {mortgages:tiles.flatMap((t,i)=>t.mortgaged?[i]:[])} : {}),
          ...encodeMoves(moves),
        }
      }
      const text=JSON.stringify(request)
      if (!home && text.length>8192) throw Error('Move request exceeds the advisor grant')
      const answer=JSON.parse(await client.query(text,signal))
      if (!Number.isInteger(answer?.index) || !moves[answer.index]) throw Error('Invalid advisor choice')
      return answer.index
    },
  }
}
