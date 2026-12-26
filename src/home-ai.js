// The standalone build never registers a Home plugin. Registration alone
// opens no connection and spends no calls.
import { founders } from './founders.js'
import { encodeMoves, strategyFromClient } from './ai-client.js'

// The Mac model has a small context. Empty holdings can be represented by
// their default value. The rulebook already specifies the complete price
// and rent schedule. Keep every submitted action, offer and die roll.
function deviceBoard(text, board) {
  if (text.length < 6400) return text
  const { assets, assetFields, tiles, ...data } = board
  data.tiles = Object.fromEntries(tiles.flatMap((tile,id) => tile[0] < 0 ? [] : [[id, tile]]))
  data.defaultTile = [-1,0,false,0]
  data.rules += ' Missing tiles use defaultTile. Prices and rents follow the board rules above.'
  const compact = JSON.stringify(data)
  if (compact.length <= 10800) return compact
  // A developed four-seat market can produce hundreds of different share
  // offers. Keep each option and index, writing the common fields just once.
  Object.assign(data, encodeMoves(board.moves))
  data.rules += ' moves=[typeCode,...fieldValues]; moveTypes[typeCode]=[actionName,...fieldNames]. Return an index into moves.'
  return JSON.stringify(data)
}
let bridge
let changeSession
function account(plugin) {
  const { user, session } = plugin.state()
  return JSON.stringify([user, session])
}
export function registerHomeAI(plugin) {
  // A wallet-only PsiDE test host provides call(), without account events.
  // Leave the optional AI picker disabled when session binding is unavailable.
  if (typeof plugin?.state !== 'function' || typeof plugin?.onState !== 'function') {
    bridge = undefined
    return
  }
  bridge = plugin
  let previous = account(plugin)
  plugin.onState(() => {
    const current = account(plugin)
    if (current !== previous) changeSession?.(plugin.state().user)
    previous = current
  })
}
export function onHomeAccountChange(callback) {
  changeSession = callback
}
export function hasHomeAI() {
  return !!bridge
}

// Discovery is silent. Only the explicit Share models action can ask Home
// for access. The game never enumerates other apps' connections.
const names = { apple: 'Apple Intelligence', local: 'Local', openai: 'OpenAI', claude: 'Claude', grok: 'Grok', gemini: 'Gemini' }
export async function homeModels(request = false, plugin = bridge) {
  const identity = account(plugin)
  const result = JSON.parse(await plugin.call(request ? 'ai_models' : 'ai_status', {}))
  if (identity !== account(plugin)) throw Error('The Home account changed')
  if (!result.ready || !Array.isArray(result.models)) return []
  return result.models.filter(m =>
    m?.ready && m.capabilities?.chat !== false && Object.hasOwn(names, m.provider) && m.formats?.includes('chat') &&
    typeof m.model === 'string' && m.model.trim() && /^[0-9a-f]{32}$/.test(m.connection)
  ).map(({ provider, model, connection, pricing, capabilities, contextWindow }) => ({
    provider, model, connection, identity, label: names[provider] + ' · ' + model,
    chat: capabilities?.chat === true, contextWindow, pricing,
  }))
}

// Only the selected model's public name is shown at the table. Costs are
// provider estimates, and missing prices must never be presented as free.
export function modelTerms(model) {
  if (!model) return 'No model requests'
  const details = []
  if (!model.chat) details.push('Chat unconfirmed')
  if (Number.isSafeInteger(model.contextWindow) && model.contextWindow > 0)
    details.push(model.contextWindow.toLocaleString('en-US') + ' context')
  const { input, output } = model.pricing || {}
  const priced = [input, output].every(n => Number.isFinite(n) && n >= 0)
  details.push(priced ? '$' + input + ' in / $' + output + ' out per 1M tokens' : 'Rate unavailable')
  return details.join(' · ')
}

function pause(signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(Error('Cancelled'))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, 250)
    signal.addEventListener('abort', abort, { once: true })
  })
}

// Each adapter belongs to one practice seat. Failure disables this seat
// alone, even when another seat is using the very same model.
export function homeOpponent(selected, onOffline, plugin = bridge, seat) {
  const lifetime = new AbortController()
  let pending
  const close = () => lifetime.abort()
  function offline(reason) {
    if (!lifetime.signal.aborted) {
      close()
      onOffline(reason)
    }
  }
  async function query(board, signal) {
    signal.throwIfAborted()
    const current = await homeModels(false, plugin)
    signal.throwIfAborted()
    const { provider, model, connection, identity } = selected
    if (!current.some(m => m.identity === identity && m.provider === provider &&
      m.model === model && m.connection === connection))
      throw Error('The selected model is no longer shared')
    const state = JSON.parse(board)
    const actor = state.actor
    if (seat !== undefined && actor !== seat) throw Error('Unexpected move actor')
    const context = provider === 'apple' ? deviceBoard(board, state) : board
    if (context.length > (provider === 'apple' ? 10800 : 262144)) throw Error('History too long')
    const id = await plugin.call('ai_move', { provider, model, connection, actor, board: context })
    let terminal = false
    const cancel = () => {
      if (terminal) return
      terminal = true
      if (account(plugin) === identity) void plugin.call('ai_cancel', { id }).catch(() => {})
    }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      for (;;) {
        signal.throwIfAborted()
        if (account(plugin) !== identity) throw Error('The Home account changed')
        const result = JSON.parse(await plugin.call('ai_poll', { id }))
        signal.throwIfAborted()
        if (account(plugin) !== identity) throw Error('The Home account changed')
        if (result.state === 'done') {
          terminal = true
          const message = JSON.parse(result.reply).choices?.[0]?.message
          if (message?.tool_calls || typeof message?.content !== 'string')
            throw Error('Expected one choice')
          const choice = JSON.parse(message.content)
          if (Object.keys(choice).length !== 1 || !Number.isInteger(choice.index))
            throw Error('Invalid move')
          return message.content
        }
        if (result.state === 'failed') {
          terminal = true
          if (/context|shorten/i.test(result.error)) throw Error('History too long')
        }
        if (!['running', 'queued'].includes(result.state)) throw Error('No choice')
        await pause(signal)
      }
    } finally {
      signal.removeEventListener('abort', cancel)
      cancel()
    }
  }
  const strategy = strategyFromClient({ query }, {home:true})
  return {
    close,
    label: selected.label,
    get active() { return !lifetime.signal.aborted },
    async choose(request, signal) {
      if (lifetime.signal.aborted || pending) return -1
      pending = true
      signal.addEventListener('abort', offline, { once: true })
      try {
        if (signal.aborted) return -1
        const index = await strategy.choose(request, lifetime.signal)
        lifetime.signal.throwIfAborted()
        if (!Number.isInteger(index) || index < 0 || index >= request.moves.length)
          throw Error('Illegal choice')
        return index
      } catch (error) {
        offline(error?.message === 'History too long' ? 'context' : undefined)
        return -1
      } finally {
        signal.removeEventListener('abort', offline)
        pending = false
      }
    },
  }
}

