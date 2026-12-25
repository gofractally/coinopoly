// The only identity used here is Home's own seat. Names, invitations and
// replay data are never used as an address or sent to Profiles.
import { validAccount } from './invitations.js'
import { icon } from './icons.js'

// Same 5x5 mirrored account mark as Contacts and Forum.
export function accountMark(user) {
  if (!validAccount(user)) return icon('user-round', 32)
  let h = 2166136261
  for (const c of user) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  const cells = []
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      if ((h >>> (3 * y + Math.min(x, 4 - x))) & 1)
        cells.push('<rect x="' + (x + 1) + '" y="' + (y + 1) + '" width="1.02" height="1.02"/>')
    }
  }
  if (!cells.length) return icon('user-round', 32)
  return '<svg viewBox="0 0 7 7" aria-hidden="true" fill="hsl(' + h % 360 + ' 65% 62%)">' + cells.join('') + '</svg>'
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

let generation = 0
let face = accountMark('')
export const myIcon = () => '<span class="profile-icon" aria-hidden="true">' + face + '</span>'

export async function setPlayerIcon(user, online) {
  const request = ++generation
  const key = 'cryptopoly.profile.v1.' + user
  const render = (picture) => {
    face = picture && picture.length <= 80000 && /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(picture)
      ? '<img alt="" src="' + picture + '">'
      : accountMark(user)
    // Never redraw the game or interrupt an open dialog for a late picture.
    for (const node of document.querySelectorAll('.profile-icon')) node.innerHTML = face
  }
  let saved
  if (validAccount(user)) {
    try { saved = localStorage.getItem(key) } catch { /* Private browsing */ }
  }
  render(saved)
  if (!validAccount(user) || !online) return
  try {
    const path = await picturePath(user)
    if (request !== generation || path === undefined) return
    const picture = path ? await thumbnail(path) : ''
    if (request !== generation || picture === undefined) return
    render(picture)
    if (picture) localStorage.setItem(key, picture)
    else localStorage.removeItem(key)
  } catch {
    // A missing profile service or full disk cannot prevent local play.
  }
}
