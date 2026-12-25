// Only the dedicated practice shell contains the opt-in meta tag.
// File copies, embedded Home, PsiDE previews and wallet pages remain untouched.
export const offlineApp =
  document.querySelector('meta[name="cryptopoly-offline"]')?.content === 'solo' ||
  document.querySelector('meta[name="pside-offline"]')?.content === 'local'

export function offlineController(update) {
  const root = new URL('./', location.href)
  const worker = new URL('sw.js', root).href
  const mode = matchMedia('(display-mode: standalone)')
  let promptEvent,
    installed = false,
    activeCheck = 0
  const state = {
    ready: false,
    failed: false,
    waiting: false,
    checked: false,
    get standalone() {
      return mode.matches || navigator.standalone === true || installed
    },
    get canInstall() {
      return !!promptEvent && !state.standalone
    },
    async install() {
      if (!state.ready || !state.canInstall) return
      const prompt = promptEvent
      promptEvent = null
      await prompt.prompt()
      await prompt.userChoice
      update()
    },
    check,
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    promptEvent = e
    update()
  })
  window.addEventListener('appinstalled', () => {
    promptEvent = null
    installed = true
    update()
  })

  const sw = navigator.serviceWorker
  const ours = () => sw?.controller?.scriptURL === worker
  function inspect() {
    return new Promise((resolve, reject) => {
      const pair = new MessageChannel()
      pair.port1.onmessage = (e) => {
        pair.port1.close()
        if (e.data?.ok === true) resolve()
        else reject(Error('Game files are incomplete'))
      }
      sw.controller.postMessage('cryptopoly:check', [pair.port2])
    })
  }
  async function check() {
    const id = ++activeCheck
    let timer
    state.failed = false
    state.checked = false
    update()
    try {
      if (
        !isSecureContext ||
        !sw ||
        self !== top ||
        !['https:', 'http:'].includes(location.protocol)
      )
        throw Error('Open in a browser using localhost or HTTPS')
      const verify = async () => {
        // A cold offline launch must not depend on a network registration.
        const reg = ours()
          ? await sw.getRegistration(root.href)
          : await sw.register(worker, { scope: root.href, updateViaCache: 'none' })
        if (reg?.scope !== root.href) throw Error('Unexpected scope')
        state.waiting = !!reg.waiting
        reg.onupdatefound = () => {
          const candidate = reg.installing
          if (candidate)
            candidate.onstatechange = () => {
              if (candidate.state === 'installed' && reg.active && reg.waiting) {
                state.waiting = true
                update()
              }
            }
        }
        if (!ours()) await sw.ready
        if (!ours())
          await new Promise((resolve) =>
            sw.addEventListener('controllerchange', resolve, { once: true }),
          )
        if (!ours()) throw Error('Unexpected offline controller')
        await inspect()
      }
      await Promise.race([
        verify(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Offline preparation timed out')), 18000)
        }),
      ])
      if (id === activeCheck) state.ready = true
    } catch {
      if (id === activeCheck) {
        state.ready = false
        state.failed = true
      }
    } finally {
      clearTimeout(timer)
      if (id === activeCheck) {
        state.checked = true
        update()
      }
    }
  }
  window.addEventListener('online', () => {
    if (state.failed) void check()
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void check()
  })
  sw?.addEventListener('controllerchange', () => {
    if (state.checked) void check()
  })
  queueMicrotask(check)
  return state
}
