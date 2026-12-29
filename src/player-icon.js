// Only Home's current identity and verified, named table introductions may
// address Profiles. Nicknames, LAN packets and saved logs are display text.
import { CHAIN_ID } from './network.js'
import { validAccount } from './invitations.js'
import { icon } from './icons.js'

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

// Only an image source crosses into the DOM. Accounts owns the frame geometry.
function frame(svg, inside) {
  if (typeof svg !== 'string' || !svg.startsWith('<svg ')) return
  if (!Number.isInteger(inside) || inside <= 0 || inside > 10000) return
  return { diameter: inside / 100, src: 'data:image/svg+xml,' + encodeURIComponent(svg) }
}

const silhouette = icon('user-round', 32).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
const guestIcon = '<span class="profile-guest" style="mask-image:url(&quot;data:image/svg+xml,' +
  encodeURIComponent(silhouette) + '&quot;)"></span>'
function face({ portrait, ring, photo }) {
  const rim = photo ? ring : portrait
  let html = rim ? '<img class="account-picture" alt="" src="' + rim.src + '">' : ''
  if (photo && photo.length <= 80000 && /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(photo)) {
    const size = rim ? rim.diameter : 100
    html += '<img class="profile-photo" alt="" style="width:' + size + '%;height:' + size + '%" src="' + photo + '">'
  }
  return html || guestIcon
}

let nextId = 0
function badge(user, photo) {
  return { user, id: ++nextId, photo }
}
function markup(item, own = false) {
  return '<span class="profile-icon" aria-hidden="true" data-account="' + item.user +
    '" data-badge="' + item.id + '"' + (own ? ' data-self' : '') + '>' + face(item) + '</span>'
}
function update(item) {
  for (const node of globalThis.document?.querySelectorAll('.profile-icon[data-badge="' + item.id + '"]') ?? [])
    node.innerHTML = face(item)
}

// All seats rendered together share one typed plugin call. One name can
// appear in the table, the conversation and a dialog during the same render.
function batchPictures(request, rings = false) {
  const pending = new Map()
  let scheduled
  async function flush() {
    const entries = [...pending]
    pending.clear()
    scheduled = undefined
    for (let start = 0; start < entries.length; start += 64) {
      const batch = entries.slice(start, start + 64)
      try {
        const pictures = await request(batch.map(([name]) => name), 48)
        if (!Array.isArray(pictures) || pictures.length !== batch.length) continue
        pictures.forEach((row, i) => {
          const art = rings ? frame(row?.svg, row?.inside) : frame(row, 10000)
          if (!art) return
          for (const item of batch[i][1]) {
            if (rings) item.ring = art
            else item.portrait = art
            update(item)
          }
        })
      } catch {
        // A missing provider must leave photos and offline play usable.
      }
    }
  }
  return item => {
    if (!pending.has(item.user)) pending.set(item.user, [])
    pending.get(item.user).push(item)
    return (scheduled ??= Promise.resolve().then(flush))
  }
}

async function profilePhoto(user) {
  const path = await picturePath(user)
  return path ? thumbnail(path) : path
}

export function playerIcons(readPictures, readPhoto = profilePhoto, readRings) {
  const request = batchPictures(readPictures)
  const rings = batchPictures(readRings, true)
  const tables = new WeakMap()
  const guest = badge('')
  let self = guest
  // Photo and frame arrive independently. A late response cannot replace
  // a different seat or the next signed-in account's thumbnail.
  async function refresh(item, cacheKey) {
    try {
      const photo = await readPhoto(item.user)
      if (photo === undefined || (cacheKey && item !== self)) return
      const hadPhoto = !!item.photo
      item.photo = photo
      if (photo && !hadPhoto) await rings(item)
      if (!photo && hadPhoto && !item.portrait) await request(item)
      if (cacheKey && item !== self) return
      update(item)
      if (cacheKey) {
        if (photo) localStorage.setItem(cacheKey, photo)
        else localStorage.removeItem(cacheKey)
      }
    } catch {
      // Missing Profiles or a full disk cannot prevent play.
    }
  }

  function seatIcon(table, seat, online) {
    const user = table.ready && !table.recovery && table.introduction?.accounts?.[seat]
    if (!validAccount(user)) return seat === table.me ? markup(self, true) : markup(guest)
    if (user === self.user) return markup(self)
    let accounts = tables.get(table)
    if (!accounts) tables.set(table, accounts = new Map())
    let item = accounts.get(user)
    if (!item) accounts.set(user, item = badge(user))
    if (online && !item.requested) {
      item.requested = true
      void request(item)
      void refresh(item)
    }
    return markup(item)
  }

  async function setPlayerIcon(user, online) {
    user = validAccount(user) ? user : ''
    const key = CHAIN_ID && 'cryptopoly.profile.v2.' + CHAIN_ID + '.' + user
    let saved
    if (user && key) {
      try { saved = localStorage.getItem(key) } catch { /* Private browsing */ }
    }
    self = badge(user, saved)
    for (const node of globalThis.document?.querySelectorAll('.profile-icon[data-self]') ?? [])
      node.outerHTML = markup(self, true)
    if (user && online) await Promise.all([saved ? rings(self) : request(self), refresh(self, key)])
  }
  return { seatIcon, setPlayerIcon }
}

export const { seatIcon, setPlayerIcon } = playerIcons(
  (accounts, size) => globalThis.cryptopolyEscrow?.pictures?.(accounts, size),
  profilePhoto,
  (accounts, size) => globalThis.cryptopolyEscrow?.rings?.(accounts, size),
)