// Banter is a separate Home grant. Callers must pass consent:true from the
// current table's explicit toggle and abort this request when consent ends.
export async function liveBanter(selected, { consent, text, state, seat, profile }, signal) {
  const plugin = bridge
  const nickname = profile?.nick
  const position = state?.players?.[seat]?.position
  if (consent !== true || !plugin || !selected || !Number.isInteger(seat) || seat < 0 || seat >= 4 ||
      !Number.isInteger(position) || position < 0 || position >= 40 ||
      !founders.some(f => f.nick === nickname) ||
      typeof text !== 'string' || !text.trim() || text.length > 1024 ||
      new TextEncoder().encode(text).length > 1024 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text))
    throw Error('Live table chat unavailable')
  return modelText(plugin, selected, 'ai_banter', { actor:seat, nickname, position, text }, signal)
}

// Model sharing permits discovery only. The client plugin submits moderation
// with a separate Home purpose from both player advice and character replies.
export function reviewWithHome(selected, text, signal, policy='') {
  if (!bridge || !selected || typeof text !== 'string' || !text.trim() || text.length > 360)
    throw Error('Chat review unavailable')
  return modelText(bridge, selected, 'ai_review', { text, policy }, signal)
}

async function modelText(plugin, selected, method, fields, signal) {
  const stop = new AbortController()
  const cancel = () => stop.abort()
  if (signal?.aborted) throw Error('Cancelled')
  signal?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, 30000)
  let job, terminal = false
  const { identity, provider, model, connection } = selected
  const check = () => {
    stop.signal.throwIfAborted()
    if (bridge !== plugin || account(plugin) !== identity) throw Error('The Home account changed')
  }
  const cancelJob = () => {
    if (job && !terminal && bridge === plugin && account(plugin) === identity) {
      terminal = true
      void plugin.call('ai_cancel', { id: job }).catch(() => {})
    }
  }
  const aborted = new Promise((_, reject) =>
    stop.signal.addEventListener('abort', () => reject(Error('Cancelled')), { once: true }))
  async function request() {
    check()
    const shared = await homeModels(false, plugin)
    check()
    if (!shared.some(m => m.identity === identity && m.provider === provider &&
        m.model === model && m.connection === connection)) throw Error('The selected model is no longer shared')
    job = await plugin.call(method, { provider, model, connection, ...fields })
    try {
      for (;;) {
        check()
        const response = await plugin.call('ai_poll', { id:job })
        check()
        if (typeof response !== 'string' || response.length > 32768) throw Error('Invalid chat response')
        const result = JSON.parse(response)
        if (result?.state === 'done') {
          terminal = true
          if (typeof result.reply !== 'string' || result.reply.length > 16384) throw Error('Invalid chat response')
          const { choices } = JSON.parse(result.reply)
          const message = Array.isArray(choices) && choices.length === 1 && choices[0]?.message
          const content = message?.content
          if (method === 'ai_review') {
            if (!message || message.tool_calls || message.function_call || message.refusal ||
                (message.role && message.role !== 'assistant') || typeof content !== 'string' || content.length > 32 ||
                (choices[0].finish_reason && choices[0].finish_reason !== 'stop'))
              throw Error('Invalid review response')
            return content
          }
          if (message?.tool_calls || message?.function_call || message?.refusal ||
              (message?.role && message.role !== 'assistant') || typeof content !== 'string' ||
              content.length > 360 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>{}`]|https?:\/\/|www\./iu.test(content))
            throw Error('Expected one line of table banter')
          const line = content.trim()
          if (!line || Array.from(line).length > 180) throw Error('Expected a short reply')
          return line
        }
        if (result?.state === 'failed') terminal = true
        if (!['queued','running'].includes(result?.state)) throw Error('Table banter unavailable')
        await pause(stop.signal)
      }
    } finally {
      // If approval returned after a timeout, cancel that newly created job.
      cancelJob()
    }
  }
  try {
    return await Promise.race([request(), aborted])
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
    cancelJob()
  }
}
