import { CHAIN_ID } from './network.js'
import { validAccount } from './invitations.js'

// Only the caller knows whether Home verified the sender. Use @account
// exclusively for verified peers. Guest labels must never become durable.
const verified = key => typeof key === 'string' && key.startsWith('@') && validAccount(key.slice(1))
const lobbyId = id => typeof id === 'string' && /^(?:lobby:)?\d{1,20}$/.test(id)
const storageKey = (user, v = 2) => 'cryptopoly.chat-blocks.v' + v + '.' + CHAIN_ID + '.' + user
const limit = 128
const generic = 'Keep chat friendly and about this game. Please rephrase.'
// Allow only public denial strings. Neither a message nor a model response
// can be recorded as the explanation, even when loading from storage.
// Stored by numeric position. Keep this list append-only.
const reasons = [
  generic,
  'Please leave links and email addresses out of chat.',
  'Keep personal details private and chat here in the game.',
  'Keep the language friendly and appropriate for everyone.',
  'Keep chat about the game. Please skip products and promotions.',
  'Please enter a short message on one line.',
  'AI flagged a link.',
  'AI flagged language unsuitable for children.',
  'AI flagged personal contact or private details.',
  'AI flagged an ad or an unrelated product.',
  'AI flagged bullying or threats.',
  'AI flagged suggestive content.',
  'AI flagged a custom policy violation.',
  'AI flagged a chat safety violation.',
]
const code = reason => Math.max(0, reasons.indexOf(reason))
const compare = (a, b) => a === b ? 0 : a < b ? -1 : 1
const byPost = (a, b) => a.length - b.length || compare(a, b)
const post = id => lobbyId(id) ? id.replace(/^lobby:/, '').replace(/^0+(?=\d)/, '') : ''
const maxTime = 8640000000000000
const timestamp = t => Number.isSafeInteger(t) && t >= 0 && t <= maxTime
const nextTime = row => Math.min(maxTime, Math.max(Date.now(), (row ? latest(row) : 0) + 1))
const byWarning = (a, b) => a[0] - b[0] || compare(a[2], b[2]) || a[1] - b[1]
const latest = row => row.warnings.at(-1)?.[0] ?? row.reset
const mostRecent = ([a, x], [b, y]) => latest(y) - latest(x) || compare(a, b)
const byPriority = (a, b) =>
  Number(b[1].warnings.length === 3) - Number(a[1].warnings.length === 3) || mostRecent(a, b)

// A direct message has no global ID. Two devices can record independent
// warnings at exactly the same time. Lobby posts instead share one ID.
function eventId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return 'd' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}
function validWarning(item) {
  return Array.isArray(item) && item.length === 3 && timestamp(item[0]) &&
    Number.isInteger(item[1]) && item[1] >= 0 && item[1] < reasons.length &&
    typeof item[2] === 'string' && /^(?:d[a-f0-9]{24}|l(?:0|[1-9]\d{0,19})|v\d{1,16}:[0-2])$/.test(item[2])
}
function empty() {
  return {rows:new Map(), seen:new Set(), guests:new Set()}
}

// A clear starts a new generation for this account. Old offline copies
// cannot restore a block. Concurrent warnings in one generation combine;
// repeated observations of a lobby post count once, whichever arrived first.
function combine(state, key, reset, warnings) {
  const old = state.rows.get(key)
  if (old && old.reset > reset) return
  const candidates = old?.reset === reset ? [...old.warnings, ...warnings] : warnings.slice()
  const ids = new Set(), unique = []
  for (const item of candidates.sort(byWarning)) {
    if (ids.has(item[2])) continue
    ids.add(item[2])
    unique.push(item.slice())
    if (unique.length === 3) break
  }
  state.rows.set(key, {reset, warnings:unique})
}

// Keep separate budgets so guest traffic and clears do not expel real
// blocks. A verified snapshot holds at most 128 peers and 128 tombstones.
function bound(state) {
  const live = [], cleared = [], guests = []
  for (const entry of state.rows) {
    if (!verified(entry[0])) guests.push(entry)
    else if (entry[1].warnings.length) live.push(entry)
    else cleared.push(entry)
  }
  for (const group of [live, cleared, guests]) if (group.length > limit) {
    for (const [key] of group.sort(byPriority).slice(limit)) state.rows.delete(key)
  }
  for (const seen of [state.seen, state.guests]) if (seen.size > limit) {
    for (const id of [...seen].sort(byPost).slice(0, -limit)) seen.delete(id)
  }
}

// Validate the entire document before merging. Ignore no fields silently:
// writing a sanitized subset over a newer device's version could lose data.
export function validBlockSnapshot(data, user) {
  if (!validAccount(user) || data?.v !== 2 || data.owner !== user || data.chain !== CHAIN_ID ||
      Object.keys(data).length !== 5 ||
      !Array.isArray(data.rows) || data.rows.length > limit * 2 ||
      !Array.isArray(data.seen) || data.seen.length > limit) return false
  const peers = new Set()
  let active = 0
  for (const row of data.rows) {
    if (!Array.isArray(row) || row.length !== 3) return false
    const [key, reset, warnings] = row
    if (!verified(key) || peers.has(key) || !timestamp(reset) || !Array.isArray(warnings) ||
        warnings.length > 3 || (!reset && !warnings.length) || ![...warnings].every(validWarning) ||
        new Set(warnings.map(w => w[2])).size !== warnings.length) return false
    if (warnings.length) active++
    peers.add(key)
  }
  return active <= limit && peers.size - active <= limit && [...data.seen].every(lobbyId)
}

