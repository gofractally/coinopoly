// Named Home introductions. The dock authenticates and routes the account
// and instance of each frame. Never read either sender label from its body.
import { encodeEnvelope, decodeEnvelope } from './invitation-codec.js'
import { canonical, check, hex, hex32, random, RANKED_BITS } from './receipts.js'

const write = new TextEncoder()
const read = new TextDecoder('utf-8', { fatal: true })
const validAccount = (name) =>
  typeof name === 'string' && /^(?=.{1,24}$)[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)
const validInstance = (id) => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id)
const raw = (value) => Uint8Array.from(value.match(/../g), (p) => parseInt(p, 16))
const curve = { name: 'ECDH', namedCurve: 'P-256' }
const lifetime = 90_000
const fragment = 3500
const keys = ['token', 'tokenId', 'ante', 'anteUnits', 'maxRounds', 'funded']
const optionalRules = (s) => ['openingRoll', 'idleSeconds'].filter(k => s?.[k] !== undefined)
const cfgOf = (s) => ({
  ...Object.fromEntries([...keys, ...optionalRules(s)].map((k) => [k, s[k]])),
  ...(s.earn === true && s.power === false ? { power: false } : {}),
  ...(s.earn === true ? { earn: true, allSeatBits: s.allSeatBits } : {}),
})
const exact = (obj, ...names) =>
  !!obj &&
  typeof obj === 'object' &&
  Object.keys(obj).length === names.length &&
  names.every((k) => Object.hasOwn(obj, k))
const validKey = (k) => typeof k === 'string' && /^04[0-9a-f]{128}$/.test(k)
const json = (type, val, id) => encodeEnvelope(type, write.encode(canonical(val)), id)

// A group uses the same envelope, key agreement and sealed signaling as a
// duel. Both parties derive per-link keys covering the entire agreed roster.
export { validAccount, validInstance, validKey, exact, cfgOf, validTerms, json,
  exchange, sessionKeys, confirmation, verified, protection, fragment }

function validTerms(s) {
  const earn = s?.earn === true
  return (
    exact(s, ...keys, ...(earn && s.power === false ? ['power'] : []), ...(earn ? ['earn', 'allSeatBits'] : []), ...optionalRules(s)) &&
    (s.openingRoll === undefined || typeof s.openingRoll === 'boolean') &&
    (s.idleSeconds === undefined || s.idleSeconds === 0 ||
      (Number.isInteger(s.idleSeconds) && s.idleSeconds >= 75 && s.idleSeconds <= 3600)) &&
    (!earn || !s.openingRoll) &&
    typeof s.funded === 'boolean' &&
    typeof s.token === 'string' &&
    /^[A-Z0-9.-]{1,16}$/.test(s.token) &&
    Number.isInteger(s.tokenId) &&
    (earn
      ? !s.funded && s.tokenId === 0 && s.token === 'OPLY' && s.ante === 100000 &&
        s.allSeatBits === (s.power === false ? 0 : RANKED_BITS)
      : s.tokenId > 0) &&
    s.tokenId <= 0xffffffff &&
    (!s.funded || s.token === String(s.tokenId)) &&
    Number.isSafeInteger(s.ante * 4) &&
    Number.isSafeInteger(s.ante) &&
    s.ante > 0 &&
    String(s.ante) === s.anteUnits &&
    Number.isInteger(s.maxRounds) &&
    (s.maxRounds >= 1 || (s.maxRounds === 0 && !earn && s.openingRoll === true && s.idleSeconds !== undefined)) &&
    s.maxRounds <= 32
  )
}

async function exchange() {
  const pair = await crypto.subtle.generateKey(curve, false, ['deriveBits'])
  return { pub: hex(await crypto.subtle.exportKey('raw', pair.publicKey)), priv: pair.privateKey }
}

async function sessionKeys(slot) {
  const pub = slot.host ? slot.guestKey : slot.invite.key
  const remote = await crypto.subtle.importKey('raw', raw(pub), curve, false, [])
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: remote }, slot.exchange.priv, 256)
  const secret = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey'])
  new Uint8Array(bits).fill(0)
  const derive = (purpose, params, usages) =>
    crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: raw(slot.invite.id),
        info: write.encode(
          canonical(['cryptopoly/invitation/v1', purpose, slot.address, slot.invite, slot.guestKey]),
        ),
      },
      secret,
      params,
      false,
      usages,
    )
  return Promise.all([
    derive('description', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']),
    derive('confirmation', { name: 'HMAC', hash: 'SHA-256', length: 256 }, ['sign', 'verify']),
  ])
}

