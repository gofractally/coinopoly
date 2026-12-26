// Offline practice only. A host exchanges one code pair per guest and moves
// guest-to-guest offers over those links. All game traffic uses direct links.
import { check, random, validPiece, hex32, canonical, sha } from './receipts.js'
import { certificate, gather, tableOptions, tableRules } from './protocol.js'
import { table } from './table.js'

const prefix = 'CPLAN1.'
const channelName = 'cryptopoly/lan/v1'
const validCount = (n) => Number.isInteger(n) && n >= 2 && n <= 4
const validName = (s) =>
  typeof s === 'string' &&
  s.length <= 26 &&
  s.trim() === s &&
  /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]*$/u.test(s)
function config(maxRounds, rules) {
  const cfg = tableOptions({ token: 'CREDITS', ante: 1000, maxRounds, ...tableRules(rules) })
  check(maxRounds !== 0 || cfg.openingRoll, 'Elimination tables require an opening roll.')
  return Object.freeze(cfg)
}
const validIndex = (i, n) => Number.isInteger(i) && i > 0 && i < n
const labelNames = (names) =>
  names.map((n, i) =>
    names.some((x, j) => j !== i && x.toLowerCase() === n.toLowerCase()) ? n + ' #' + (i + 1) : n,
  )

// No STUN/TURN and no public address supplied in an untrusted code. The
// browser may replace a private interface address with its local mDNS name.
function localAddress(host) {
  if (/^[a-z0-9-]{1,63}\.local\.?$/i.test(host)) return true
  if (/^(?:fc[\da-f]{2}|fd[\da-f]{2}|fe[89ab][\da-f]):[\da-f:]+$|^::1$/i.test(host)) return true
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false
  const parts = host.split('.').map(Number)
  return (
    parts.join('.') === host &&
    parts.every((x) => x <= 255) &&
    (parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31))
  )
}
function description(input, type, local = false) {
  check(
    input?.type === type &&
      typeof input.sdp === 'string' &&
      input.sdp.length < 32000 &&
      !input.sdp.includes('\0'),
    'Invalid local connection code.',
  )
  let candidates = 0
  const lines = []
  for (const line of input.sdp.split(/\r\n|\n|\r/)) {
    if (!line) continue
    const lower = line.trim().toLowerCase()
    if (/^a=\s*candidate/.test(lower)) {
      const fields = lower.split(/\s+/)
      if (
        !lower.startsWith('a=candidate:') ||
        fields[6] !== 'typ' ||
        fields[7] !== 'host' ||
        !localAddress(fields[4]) ||
        fields.includes('raddr')
      ) {
        check(local, 'Only local WebRTC candidates are allowed.')
        continue
      }
      candidates++
    }
    check(!/^a=\s*remote-candidates/.test(lower), 'Unexpected remote candidate list.')
    if (/^(?:c=|a=rtcp:|o=)/.test(lower)) {
      const address = lower.split(/\s+/).at(-1)
      if (address !== '0.0.0.0' && address !== '::' && !localAddress(address)) {
        check(local, 'Only local WebRTC addresses are allowed.')
        lines.push(line.replace(/\S+\s*$/, lower.includes('ip6') ? '::' : '0.0.0.0'))
        continue
      }
    }
    lines.push(line)
  }
  check(
    candidates > 0,
    'No private WebRTC route. Check local network permissions and Wi-Fi isolation.',
  )
  const result = { type, sdp: lines.join('\r\n') + '\r\n' }
  certificate(result)
  return result
}

function encode(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  return prefix + btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
}
function decode(code, type) {
  try {
    check(typeof code === 'string' && code.length < 64000)
    const text = code.replace(/\s+/g, '')
    check(text.startsWith(prefix))
    const v = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        Uint8Array.from(atob(text.slice(prefix.length)), (c) => c.charCodeAt(0)),
      ),
    )
    const fields =
      type === 'offer'
        ? ['count','description','id','maxRounds','name','seat', ...Object.keys(tableRules(v))].sort().join(',')
        : 'description,id,name,reply,seat'
    check(Object.keys(v).sort().join(',') === fields && hex32(v.id) && validName(v.name))
    if (type === 'offer') {
      check(validCount(v.count) && validIndex(v.seat, v.count) && Number.isInteger(v.maxRounds))
      check(canonical(tableRules(config(v.maxRounds, v))) === canonical(tableRules(v)))
    } else check(hex32(v.reply))
    v.description = description(v.description, type)
    return v
  } catch {
    throw Error(
      'Paste a complete local ' + (type === 'offer' ? 'invite' : 'answer') + ' from this game.',
    )
  }
}