function read(state, user, data) {
  if (!validBlockSnapshot(data, user)) return false
  for (const [key, reset, warnings] of data.rows) combine(state, key, reset, warnings)
  for (const id of data.seen) state.seen.add(post(id))
  bound(state)
  return true
}

function load(user) {
  const state = empty()
  if (user && CHAIN_ID) try {
    const raw = localStorage.getItem(storageKey(user))
    if (raw && raw.length <= 65536 && read(state, user, JSON.parse(raw))) return state
    const legacy = localStorage.getItem(storageKey(user, 1))
    if (legacy && legacy.length <= 65536) {
      const saved = JSON.parse(legacy)
      if (Array.isArray(saved?.rows)) for (const item of saved.rows.slice(-limit)) {
        const history = item?.reasons
        if (!verified(item?.key) || !Array.isArray(history) || !history.length ||
            history.length > 3 || !history.every(r => timestamp(r?.at))) continue
        // Stable IDs make migration idempotent even when saving is refused.
        combine(state, item.key, 0, history.map(({reason, at}, i) => [at, code(reason), 'v' + at + ':' + i]))
      }
      if (Array.isArray(saved?.seen)) for (const id of saved.seen.slice(-limit)) {
        if (post(id)) state.seen.add(post(id))
      }
      state.migrated = true
    }
  } catch { /* Storage may be unavailable or corrupted. */ }
  return state
}

export function createChatBlocks() {
  const listeners = new Set(), changes = new Set(), scopes = new Map()
  let user = '', state = load('')

  // Wire rows: [verified account, last reset, [[time, reason code, event ID]]].
  // Return detached arrays in stable order. Never publish a guest's state.
  function snapshot() {
    const rows = []
    if (user) for (const [key, {reset, warnings}] of state.rows) {
      if (verified(key)) rows.push([key, reset, warnings.map(item => item.slice())])
    }
    rows.sort((a, b) => compare(a[0], b[0]))
    return {v:2, chain:CHAIN_ID, owner:user, rows, seen:user ? [...state.seen].sort(byPost) : []}
  }
  function save() {
    if (!user || !CHAIN_ID) return
    try {
      localStorage.setItem(storageKey(user), JSON.stringify(snapshot()))
      if (state.migrated) {
        localStorage.removeItem?.(storageKey(user, 1))
        state.migrated = false
      }
    } catch { /* Keep blocking in memory, even if storage is full. */ }
  }
  function localChange() {
    if (!user) return
    save()
    for (const listener of changes) listener()
  }
  function notify() {
    for (const listener of listeners) listener()
  }
  function merge(data) {
    const before = JSON.stringify(snapshot())
    if (!read(state, user, data) || before === JSON.stringify(snapshot())) return false
    save()
    notify()
    return true
  }
  function scope(name) {
    const next = validAccount(name) ? name : ''
    if (next === user) return
    scopes.set(user, state)
    user = next
    state = scopes.get(user) || load(user)
    scopes.delete(user)
    if (scopes.size > 8) scopes.delete(scopes.keys().next().value)
    if (state.migrated) save()
    notify()
  }
  const blocked = key => state.rows.get(key)?.warnings.length === 3
  function strike(key, reason, id) {
    if (typeof key !== 'string' || !key || key.length > 128 || (key.startsWith('@') && !verified(key))) return 0
    const durable = verified(key)
    const lobby = post(id)
    if (lobby) {
      const seen = durable ? state.seen : state.guests
      if (seen.has(lobby)) return 0
      seen.add(lobby)
    }
    if (blocked(key)) {
      if (lobby) {
        bound(state)
        if (durable && state.seen.has(lobby)) localChange()
      }
      return 0
    }
    const row = state.rows.get(key)
    const at = nextTime(row)
    combine(state, key, row?.reset || 0, [[at, code(reason), lobby ? 'l' + lobby : eventId()]])
    bound(state)
    if (durable && (state.rows.has(key) || state.seen.has(lobby))) localChange()
    notify()
    return state.rows.get(key)?.warnings.length || 0
  }
  function list() {
    return [...state.rows].filter(([, row]) => row.warnings.length).sort(mostRecent)
      .map(([key, {warnings}]) => ({
        key, count:warnings.length, blocked:blocked(key),
        reasons:warnings.map(([at, index]) => ({at, reason:reasons[index]})),
      }))
  }
  function unblock(key) {
    const row = state.rows.get(key)
    if (!row?.warnings.length) return
    if (verified(key)) {
      const reset = nextTime(row)
      state.rows.set(key, {reset, warnings:[]})
      bound(state)
      localChange()
    } else state.rows.delete(key)
    notify()
  }
  function subscribe(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }
  function subscribeChanges(fn) {
    changes.add(fn)
    return () => changes.delete(fn)
  }
  return {scope, blocked, strike, list, unblock, subscribe, snapshot, merge, subscribeChanges}
}

export const chatBlocks = createChatBlocks()