// Both ends prove they possess the private key belonging to the public key
// delivered under their own authenticated address, before sending any SDP.
function proof(slot, role, challenge) {
  return write.encode(canonical(['cryptopoly/confirm/v1', slot.invite.id, role, challenge]))
}
async function confirmation(slot, role, challenge) {
  const mac = hex(await crypto.subtle.sign('HMAC', slot.confirm, proof(slot, role, challenge)))
  return { id: slot.invite.id, challenge, mac }
}
async function verified(slot, role, message) {
  return (
    exact(message, 'id', 'challenge', 'mac') &&
    message.id === slot.invite.id &&
    hex32(message.challenge) &&
    hex32(message.mac) &&
    crypto.subtle.verify('HMAC', slot.confirm, raw(message.mac), proof(slot, role, message.challenge))
  )
}
function decodeCP(text, role, slot) {
  check(
    typeof text === 'string' && text.length < 64000 && text.startsWith('CP1.'),
    'Invalid game invitation.',
  )
  const info = JSON.parse(read.decode(Uint8Array.from(atob(text.slice(4)), (x) => x.charCodeAt(0))))
  const offer = role === 0
  check(
    offer
      ? exact(info, 'description', 'seat', 'nonce', 'cfg', 'network')
      : exact(info, 'description', 'seat', 'nonce'),
    'Unexpected WebRTC fields.',
  )
  check(
    exact(info.description, 'sdp', 'type') &&
      info.description.type === (offer ? 'offer' : 'answer') &&
      typeof info.description.sdp === 'string' &&
      /^a=fingerprint:sha-256 ([\da-f]{2}:){31}[\da-f]{2}\r?$/im.test(info.description.sdp),
    'Missing WebRTC certificate.',
  )
  check(
    exact(info.seat, 'name', 'account', 'piece', 'raw', 'key', 'commitment') &&
      info.seat.name === '@' + slot.address.accounts[role] &&
      info.seat.account === slot.numbers[role],
    'The game seat does not match its authenticated Home account.',
  )
  check(hex32(info.nonce), 'Invalid game nonce.')
  if (offer) {
    check(
      canonical(info.cfg) === canonical(slot.invite.cfg),
      'The host changed the table after the invitation.',
    )
    slot.nonce = info.nonce
  } else check(info.nonce === slot.nonce, 'The answer is for a different table.')
}

function protection(slot, role, index, total, iv) {
  const context = canonical([
    'cryptopoly/signal/v1',
    slot.address,
    slot.invite,
    slot.guestKey,
    role,
    index,
    total,
  ])
  return { name: 'AES-GCM', iv, additionalData: write.encode(context) }
}

