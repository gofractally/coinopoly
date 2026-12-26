import { icon } from './icons.js'
import { soloConversation } from './solo-chat.js'
import { dealCards } from './deal-card.js'
import { messageClock } from './message-clock.js'
import { makeQuote } from './negotiation.js'
import { BOARD, purchaseRequest } from './engine.js'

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
export function createSocial(pc, s, send, { notice, changed, model, execute }) {
  const solo = s.local && model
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
    !solo &&
    !s.lan &&
    others.every((peer) => peer.channel) &&
    !!(navigator.mediaDevices?.getUserMedia || preview?.microphone)
  const root = document.createElement('section')
  root.className = 'conversation'
  root.setAttribute('aria-label', 'Table chat')
  root.innerHTML = `<div class="calltools"></div>
   <div class="chatlines" role="log" aria-live="polite" aria-relevant="additions">
    <div class="chatstart">${icon('lock-keyhole', 15)}<span>Private to this table. Messages disappear when you leave.</span></div>
   </div>
   <form class="writechat"><input type="text" maxlength="${limit}" name="message" autocomplete="off" placeholder="Message the table" aria-label="Message the table"><button type="submit" aria-label="Send message" title="Send message">${icon('send-horizontal', 17)}</button></form>`
  const get = (id) => root.querySelector(id)
  const lines = get('.chatlines'),
    tools = get('.calltools'),
    form = get('form'),
    compose = get('input')
  const clock = messageClock()
  let paceTimer
  let response = ''
  const status = (line) => {
    response = line
    update()
  }
  const deals =
    solo && model.decisions && execute
      ? dealCards(s, {
          execute,
          lines,
          compose,
          record: (text) => replies.record(text),
          notice,
          status,
        })
      : null
  const replies =
    solo &&
    soloConversation(s, model, {
      show(from, body, quote) {
        clock.posted(from)
        append(from, body)
        if (quote) deals?.mount(quote)
      },
      pending: (seat) => deals?.get(seat),
      supersede: (seat) => deals?.dismiss('Replaced', seat),
      waiting: (seat, cancel, q) => deals?.waiting(seat, cancel, q),
      deliver: clock.deliver,
      execute,
      status,
    })
  if (solo) {
    get('.chatstart span').textContent =
      'Mention ' +
      s.names.slice(1).join(' or ') +
      ' to choose who replies. Your recent chat and board go to the local model.' +
      (deals ? ' Trade anytime. Accept a card or type “@Nova accept”. One message every 3s.' : '')
    compose.placeholder = deals ? 'Ask or propose a trade…' : 'Ask an opponent…'
    tools.setAttribute('role', 'status')
  }
  let unread = 0,
    localTrack,
    entering = false,
    stopped = false,
    muted = false,
    silent = false,
    rev = 0,
    sentState = ''
  const voice = () => (localTrack ? (muted ? 'muted' : 'on') : 'off')
  function updateJump() {
    const jump = tools.querySelector('.jump-offer')
    if (!jump) return
    const cards = [...lines.querySelectorAll('.deal-card:not(.past)')]
    if (!cards.length) return jump.remove()
    // Walk backwards from the latest message through every open deal.
    // Use the bottom of each card so the action buttons stay in reach.
    const bottom = lines.getBoundingClientRect().bottom
    const earlier = cards
      .reverse()
      .find((card) => card.getBoundingClientRect().bottom < bottom - 12)
    const latest = !earlier && lines.scrollHeight - lines.scrollTop - lines.clientHeight > 8
    const target = earlier || cards[0]
    jump.textContent = latest
      ? 'Latest ↓'
      : cards.length === 1
        ? 'View offer'
        : s.names[target.dataset.seat] + ' ↑'
    jump.onclick = () => {
      if (latest) lines.scrollTop = lines.scrollHeight
      else focusOffer(Number(target.dataset.seat))
    }
  }
  if (solo) lines.addEventListener('scroll', updateJump, { passive: true })
  const update = () => {
    if (solo) {
      tools.textContent = stopped ? 'Table closed' : response || model.label
      const card = lines.querySelector('.deal-card:not(.past)')
      if (card && !deals.sending) {
        const jump = document.createElement('button')
        jump.type = 'button'
        jump.className = 'jump-offer'
        tools.append(jump)
        updateJump()
      }
      compose.disabled = stopped || !!deals?.sending
      pace()
      changed()
      return
    }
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
    pace()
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
    if (solo) return update()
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
              ? 'Enable Coinopoly under May use the camera and microphone in Home, reopen it and allow microphone access.'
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
    const scroll = from === s.me || lines.scrollHeight - lines.scrollTop - lines.clientHeight < 48
    const el = document.createElement('div')
    el.className = 'chat-entry' + (from === s.me ? ' mine' : '')
    const who = document.createElement('b'),
      stamp = document.createElement('time'),
      text = document.createElement('span')
    stamp.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    who.textContent = from === s.me ? 'You' : s.names[from]
    text.textContent = body
    el.append(who, stamp, text)
    lines.append(el)
    while (lines.children.length > 101) {
      const first = lines.querySelector('.chat-entry,.deal-card.past')
      if (!first) break
      first.remove()
    }
    if (!root.isConnected || !root.offsetWidth || document.hidden) unread++
    if (scroll) lines.scrollTop = lines.scrollHeight
    changed()
    return el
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
  const sendIcon = sendButton.innerHTML
  function pace() {
    clearTimeout(paceTimer)
    const left = clock.remaining(s.me)
    const secs = Math.ceil(left / 1000)
    sendButton.disabled = stopped || compose.disabled || left > 0
    sendButton.title = left ? 'Send again in ' + secs + 's' : 'Send message'
    if (left) {
      sendButton.textContent = secs + 's'
      if (!stopped) paceTimer = setTimeout(pace, left - (secs - 1) * 1000)
    } else sendButton.innerHTML = sendIcon
  }
  function publishText(text, q) {
    if (!text || stopped || deals?.sending) return false
    // The retraction command operates the card directly even if the
    // author's next conversational turn has not arrived yet.
    if (solo && !q && /^(?:@\w+[, ]+)?retract(?:\s+@\w+)?[.!]?$/i.test(text) && deals?.handle(text))
      return true
    if (clock.remaining(s.me)) {
      notice('Next message in ' + Math.ceil(clock.remaining(s.me) / 1000) + 's')
      return false
    }
    const last = lines.lastElementChild
    if (solo) {
      if (q || !deals?.handle(text)) {
        if (replies.send(text, q) === false) return false
      }
    } else send({ text })
    clock.posted(s.me)
    pace()
    const created = lines.lastElementChild
    append(s.me, text)
    if (solo && last !== created && created?.matches('.deal-card.outgoing:not(.past)')) {
      lines.append(created)
      lines.scrollTop = lines.scrollHeight
      updateJump()
    }
    return true
  }
  function sendText(e) {
    e.preventDefault()
    try {
      if (!publishText(normalize(compose.value))) return
      compose.value = ''
      compose.focus()
    } catch (e) {
      notice(e.message)
    }
  }
  function sendOffer(a) {
    if (!deals || !s.soloDeals) throw Error('Start a new solo game to send a live offer.')
    const buy = purchaseRequest(a.type)
    const q = makeQuote(s, a.to, {
      side: buy ? 'buy' : 'sell',
      id: a.id,
      price: a.price,
      shares: a.shares ?? 100,
    })
    const lot = a.shares ? a.shares + (a.shares === 1 ? ' share of ' : ' shares of ') : ''
    if (replies.busy(a.to)) throw Error('Finish or retract the previous request first.')
    const text =
      '@' +
      s.names[q.seat] +
      ', I’ll ' +
      q.terms.side +
      ' ' +
      lot +
      BOARD[a.id].name +
      ' for ' +
      a.price +
      ' credits total.'
    return publishText(text, q)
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
      if (!text || !peer.incoming() || peer.deferred) return
      if (clock.take(from)) append(from, text)
      else {
        // Ordered RTC delivery can compress an honest sender's 3s gap.
        // Buffer at most one message per peer and pace it locally.
        peer.deferred = new AbortController()
        clock.deliver(from, peer.deferred.signal).then(
          () => {
            peer.deferred = null
            if (!stopped) append(from, text)
          },
          () => {},
        )
      }
    }
  }
  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(paceTimer)
    if (replies) replies.stop()
    deals?.stop()
    leave()
    for (const { sound, deferred } of others) {
      deferred?.abort()
      sound.pause()
      sound.srcObject = null
    }
  }
  function focusOffer(seat) {
    const cards = [...lines.querySelectorAll('.deal-card:not(.past)')]
    const card = Number.isInteger(seat)
      ? cards.find((e) => e.dataset.seat === String(seat))
      : cards.at(-1)
    if (card)
      lines.scrollTop +=
        card.getBoundingClientRect().bottom - lines.getBoundingClientRect().bottom + 8
  }
  function mount(parent) {
    if (!parent || root.parentElement === parent) return
    parent.replaceChildren(root)
    unread = 0
    lines.scrollTop = lines.scrollHeight
    update()
    if (deals?.pending || deals?.outgoing.length) focusOffer()
  }
  if (solo) tools.textContent = model.label
  return {
    refreshDeal() {
      const count = deals?.all.length
      deals?.refresh()
      if (count !== deals?.all.length) update()
    },
    get pendingDeal() {
      return deals?.pending
    },
    get pendingDeals() {
      return deals?.all || []
    },
    get outgoing() {
      return deals?.outgoing || []
    },
    get outboundQuotes() {
      return deals?.outboundQuotes || []
    },
    focusOffer,
    sendOffer,
    speakRemaining: clock.remaining,
    busyWith: (seat) => !!(stopped || !deals || deals.get(seat) || replies.busy(seat)),
    propose(q, text) {
      if (
        !deals ||
        stopped ||
        replies.busy(q.seat) ||
        deals.get(q.seat) ||
        compose.value.trim() ||
        !clock.take(q.seat) ||
        !replies.initiate(q, text)
      )
        return false
      if (!root.isConnected || !root.offsetWidth)
        notice(s.names[q.seat] + ' sent you an offer · Open Chat')
      return true
    },
    withdraw(q) {
      if (stopped || !deals?.withdraw(q)) return false
      update()
      return true
    },
    announce(seat, text) {
      if (!solo || stopped || seat === s.me || !s.names[seat] || !clock.take(seat)) return false
      replies.observe(seat, text)
      const el = append(seat, text)
      if (deals?.pending) update()
      return (label) => {
        let note = el.querySelector('small')
        if (!note) {
          note = document.createElement('small')
          el.append(note)
        }
        note.textContent = label === 'open' ? 'Open offer' : label[0].toUpperCase() + label.slice(1)
      }
    },
    get thinking() {
      return !!replies?.thinking
    },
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
