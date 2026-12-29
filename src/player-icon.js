// Only Home's current identity and verified, named table introductions may
// address Profiles. Nicknames, LAN packets and saved logs are display text.
import { CHAIN_ID } from './network.js'
import { validAccount } from './invitations.js'
import { icon } from './icons.js'
import { personCoin, ROBOT_PARTS } from './account-robots.js'

export function accountMark(user, size = 48) {
  return validAccount(user)
    ? personCoin(user, { size, robots: ROBOT_PARTS }).svg
    : icon('user-round', 32)
}

// Ask for the public picture only. An empty path means the photo has been
// removed. A network failure leaves the last successful thumbnail intact.
export async function picturePath(user, ask = fetch) {
  if (!validAccount(user)) return
  const res = await ask('/proxy/profiles/graphql', {
    method: 'POST', headers: { 'Content-Type': 'application/graphql' },
    body: '{ avatar(account: "' + user + '") }',
    redirect: 'error',
  })
  if (!res.ok) return
  const path = (await res.json())?.data?.avatar
  if (path === '') return ''
  // Some account numbers use the canonical #... spelling on the service.
  if (path === '/avatar/' + user || (typeof path === 'string' && /^\/avatar\/#[a-z0-9]{1,24}$/.test(path)))
    return '/proxy/profiles/avatar/' + encodeURIComponent(path.slice(8))
}

async function thumbnail(path) {
  const res = await fetch(path, { cache: 'reload', redirect: 'error' })
  if (!res.ok) return
  const url = URL.createObjectURL(await res.blob())
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    if (!side) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 112
    canvas.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 112, 112)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

const tables = new WeakMap()
let nextId = 0
function badge(user, picture) {
  return { user, id: ++nextId, face: image(user, picture) }
}
function image(user, picture) {
  return picture && picture.length <= 80000 && /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(picture)
    ? '<img alt="" src="' + picture + '">'
    : accountMark(user)
}
let self = badge('')
const guest = badge('')
function markup(item, own = false) {
  return '<span class="profile-icon" aria-hidden="true" data-account="' + item.user +
    '" data-badge="' + item.id + '"' + (own ? ' data-self' : '') + '>' + item.face + '</span>'
}

// One lookup per introduced account at this table. A late result patches
// only this badge, including any open dialog, never the board or another seat.
async function refresh(item, cacheKey) {
  try {
    const path = await picturePath(item.user)
    if (path === undefined || (cacheKey && item !== self)) return
    const picture = path ? await thumbnail(path) : ''
    if (picture === undefined || (cacheKey && item !== self)) return
    item.face = image(item.user, picture)
    for (const node of document.querySelectorAll('.profile-icon[data-badge="' + item.id + '"]'))
      node.innerHTML = item.face
    if (cacheKey) {
      if (picture) localStorage.setItem(cacheKey, picture)
      else localStorage.removeItem(cacheKey)
    }
  } catch {
    // Missing Profiles or a full disk cannot prevent play.
  }
}

export function seatIcon(table, seat, online) {
  const user = table.ready && !table.recovery && table.introduction?.accounts?.[seat]
  if (!validAccount(user)) return seat === table.me ? markup(self, true) : markup(guest)
  if (user === self.user) return markup(self)
  let accounts = tables.get(table)
  if (!accounts) tables.set(table, accounts = new Map())
  let item = accounts.get(user)
  if (!item) accounts.set(user, item = badge(user))
  if (online && !item.requested) {
    item.requested = true
    void refresh(item)
  }
  return markup(item)
}

export async function setPlayerIcon(user, online) {
  user = validAccount(user) ? user : ''
  const key = CHAIN_ID && 'cryptopoly.profile.v2.' + CHAIN_ID + '.' + user
  let saved
  if (user && key) {
    try { saved = localStorage.getItem(key) } catch { /* Private browsing */ }
  }
  self = badge(user, saved)
  for (const node of document.querySelectorAll('.profile-icon[data-self]'))
    node.outerHTML = markup(self, true)
  if (user && online) await refresh(self, key)
}