// The same API runs in a Home frame and an explicitly provisioned PsiDE
// sandbox. Outside either one, report unavailable instead of impersonating
// a signed-in user with a page-local username or a broadcast channel.
export async function invitations(
  callbacks = {},
  dock = globalThis.cryptopolyDock,
  wallet = globalThis.cryptopolyEscrow,
) {
  const port = dock?.peer
  if (!port) return null
  const hello = (await dock.ready) ?? (await dock.hello?.())
  const account = hello?.account
  if (!validAccount(account) || !hello?.carries?.includes('peer')) return null
  const { onError, onStatus, onInvite, onDecline } = callbacks
  let active = null,
    closed = false,
    queue = Promise.resolve()
  const seen = new Map()
  const remember = (id) => {
    for (const [key, until] of seen) if (until < Date.now()) seen.delete(key)
    if (seen.size >= 256 || seen.has(id)) return false
    seen.set(id, Date.now() + 2 * lifetime)
    return true
  }
  const here = async () => {
    const instance = await port.instance()
    check(
      !closed && validInstance(instance) && dock.account === account,
      'The signed-in Home session changed.',
    )
    return instance
  }
  const current = (slot) => {
    check(
      !closed && active === slot && slot.expires > Date.now() && dock.account === account,
      'This invitation is no longer active.',
    )
  }
  const unchanged = async (slot) => {
    check((await here()) === slot.local, 'The Home device connection changed. Send a new invitation.')
    current(slot)
  }
  function wipe(slot) {
    if (slot !== active) return
    active = null
    clearTimeout(slot.timer)
    clearInterval(slot.checking)
    slot.call?.close()
    slot.key = slot.confirm = slot.exchange = slot.parts = null
  }
  function finish(slot, why) {
    if (!slot || slot !== active) return
    wipe(slot)
    if (slot.table && !slot.table.ready) slot.table.close()
    if (why) onDecline?.(slot.remote, why)
  }
  function notifyCancel(slot, type) {
    return port.send(slot.remote, json(type, { id: slot.invite.id }), slot.target).catch(() => {})
  }
  function arm(slot, duration) {
    active = slot
    clearTimeout(slot.timer)
    slot.expires = Date.now() + duration
    slot.timer = setTimeout(() => {
      if (active !== slot) return
      if (slot.table?.ready) return wipe(slot)
      void notifyCancel(slot, 'cancel')
      finish(
        slot,
        slot.step === 'connecting'
          ? 'WebRTC could not connect. Check the network and try again.'
          : 'The invitation timed out. Send a new one.',
      )
    }, duration)
  }
  const fail = (slot, error) => {
    if (!slot || active !== slot) return
    void notifyCancel(slot, 'cancel')
    finish(slot)
    onError?.(error)
  }

  async function bind(slot) {
    const { table, invite, host, remote, target, local } = slot
    const accounts = host ? [account, remote] : [remote, account]
    const instances = host ? [local, target] : [target, local]
    slot.address = { accounts, instances, id: invite.id }
    ;[slot.key, slot.confirm] = await sessionKeys(slot)
    slot.exchange = null
    slot.numbers = ['1', '2']
    if (invite.cfg.funded || invite.cfg.earn) {
      const info = await wallet.info('')
      check(info.user === account, 'The wallet is signed in to another account.')
      const peer = await wallet.resolve(remote)
      check(
        peer.user === remote &&
          typeof peer.account === 'string' &&
          /^[1-9]\d{0,19}$/.test(peer.account) &&
          info.account !== peer.account,
        'Could not verify the invited wallet account.',
      )
      slot.numbers = host ? [info.account, peer.account] : [peer.account, info.account]
    }
    const ice = await port.iceServers?.()
    await unchanged(slot)
    table.iceServers = [
      ...(ice?.stun || []).map((urls) => ({ urls })),
      ...(ice?.turn || [])
        .filter((x) => x.expires > Date.now() / 1000)
        .map(({ urls, username, credential }) => ({ urls, username, credential })),
    ]
    table.introduction = structuredClone(slot.address)
  }

  function releaseConnected() {
    if (active?.step === 'connecting' && (active.table.ready || active.table.connectionLost))
      wipe(active)
  }
  async function send(to, table, stakeId) {
    releaseConnected()
    check(!active, 'Close the current invitation first.')
    check(validAccount(to) && account !== to, 'Choose a different Home account.')
    const cfg = cfgOf(table)
    check(validTerms(cfg), 'Invalid invitation terms.')
    const local = await here()
    const kp = await exchange()
    check(!active && !closed, 'Another invitation is active.')
    const invite = { id: random(), to, key: kp.pub, expires: Date.now() + lifetime, cfg, ...(stakeId ? {stakeId} : {}) }
    const slot = { host: true, local, remote: to, table, invite, exchange: kp, step: 'waiting' }
    arm(slot, lifetime)
    try {
      await unchanged(slot)
      await port.send(to, json('invite', invite))
      if (slot === active && slot.step === 'waiting') onStatus?.('Waiting for @' + to + ' to accept.')
    } catch (e) {
      finish(slot)
      throw e
    }
  }

  function pending(offer) {
    check(active?.offer === offer && active?.step === 'pending', 'This invitation has expired.')
    return active
  }
  async function decline(offer) {
    const slot = pending(offer)
    wipe(slot)
    await notifyCancel(slot, 'decline')
  }
  async function accept(offer, table) {
    const slot = pending(offer)
    check(
      table.funded === offer.funded && !!table.earn === !!offer.earn &&
      (table.power === false) === (offer.power === false),
      'Choose the same wallet mode as the host.',
    )
    slot.step = 'accepting'
    slot.table = table
    try {
      slot.local = await here()
      slot.exchange = await exchange()
      slot.guestKey = slot.exchange.pub
      await bind(slot)
      arm(slot, 30000)
      slot.step = 'confirm'
      await port.send(
        slot.remote,
        json('accept', { id: slot.invite.id, key: slot.guestKey }),
        slot.target,
      )
      if (active === slot) onStatus?.('Verifying @' + slot.remote + ' on Home.')
    } catch (e) {
      if (active === slot) void notifyCancel(slot, 'cancel')
      finish(slot)
      throw e
    }
  }

  // Home's call pairs only this account's selected instance and one reply.
  // Complete its challenge after consent, before generating any candidates.
  async function confirm(slot) {
    const id = BigInt('0x' + random().slice(0, 16))
    const body = await confirmation(slot, 'host', random())
    const pending = port.call(slot.remote, json('verify', body, id), {
      instance: slot.target,
      onReply() {
        slot.call?.close()
      },
    })
    slot.call = pending
    const replies = await pending.replies
    await unchanged(slot)
    const reply = replies.find((r) => r.from === slot.remote && r.instance === slot.target)
    check(reply, 'The guest did not confirm the invitation.')
    const proof = decodeEnvelope(reply.data)
    const message = JSON.parse(read.decode(proof.body))
    check(
      proof.type === 'verified' &&
        proof.id === id &&
        message?.challenge === body.challenge &&
        (await verified(slot, 'guest', message)),
      'The other device could not verify the invitation.',
    )
    slot.confirm = null
  }

  async function signal(slot, text) {
    const role = slot.host ? 0 : 1
    decodeCP(text, role, slot)
    const bytes = write.encode(text)
    const total = Math.ceil(bytes.length / fragment)
    for (let i = 0; i < total; i++) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const chunk = bytes.subarray(i * fragment, (i + 1) * fragment)
      const ciphertext = await crypto.subtle.encrypt(
        protection(slot, role, i, total, iv),
        slot.key,
        chunk,
      )
      const body = new Uint8Array(46 + ciphertext.byteLength)
      body.set(raw(slot.invite.id))
      body.set([i, total], 32)
      body.set(iv, 34)
      body.set(new Uint8Array(ciphertext), 46)
      await unchanged(slot)
      await port.send(slot.remote, encodeEnvelope('signal', body), slot.target)
    }
  }
  async function opened(slot, body) {
    const role = slot.host ? 1 : 0
    const index = body[32],
      total = body[33]
    if (
      body.length <= 62 ||
      body.length > fragment + 62 ||
      !total ||
      index >= total ||
      total > Math.ceil(64000 / fragment) ||
      (slot.parts && slot.parts.length !== total)
    )
      return
    const iv = body.subarray(34, 46)
    const plain = await crypto.subtle.decrypt(
      protection(slot, role, index, total, iv),
      slot.key,
      body.subarray(46),
    )
    await unchanged(slot)
    slot.parts ??= Array(total).fill(null)
    if (slot.parts[index] !== null) return
    slot.parts[index] = read.decode(plain)
    if (slot.parts.includes(null)) return
    const text = slot.parts.join('')
    decodeCP(text, role, slot)
    slot.step = 'connecting'
    onStatus?.('Checking the WebRTC channel with @' + slot.remote + '.')
    if (slot.host) await slot.table.connect(text)
    else {
      const answer = await slot.table.join(text)
      await unchanged(slot)
      await signal(slot, answer)
    }
    if (active !== slot) return
    // WebRTC can stall before the channel opens. Keep cancellation possible
    // until the signed connection check takes over, with a hard deadline.
    slot.key = slot.parts = null
    arm(slot, 25000)
    slot.checking = setInterval(releaseConnected, 250)
    releaseConnected()
  }

  // Public room codes are a way to request an invitation. Never use an
  // account from a message body and never put RTC descriptions in a URL.
  async function requestSeat(host, code) {
    check(!closed && dock.account===account && validAccount(host) && host!==account &&
      /^[a-f0-9]{12}$/.test(code),'Check the host and room code.')
    await port.send(host,json('invite',{id:random(),kind:'seat',code,expires:Date.now()+lifetime}))
  }
  // A moderation notice is a fixed counter on the authenticated Home
  // channel. No arbitrary reply text or transaction can be requested.
  const notices=new Map()
  async function warnChat(to,n) {
    check(!closed && dock.account===account && validAccount(to) && to!==account &&
      Number.isInteger(n) && n>=1 && n<=3,'Invalid chat warning')
    await port.send(to,json('invite',{id:random(),kind:'chat-warning',n,expires:Date.now()+lifetime}))
  }
  async function received({ from, instance, data }) {
    if (
      closed ||
      dock.account !== account ||
      !validAccount(from) ||
      from === account ||
      !validInstance(instance)
    )
      return
    let frame, msg, id
    try {
      frame = decodeEnvelope(data)
      if (frame.type === 'signal') id = hex(frame.body.subarray(0, 32))
      else {
        const text = read.decode(frame.body)
        msg = JSON.parse(text)
        if (canonical(msg) !== text) return
        id = msg.id
      }
    } catch {
      return
    }
    if (!hex32(id)) return
    const { type } = frame
    if(type==='invite' && msg.kind==='chat-warning'){
      const now=Date.now()
      if(!exact(msg,'id','kind','n','expires') || !Number.isInteger(msg.n) || msg.n<1 || msg.n>3 ||
         !Number.isSafeInteger(msg.expires) || msg.expires<=now || msg.expires>now+lifetime+5000)return
      for(const [name,last] of notices)if(last.until<=now)notices.delete(name)
      if(notices.size>=64 || (notices.get(from)?.n || 0)>=msg.n || !remember(id))return
      notices.set(from,{n:msg.n,until:now+lifetime})
      callbacks.onChatWarning?.(from,msg.n)
      return
    }
    if (type === 'invite' && msg.kind==='seat') {
      if (exact(msg,'id','kind','code','expires') && typeof msg.code==='string' &&
          /^[a-f0-9]{12}$/.test(msg.code) && Number.isSafeInteger(msg.expires) &&
          msg.expires>Date.now() && msg.expires<=Date.now()+lifetime+5000 && remember(id))
        callbacks.onSeat?.(from,msg.code,msg.expires)
      return
    }
    if (type === 'invite') {
      releaseConnected()
      if (
        active ||
        !exact(msg, 'id', 'to', 'key', 'expires', 'cfg', ...(msg.stakeId !== undefined ? ['stakeId'] : [])) ||
        (msg.stakeId !== undefined && (!hex32(msg.stakeId) || !msg.cfg?.funded)) ||
        msg.to !== account ||
        !Number.isSafeInteger(msg.expires) ||
        msg.expires <= Date.now() ||
        msg.expires > Date.now() + lifetime + 5000 ||
        !validKey(msg.key) ||
        !validTerms(msg.cfg) ||
        !remember(id)
      )
        return
      const offer = Object.freeze({ from, instance, expires: msg.expires, ...msg.cfg, ...(msg.stakeId ? {stakeId:msg.stakeId} : {}) })
      const slot = { offer, host: false, remote: from, target: instance, invite: msg, step: 'pending' }
      arm(slot, msg.expires - Date.now())
      if (!onInvite || onInvite(offer) === false) wipe(slot)
      return
    }
    const slot = active
    if (
      !slot ||
      id !== slot.invite.id ||
      from !== slot.remote ||
      (slot.target && instance !== slot.target)
    )
      return
    if (type === 'cancel' && exact(msg, 'id'))
      return finish(slot, '@' + from + ' cancelled the invitation.')
    if (type === 'decline' && exact(msg, 'id') && slot.host && slot.step === 'waiting')
      return finish(slot, '@' + from + ' declined the invitation.')
    try {
      if (
        type === 'accept' &&
        slot.host &&
        slot.step === 'waiting' &&
        exact(msg, 'id', 'key') &&
        validKey(msg.key)
      ) {
        slot.target = instance
        slot.guestKey = msg.key
        slot.step = 'confirm'
        arm(slot, 30000)
        await bind(slot)
        await confirm(slot)
        onStatus?.('@' + from + ' accepted. Connecting over WebRTC.')
        const text = await slot.table.invite()
        slot.step = 'signal'
        await signal(slot, text)
      } else if (
        type === 'verify' &&
        !slot.host &&
        slot.step === 'confirm' &&
        (await verified(slot, 'host', msg))
      ) {
        const reply = await confirmation(slot, 'guest', msg.challenge)
        await unchanged(slot)
        slot.confirm = null
        slot.step = 'signal'
        await port.send(from, json('verified', reply, frame.id), instance)
      } else if (type === 'signal' && slot.step === 'signal') await opened(slot, frame.body)
    } catch (e) {
      fail(slot, e)
    }
  }

  function cancel() {
    releaseConnected()
    const slot = active
    if (!slot) return
    void notifyCancel(slot, 'cancel')
    finish(slot)
  }
  const off = port.onMessage((message) => {
    queue = queue.then(() => received(message)).catch((error) => onError?.(error))
  })
  try {
    await port.present()
  } catch (e) {
    off()
    throw e
  }
  function close() {
    if (closed) return
    cancel()
    closed = true
    off()
    port.absent?.()
  }
  return { account, send, accept, decline, cancel, close, requestSeat, warnChat }
}
