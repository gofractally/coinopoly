import { chatGuard } from './chat-guard.js'
import { icon } from './icons.js'

// RTC carries table chat and voice. Entries remain in this tab for one match
// and are kept out of the signed game state and saved recovery documents.
const limit = 360
const normalize = (t) =>
  typeof t === 'string' && t.length <= limit
    ? t.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, ' ').trim()
    : ''
function rate() {
  const recent = []
  return () => {
    const now = performance.now()
    while (recent.length && recent[0] < now - 4000) recent.shift()
    if (recent.length >= 8) return false
    recent.push(now)
    return true
  }
}
export function createSocial(pc, s, send, { notice, changed, badge, handleCommand }) {
  const connections = Array.isArray(pc) ? pc : s.me === 0 ? [null, pc] : [pc, null]
  const peers = connections.map((connection, id) => {
    if (!connection || id === s.me) return null
    const channel = connection.getTransceivers?.().find((t) => t.receiver.track.kind === 'audio')
    const sound = new Audio()
    sound.autoplay = false
    return {
      id,
      channel,
      sound,
      output: channel ? new MediaStream([channel.receiver.track]) : null,
      remote: 'off',
      blocked: false,
      incoming: rate(),
      stateRate: rate(),
      delivery: Promise.resolve(),
    }
  })
  const others = peers.filter(Boolean)
  const preview = globalThis.psiPreview?.dock?.peer
  const supported =
    !s.lan &&
    others.every((peer) => peer.channel) &&
    !!(navigator.mediaDevices?.getUserMedia || preview?.microphone)
  const root = document.createElement('section')
  root.className = 'conversation'
  root.setAttribute('aria-label', 'Table chat')
  root.innerHTML = `<div class="calltools"></div>
   <div class="chatlines" role="log" aria-live="polite" aria-relevant="additions">
    <div class="chatstart">${icon('lock-keyhole', 15)}<span>Keep it friendly. No links, ads or personal details. Players may use AI to check text. Voice is unfiltered.</span></div>
   </div>
   <div class="quote-tray" aria-live="polite"></div>
   <form class="writechat"><input type="text" maxlength="${limit}" name="message" autocomplete="off" placeholder="${chatGuard.model?'AI checks text · /help':'Message the table or type /help'}" aria-label="Message the table"><button type="submit" aria-label="Send message" title="Send message">${icon('send-horizontal', 17)}</button></form>`
  const get = (id) => root.querySelector(id)
  const lines = get('.chatlines'),
    tools = get('.calltools'),
    form = get('form'),
    compose = get('input')
  const outgoing = rate()
  let unread = 0,
    localTrack,
    entering = false,
    stopped = false,
    muted = false,
    silent = false,
    rev = 0,
    sentState = ''
  const voice = () => (localTrack ? (muted ? 'muted' : 'on') : 'off')
  const update = () => {
    const btn = (id, ic, text, hint = text) =>
      `<button type="button" data-chat="${id}" title="${hint}" aria-label="${hint}">${icon(ic, 15)}${text}</button>`
    const inCall = others.filter((p) => p.remote !== 'off')
    const count = inCall.length + Number(!!localTrack)
    const both = localTrack && inCall.length > 0
    const blocked = others.some((p) => p.blocked)
    let text = stopped
      ? 'Table closed'
      : !supported
        ? 'Voice unavailable'
        : entering
          ? 'Connecting…'
          : localTrack && !both
            ? 'Waiting for player'
            : count
              ? count + ' in voice'
              : 'Voice chat'
    const state = others.length === 1 && inCall[0]?.remote === 'muted' ? ' · peer muted' : ''
    const controls = localTrack
      ? btn('mute', muted ? 'mic-off' : 'mic', muted ? 'Unmute' : 'Mute') +
        btn(
          'quiet',
          silent ? 'volume-off' : 'volume-2',
          '',
          silent ? 'Hear player' : 'Silence player',
        ) +
        btn('leave', 'phone-off', '', 'Leave voice')
      : !supported || entering || stopped
        ? ''
        : btn('enter', 'headphones', 'Join voice')
    tools.innerHTML = `<span class="voice-caption ${both ? 'green' : ''}">${icon(localTrack && !muted ? 'mic' : 'mic-off', 14)}${text}${state}</span>
      ${blocked && localTrack ? btn('play', 'volume-2', 'Listen') : ''}${controls}`
    compose.disabled = stopped
    form.querySelector('button').disabled = stopped || checking
    changed()
  }
  async function playOne(p) {
    const { sound, output } = p
    if (!localTrack || p.remote === 'off' || silent || stopped) {
      sound.pause()
      sound.srcObject = null
      p.blocked = false
      return
    }
    if (sound.srcObject !== output) sound.srcObject = output
    try {
      await sound.play()
      p.blocked = false
    } catch (e) {
      p.blocked = e.name === 'NotAllowedError'
    }
    update()
  }
  const play = () => Promise.all(others.map(playOne))
  function publish() {
    if (!stopped && sentState !== voice()) {
      send({ voice: voice() })
      sentState = voice()
    }
  }
  function wire() {
    for (const p of others) {
      if (!p.channel) continue
      p.delivery = p.delivery
        .then(async () => {
          const track =
            !stopped && p.remote !== 'off' && localTrack?.readyState === 'live' ? localTrack : null
          if (p.channel.sender.track !== track) await p.channel.sender.replaceTrack(track)
        })
        .catch(() => {
          if (!stopped && localTrack) {
            leave()
            notice('Voice could not connect. Text chat is still available.')
          }
        })
    }
    void play()
  }
  function release() {
    try {
      Promise.resolve(preview?.releaseMicrophone?.()).catch(() => {})
    } catch {}
  }
  function leave() {
    rev++
    entering = false
    localTrack?.stop()
    localTrack = undefined
    release()
    muted = false
    silent = false
    wire()
    try {
      publish()
    } catch {}
    update()
  }
  async function join() {
    if (!supported || stopped || entering || localTrack) return
    const current = ++rev
    entering = true
    update()
    try {
      const stream = await (preview?.microphone?.() ??
        navigator.mediaDevices.getUserMedia({
          video: false,
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        }))
      const track = stream.getAudioTracks()[0]
      for (const t of stream.getTracks()) if (t !== track) t.stop()
      if (stopped || current !== rev || !track || track.readyState !== 'live') {
        track?.stop()
        release()
        return
      }
      localTrack = track
      track.onended = () => {
        if (track === localTrack) leave()
      }
      publish()
      wire()
    } catch (e) {
      leave()
      if (!stopped)
        notice(
          e.name === 'NotFoundError'
            ? 'No microphone found. Text chat is still available.'
            : globalThis.cryptopolyDock && !globalThis.psiPreview
              ? 'Enable Cryptopoly under May use the camera and microphone in Home, reopen it and allow microphone access.'
              : 'Microphone unavailable. Check browser permission or keep using text chat.',
        )
    } finally {
      entering = false
      update()
    }
  }
  tools.addEventListener('click', (e) => {
    const id = e.target.closest('[data-chat]')?.dataset.chat
    if (id === 'enter') void join()
    if (id === 'leave') leave()
    if (id === 'play') void play()
    if (id === 'quiet') {
      silent = !silent
      void play()
      update()
    }
    if (id === 'mute' && localTrack) {
      muted = !muted
      localTrack.enabled = !muted
      publish()
      update()
    }
  })
  function append(from, body) {
    s.chatActivity?.(from)
    const scroll = from === s.me || lines.scrollHeight - lines.scrollTop - lines.clientHeight < 20
    const el = document.createElement('div')
    el.className = 'chat-entry' + (from === s.me ? ' mine' : '')
    const who = document.createElement('b'),
      stamp = document.createElement('time'),
      text = document.createElement('span')
    stamp.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    who.textContent = from === s.me ? 'You' : s.names[from]
    text.textContent = body
    if (badge) el.insertAdjacentHTML('afterbegin', badge(from))
    el.append(stamp, who, text)
    lines.append(el)
    while (lines.children.length > 101) lines.children[1].remove()
    if (!root.isConnected || !root.offsetWidth || document.hidden) unread++
    if (scroll) lines.scrollTop = lines.scrollHeight
    changed()
  }
  // An isolated Home frame has no form-submission permission. These
  // controls send only over the data channel, without navigating the frame.
  form.addEventListener('submit', (e) => e.preventDefault())
  compose.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) sendText(e)
  })
  const sendButton = form.querySelector('button')
  sendButton.type = 'button'
  sendButton.addEventListener('click', sendText)
  let checking=false
  async function sendText(e) {
    e.preventDefault()
    const text = normalize(compose.value)
    if (!text || stopped || checking) return
    // Commands originate only in local input. Received text is never executable.
    if (handleCommand?.(text,compose)) return
    if (!outgoing()) return notice('Please slow down and send again.')
    const version=chatGuard.version
    checking=true
    sendButton.disabled=true
    try {
      const reason=await chatGuard.check(text,true)
      if(stopped || version!==chatGuard.version || normalize(compose.value)!==text)return
      if(reason)return notice(reason)
      send({ text })
      append(s.me, text)
      compose.value = ''
      compose.focus()
    } catch (e) {
      notice(e.message)
    } finally {
      checking=false
      sendButton.disabled=stopped
    }
  }
  function receive(item, from = 1 - s.me) {
    const peer = peers[from]
    if (!peer) return
    if (stopped || !item || typeof item !== 'object') return
    if (['off', 'muted', 'on'].includes(item.voice) && peer.stateRate()) {
      peer.remote = item.voice
      wire()
      update()
    } else {
      const text = normalize(item.text)
      if (!text || !peer.incoming())return
      const version=chatGuard.version
      const verdict=chatGuard.check(text)
      const show=reason=>{if(!reason && !stopped && version===chatGuard.version) append(from,text)}
      if(typeof verdict==='string')show(verdict)
      else void verdict.then(show)
    }
  }
  function stop() {
    if (stopped) return
    stopped = true
    leave()
    for (const { sound } of others) {
      sound.pause()
      sound.srcObject = null
    }
  }
  function mount(parent) {
    if (!parent || root.parentElement === parent) return
    parent.replaceChildren(root)
    unread = 0
    lines.scrollTop = lines.scrollHeight
    update()
  }
  return {
    receive,
    mount,
    stop,
    get unread() {
      return unread
    },
    get talking() {
      return !!localTrack
    },
    get muted() {
      return muted
    },
    get root() {
      return root
    },
    leave,
  }
}
