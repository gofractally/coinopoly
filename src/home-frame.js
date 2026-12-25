// Home remains the top-level window. In the offline frame there is no
// supervisor, wallet or dock session. Only a display name and layout messages
// cross the boundary. A label never authenticates a player.
import { validAccount } from './invitations.js'
const host = location.host
const target =
  /^cryptopoly\./.test(host) && parent !== self && parent === top
    ? location.protocol + '//home.' + host.slice(host.indexOf('.') + 1)
    : ''
export const homeFrame = Boolean(target)
export const inOfflineFrame = homeFrame && !!document.querySelector('meta[name="pside-offline"]')
export const notifyHome = (type) => {
  if (target) parent.postMessage({ type }, target)
}
export async function homePlayer() {
  if (!homeFrame) return ''
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(null), 3500)
    function finish(account) {
      clearTimeout(timer)
      window.removeEventListener('message', receive)
      resolve(validAccount(account) ? account : '')
    }
    function receive(e) {
      if (e.source !== parent || e.origin !== target || e.data?.type !== 'cryptopoly-offline-user')
        return
      finish(e.data.account)
    }
    if (inOfflineFrame) {
      window.addEventListener('message', receive)
      notifyHome('cryptopoly-offline-who')
    } else {
      const dock = window.cryptopolyDock
      Promise.resolve(dock?.ready || dock?.hello?.()).then(
        (hello) => finish(hello?.account ?? dock?.account),
        () => finish(null),
      )
    }
  })
}
let ready = false
function announce() {
  if (ready && !inOfflineFrame) notifyHome('cryptopoly-offline-ready')
}
if (homeFrame)
  window.addEventListener('message', (e) => {
    if (e.origin !== target || e.source !== parent) return
    if (e.data?.dock === 1 && e.data.type === 'hello') announce()
  })

// Pinned SDKs before dock.fullscreen and isolated offline pages use the
// identical port contract, with Home deciding the app, user and authorization.
export function mountScreen(button, changed) {
  const api = window.cryptopolyDock?.fullscreen
  let active = false,
    busy = false
  const set = (value) => {
    active = value
    document.documentElement.classList.toggle('in-home-fullscreen', active)
    changed(active)
  }
  if (api) api.subscribe(set)
  else
    window.addEventListener('message', (e) => {
      if (
        e.origin === target &&
        e.source === parent &&
        e.data?.type === 'psibase-fullscreen-changed' &&
        typeof e.data.active === 'boolean'
      )
        set(e.data.active)
    })
  function ask(op) {
    if (api) return api[op]()
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel()
      const timeout = setTimeout(
        () => finish({ error: 'Home did not respond.' }),
        op === 'exit' ? 5000 : 120000,
      )
      function finish(answer) {
        clearTimeout(timeout)
        channel.port1.close()
        if (answer?.ok === true && typeof answer.active === 'boolean') resolve(answer.active)
        else reject(Error(answer?.error || 'Home declined full screen.'))
      }
      channel.port1.onmessage = (e) => finish(e.data)
      parent.postMessage({ type: 'psibase-fullscreen', op }, target, [channel.port2])
    })
  }
  async function toggle() {
    if (busy) return
    busy = true
    try {
      set(await ask(active ? 'exit' : 'request'))
    } catch (e) {
      if (!/(?:declined|denied)/i.test(e.message)) throw e
    } finally {
      busy = false
    }
  }
  window.addEventListener('keydown', (e) => {
    if (active && e.key === 'Escape' && !e.repeat && !document.querySelector('dialog[open]')) {
      e.preventDefault()
      void toggle().catch(() => button.focus())
    }
  })
  set(false)
  return toggle
}

export async function prepareHomeCopy() {
  if (!homeFrame || inOfflineFrame || !navigator.serviceWorker || !isSecureContext) return false
  const folder = new URL('/__offline__/', location.href)
  const url = new URL('sw.js', folder).href
  const registration = await navigator.serviceWorker.register(url, {
    scope: folder.href,
    updateViaCache: 'none',
  })
  // The online page is outside the worker's scope. Address the newly
  // installed registration directly, never wait for control of this page.
  const worker = registration.installing || registration.waiting || registration.active
  if (!worker || worker.scriptURL !== url || registration.scope !== folder.href) return false
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => done(false), 18000)
    function done(ok) {
      clearTimeout(timer)
      worker.removeEventListener('statechange', check)
      channel.port1.close()
      ready = ok
      announce()
      resolve(ok)
    }
    function check() {
      if (worker.state === 'redundant') return done(false)
      if (worker.state === 'activated' || worker.state === 'installed') {
        worker.removeEventListener('statechange', check)
        worker.postMessage('cryptopoly:check', [channel.port2])
      }
    }
    channel.port1.onmessage = (e) => done(e.data?.ok === true)
    worker.addEventListener('statechange', check)
    check()
  })
}