// One link per device. host() returns one invite per guest, join(invite)
// returns the matching answer, connect(answer) applies it at the host.
// onTable receives the session. Wait for its "ready" change, then checkIn
// and accept like any other group. An unverified nickname is only a label.
export function lan(options = {}, callbacks = {}) {
  const { piece = 0, count = 2, maxRounds = 12 } = options
  const name = String(options.name || 'Player')
    .trim()
    .replace(/^@/, '')
    .normalize('NFC')
  check(
    validName(name),
    'Use a local nickname of 1–26 letters, numbers, spaces, dots, hyphens or underscores.',
  )
  check(validPiece(piece) && validCount(count), 'Choose a piece and two to four seats.')
  check(
    !options.escrow && !options.earn && !options.rewards && !options.funded,
    'Local tables are practice only.',
  )
  let id,
    me,
    n = count,
    cfg = config(maxRounds, options),
    names = [],
    channels = [],
    pcs = [],
    offers = []
  let closed = false,
    planned = false,
    starting = false,
    game,
    receive,
    disconnect,
    timer
  const pending = [],
    relayed = new Set()
  const link = {
    host,
    join,
    connect,
    close,
    get count() {
      return n
    },
    get me() {
      return me
    },
    get maxRounds() {
      return cfg.maxRounds
    },
    get openingRoll() {
      return !!cfg.openingRoll
    },
    get idleSeconds() {
      return cfg.idleSeconds ?? 120
    },
    get names() {
      return [...names]
    },
    get connected() {
      return channels.map((c, i) => i === me || c?.readyState === 'open')
    },
  }
  function update() {
    if (!closed) callbacks.onStatus?.(link)
  }
  function arm(ms) {
    clearTimeout(timer)
    timer = setTimeout(
      () => fail(Error('Local connection timed out. Join the same Wi-Fi and start a new table.')),
      ms,
    )
  }
  function begin(tableId, seat, size, rounds, rules) {
    check(!closed && !id, 'Start a new local connection.')
    id = tableId
    me = seat
    n = size
    cfg = config(rounds, rules)
    names = Array(n).fill('')
    names[me] = name
    channels = Array(n).fill(null)
    pcs = Array(n).fill(null)
    arm(15 * 60_000)
  }
  function release() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    offers.length = 0
    pending.length = 0
    for (const pc of pcs) pc?.close()
  }
  function close() {
    if (game) game.close()
    else release()
  }
  function fail(error) {
    if (closed) return
    close()
    callbacks.onError?.(error)
  }
  function lost(i) {
    if (closed) return
    if (disconnect) {
      clearTimeout(timer)
      disconnect(i)
    } else
      fail(Error('Local link to seat ' + (i + 1) + ' failed. Check Wi-Fi and start a new table.'))
  }
  function send(i, item) {
    const dc = channels[i],
      data = JSON.stringify(item)
    check(
      !closed && dc?.readyState === 'open' && dc.bufferedAmount < 1048576 && data.length < 64000,
      'Local WebRTC connection unavailable.',
    )
    dc.send(data)
  }
  function attach(i, dc) {
    if (
      closed ||
      channels[i] ||
      dc.label !== channelName ||
      !dc.ordered ||
      dc.maxPacketLifeTime != null ||
      dc.maxRetransmits != null
    ) {
      dc.close()
      return
    }
    channels[i] = dc
    dc.onerror = dc.onclose = () => lost(i)
    dc.onmessage = ({ data }) => {
      if (!closed) void incoming(i, data).catch(fail)
    }
    dc.onopen = () => {
      if (!closed) {
        update()
        void proceed().catch(fail)
      }
    }
  }
  async function pair(i, offer) {
    check(!closed && !pcs[i], 'Unexpected duplicate local connection.')
    const pc = (pcs[i] = new RTCPeerConnection({ iceServers: [] }))
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) lost(i)
    }
    if (!offer) {
      pc.addTransceiver('audio', { direction: 'sendrecv' })
      attach(i, pc.createDataChannel(channelName, { ordered: true }))
      await pc.setLocalDescription(await pc.createOffer())
    } else {
      pc.ondatachannel = (e) => attach(i, e.channel)
      await pc.setRemoteDescription(offer)
      const audio = pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio')
      check(audio, 'Missing audio transceiver.')
      audio.direction = 'sendrecv'
      await pc.setLocalDescription(await pc.createAnswer())
    }
    const local = await gather(pc)
    check(!closed, 'Local table closed.')
    return description(local, offer ? 'answer' : 'offer', true)
  }
  async function host() {
    begin(random(), 0, count, maxRounds, cfg)
    try {
      offers = await Promise.all(
        Array.from({ length: n - 1 }, async (_, j) => ({
          id,
          seat: j + 1,
          count: n,
          maxRounds,
          ...tableRules(cfg),
          name,
          description: await pair(j + 1),
        })),
      )
      return offers.map(encode)
    } catch (e) {
      release()
      throw e
    }
  }
  async function join(code) {
    const invite = decode(code, 'offer')
    check(!options.requireCircuit || invite.openingRoll === true,
      'This invite uses an earlier board. Ask the host to create a new game.')
    begin(invite.id, invite.seat, invite.count, invite.maxRounds, invite)
    names[0] = invite.name
    try {
      const reply = await sha(canonical(invite))
      return encode({ id, seat: me, name, reply, description: await pair(0, invite.description) })
    } catch (e) {
      release()
      throw e
    }
  }
  async function connect(code) {
    const a = decode(code, 'answer'),
      i = a.seat
    check(
      !closed &&
        me === 0 &&
        id === a.id &&
        validIndex(i, n) &&
        offers[i - 1] &&
        a.reply === (await sha(canonical(offers[i - 1]))),
      'That answer belongs to a different invite.',
    )
    check(!names[i], 'This local seat already has an answer.')
    names[i] = a.name
    try {
      await pcs[i].setRemoteDescription(a.description)
    } catch (e) {
      names[i] = ''
      throw e
    }
    update()
    return i
  }
  async function incoming(i, data) {
    check(typeof data === 'string' && data.length < 64000, 'Invalid local message.')
    const msg = JSON.parse(data)
    if (msg?.kind === 'play') {
      if (receive) receive(i, msg.item)
      else {
        check(pending.length < 128, 'Too many pending messages.')
        pending.push([i, msg.item])
      }
      return
    }
    if (msg?.kind === 'roster') {
      check(
        i === 0 &&
          !planned &&
          Array.isArray(msg.names) &&
          msg.names.length === n &&
          msg.names.every(validName) &&
          names[0] === msg.names[0] &&
          msg.names[me] === name,
        'The local table roster changed.',
      )
      names = msg.names
      planned = true
      arm(45_000)
      update()
      await Promise.all(
        names.map(async (_, to) => {
          if (to > me) send(0, { kind: 'relay', to, description: await pair(to) })
        }),
      )
      await proceed()
      return
    }
    check(msg?.kind === 'relay' && planned, 'Unexpected local signal.')
    const from = me === 0 ? i : msg.from,
      to = me === 0 ? msg.to : me
    check(
      (me === 0 || i === 0) &&
        validIndex(from, n) &&
        validIndex(to, n) &&
        from !== to &&
        !relayed.has(from + ':' + to),
      'Unexpected pair signal.',
    )
    relayed.add(from + ':' + to)
    const d = description(msg.description, from < to ? 'offer' : 'answer')
    if (me === 0) send(to, { kind: 'relay', from, description: d })
    else if (from < me) send(0, { kind: 'relay', to: from, description: await pair(from, d) })
    else await pcs[from].setRemoteDescription(d)
  }
  async function proceed() {
    if (closed || starting || !link.connected.every(Boolean)) return
    if (me === 0 && !planned) {
      planned = true
      arm(45_000)
      for (let i = 1; i < n; i++) send(i, { kind: 'roster', names })
    }
    if (!planned) return
    starting = true
    offers.length = 0
    const mesh = {
      id,
      me,
      names: labelNames(names),
      numbers: names.map((_, i) => String(i + 1)),
      config: cfg,
      pcs,
      send: (to, item) => send(to, { kind: 'play', item }),
      close: release,
      onDisconnect(fn) {
        disconnect = fn
      },
      listen(fn) {
        receive = fn
        for (const pair of pending.splice(0)) fn(...pair)
      },
    }
    const session = await table(mesh, {
      piece,
      lan: true,
      callbacks: {
        createSocial: callbacks.createSocial,
        onChange(s, event) {
          if (event === 'ready') clearTimeout(timer)
          if (event === 'error' && !s.ready) return fail(Error(s.error))
          callbacks.onChange?.(s, event)
        },
      },
    })
    if (closed) return session.close()
    game = session
    await callbacks.onTable?.(game)
  }
  return link
}
