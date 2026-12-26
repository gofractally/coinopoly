import { CHAIN_ID } from './network.js'
import { validAccount } from './invitations.js'

// Only the caller knows whether Home verified the sender. Use @account
// exclusively for verified peers. Guest labels must never become durable.
const verified = key => typeof key === 'string' && key.startsWith('@') && validAccount(key.slice(1))
const lobbyId = id => typeof id === 'string' && /^(?:lobby:)?\d{1,20}$/.test(id)
const storageKey = user => 'cryptopoly.chat-blocks.v1.' + CHAIN_ID + '.' + user
const limit = 128
const generic = 'Keep chat friendly and about this game. Please rephrase.'
// Allow only public denial strings. Neither a message nor a model response
// can be recorded as the explanation, even when loading from storage.
const reasons = new Set([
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
])
const safeReason = reason => reasons.has(reason) ? reason : generic

function load(user) {
  const rows = new Map(), seen = new Map()
  if (user) try {
    const raw = localStorage.getItem(storageKey(user))
    if (raw && raw.length <= 65536) {
      const saved = JSON.parse(raw)
      if (Array.isArray(saved?.rows)) for (const item of saved.rows.slice(-limit)) {
        const history = item?.reasons
        if (!verified(item?.key) || !Array.isArray(history) || !history.length ||
            history.length > 3 || !history.every(r => Number.isSafeInteger(r?.at) && r.at >= 0)) continue
        rows.set(item.key, history.map(({reason, at}) => ({reason:safeReason(reason), at})))
      }
      if (Array.isArray(saved?.seen)) for (const id of saved.seen.slice(-limit)) {
        if (lobbyId(id)) seen.set(id, true)
      }
    }
  } catch { /* Storage may be unavailable or corrupted. */ }
  return {rows, seen}
}

export function createChatBlocks() {
  const listeners = new Set(), scopes = new Map()
  let user = '', state = load('')
  function save() {
    if (!user) return
    const rows = [], seen = []
    for (const [key, reasons] of state.rows) if (verified(key)) rows.push({key, reasons})
    for (const [id, persist] of state.seen) if (persist) seen.push(id)
    try { localStorage.setItem(storageKey(user), JSON.stringify({rows, seen})) }
    catch { /* Keep blocking in memory, even if storage is full. */ }
  }
  function notify() {
    for (const listener of listeners) listener()
  }
  function scope(name) {
    const next = validAccount(name) ? name : ''
    if (next === user) return
    // Keep a small working set for guests and private browsing.
    scopes.set(user, state)
    user = next
    state = scopes.get(user) || load(user)
    scopes.delete(user)
    if (scopes.size > 8) scopes.delete(scopes.keys().next().value)
    notify()
  }
  const blocked = key => state.rows.get(key)?.length === 3
  function strike(key, reason, id) {
    if (typeof key !== 'string' || !key || key.length > 128 || (key.startsWith('@') && !verified(key))) return 0
    const {rows, seen} = state
    const durable = verified(key)
    // Lobby IDs identify a post, not a sender. Keep them across unblocks
    // and even for suppressed posts received while someone is blocked.
    if (lobbyId(id)) {
      if (seen.has(id)) return 0
      seen.set(id, durable)
      if (seen.size > limit) seen.delete(seen.keys().next().value)
    }
    if (blocked(key)) {
      if (durable && lobbyId(id)) save()
      return 0
    }
    const history = rows.get(key) || []
    history.push({reason:safeReason(reason), at:Date.now()})
    rows.delete(key)
    rows.set(key, history)
    // Guest churn cannot evict signed account blocks. Prefer dropping the
    // oldest partial warning over a three-strike block in either group.
    const peers = [...rows.keys()].filter(k => verified(k) === durable)
    if (peers.length > limit) rows.delete(peers.find(k => k !== key && !blocked(k)) || peers[0])
    if (durable) save()
    notify()
    return history.length
  }
  function list() {
    return [...state.rows].reverse().map(([key, reasons]) => ({
      key, count:reasons.length, reasons:reasons.map(r => ({...r})), blocked:blocked(key),
    }))
  }
  function unblock(key) {
    if (!state.rows.delete(key)) return
    if (verified(key)) save()
    notify()
  }
  function subscribe(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }
  return {scope, blocked, strike, list, unblock, subscribe}
}

export const chatBlocks = createChatBlocks()
