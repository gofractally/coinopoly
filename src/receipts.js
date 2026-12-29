// Wire format shared with the PsiDE service. The browser verifies the full
// transcript. Only the final compact receipt has to go to the chain.
import { createGame, createIpoGame, applyAction, boardFor, setsFor, BOARD, HISTORICAL_BOARD, LEGACY_BOARD, GROUPS, PIECES, RETIRED_PIECE } from './engine.js'
import { BOARD_VERSION } from './market.js'
import { startBotHistory } from './bot-history.js'

const encoder = new TextEncoder()
const curve = { name: 'ECDSA', namedCurve: 'P-256' }
const signature = { name: 'ECDSA', hash: 'SHA-256' }
const order = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n
const U64 = 0xffffffffffffffffn
const links = 256
const originalVersion = 'history-v2-2026-12-25'
const boardDigest = (version,board,groups) =>
  sha('cryptopoly/board/v1|' + canonical({version,board,groups}))
export const LEGACY_BOARD_HASH = '824f1ad10c1e345cc767389ba5433087aeba1e8070e43befeb109152fb8223d1'
// Only a verified opening can opt its descendants into legacy logging.
// This marker is private and never arrives in a peer packet or save file.
const legacyRecords = new WeakSet()

export function check(value, message) {
  if (!value) throw new Error(message)
}
export const validPiece = value => Number.isInteger(value) && value>=0 && value<PIECES.length
export const hex = arr => Array.from(new Uint8Array(arr), x => x.toString(16).padStart(2,'0')).join('')
export const hex32 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const unhex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair,16))
export const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
export const sha = async s => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)))
// Game data is JSON only (integers, scalar strings, arrays and records).
export function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  if (v !== null && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map(k => JSON.stringify(k)+':'+canonical(v[k])).join(',') + '}'
  }
  check(v === null || typeof v === 'string' || typeof v === 'boolean' || Number.isSafeInteger(v), 'Invalid game data')
  return JSON.stringify(v)
}

function compress(raw) {
  check(typeof raw === 'string' && /^04[0-9a-f]{128}$/.test(raw), 'Malformed public key')
  return (parseInt(raw.slice(-2),16) & 1 ? '03' : '02') + raw.slice(2,66)
}

const link = s => sha('cryptopoly/link/v1|' + s)
async function material() {
  const pair = await crypto.subtle.generateKey(curve, false, ['sign','verify'])
  const raw = hex(await crypto.subtle.exportKey('raw',pair.publicKey))
  const seed = await sha(['cryptopoly/seed/v1',random(),random()].join('|'))
  return {sign:pair.privateKey,raw,seed}
}
// The signed penultimate roll commits a fresh chain for the next epoch.
// A saved solo seat also retains renewal seeds in the private IndexedDB slot.
async function seatFrom(secret) {
  const {sign,raw,seed}=secret
  const renewals=secret.renewals ?? []
  check(Array.isArray(renewals) && Array.from(renewals).every(hex32),'Invalid saved dice chain')
  const cache=new Map()
  function build(epoch) {
    if (!cache.has(epoch)) {
      const start=epoch ? renewals[epoch-1] : seed
      check(hex32(start),'Missing dice commitment')
      cache.set(epoch,(async()=>{
        const chain=[start]
        for (let i=0; i<links; ++i) chain.push(await link(chain[i]))
        return chain
      })())
    }
    return cache.get(epoch)
  }
  const initial=await build(0)
  function reveal(chain,epoch,offset) {
    const value=chain[links-1-offset]
    if (offset!==links-2) return value
    if (epoch===renewals.length) {
      renewals.push(random())
      secret.renewals=renewals
    }
    return build(epoch+1).then(next=>({value,next:next[links]}))
  }
  return {
    sign, raw, key: compress(raw), commitment: initial[links],
    reveal(index) {
      check(Number.isSafeInteger(index) && index>=0,'Invalid roll number')
      const epoch=Math.floor(index/links), offset=index%links
      if (epoch===0) return reveal(initial,epoch,offset)
      cache.delete(epoch-1)
      return build(epoch).then(chain=>reveal(chain,epoch,offset))
    }
  }
}
export async function newSeat() {
  return seatFrom(await material())
}

// Only opted-in local tables persist unpublished chain material.
// The key remains a nonextractable CryptoKey in IndexedDB.
export async function soloSeat(secret) {
  if (secret===undefined) secret=await material()
  const key=secret?.sign
  check(hex32(secret?.seed) && key?.type==='private' && key.extractable===false &&
    key.algorithm?.name==='ECDSA' && key.algorithm.namedCurve==='P-256' &&
    key.usages.includes('sign'),'Invalid saved practice key')
  return {secret,seat:await seatFrom(secret)}
}

export function termsId(t) {
  const n = t.accounts.length
  const amount = v => typeof v === 'string' && /^[1-9][0-9]{0,19}$/.test(v) && BigInt(v)<=U64
  // Zero is reserved for authenticated, no-deposit reward games.
  const free = t.token===0 && t.ante==='100000' && t.network!=='0'.repeat(64)
  check((free || (Number.isInteger(t.token) && t.token >= 1 && t.token <= 0xffffffff)) &&
    n >= 2 && n <= 4 && hex32(t.network) && hex32(t.nonce) &&
    amount(t.ante) && BigInt(t.ante) * BigInt(n) <= U64, 'Invalid table terms')
  check([t.keys,t.commitments,t.accounts].every(a => Array.isArray(a) && a.length === n && new Set(a).size===n) &&
    t.accounts.every(amount) && t.keys.every(k => typeof k === 'string' && /^0[23][a-f0-9]{64}$/.test(k)) &&
    t.commitments.every(hex32), 'Invalid roster')
  return sha(['cryptopoly/session/v1',t.network,t.accounts.join(','),t.token,t.ante,t.keys.join(','),t.commitments.join(','),t.nonce].join('|'))
}

export async function importKeys(raw,terms) {
  check(Array.isArray(raw) && raw.length===terms.accounts.length, 'Missing seat key')
  return Promise.all(raw.map((key,i) => {
    check(compress(key) === terms.keys[i], 'Different seat key')
    return crypto.subtle.importKey('raw',unhex(key),curve,false,['verify'])
  }))
}

function bytes(p) {
  return encoder.encode(['cryptopoly/v1',p.session,p.sequence,p.hash,p.balances.join(','),p.final ? 1 : 0].join('|'))
}
async function signBytes(key, payload) {
  const raw = hex(await crypto.subtle.sign(signature,key,payload))
  const s = BigInt('0x'+raw.slice(64))
  return raw.slice(0,64) + (s>order/2n ? order-s : s).toString(16).padStart(64,'0')
}
async function checkBytes(key, payload, sig) {
  check(typeof sig==='string' && /^[a-f0-9]{128}$/.test(sig) &&
    BigInt('0x'+sig.slice(64)) <= order/2n && await crypto.subtle.verify(signature,key,unhex(sig),payload),
    'Invalid state signature')
}
export const signProof = (key,p) => signBytes(key,bytes(p))
export const checkSignature = (key,p,sig) => checkBytes(key,bytes(p),sig)
const ping = (table,nonce) => encoder.encode(['cryptopoly/ping/v1',table,nonce].join('|'))
export const signPing = (key,table,nonce) => signBytes(key,ping(table,nonce))
export const checkPing = (key,table,nonce,sig) => checkBytes(key,ping(table,nonce),sig)

// A trader may authorize a quote while another seat is coordinating the
// next move. This consent is parent-bound and never a signature over a
// successor. Only the all-seat signatures on the committed move survive.
const marketIntent = (proof,action) => encoder.encode(
  ['coinopoly/market-intent/v1',proof.session,proof.sequence,proof.hash,canonical(action)].join('|'))
export const signMarket = (key,proof,action) => signBytes(key,marketIntent(proof,action))
export const checkMarket = (key,proof,action,sig) => checkBytes(key,marketIntent(proof,action),sig)

export const RANKED_BITS=13
export const MIN_REWARD_ROUNDS=10, REWARD_SECONDS=600
function completedBytes(c, rounds, bits=RANKED_BITS) {
  const archived=bits===null
  check(archived || bits===RANKED_BITS || bits===0,
    'Unknown game completion schedule')
  const count=c.balances.length*rounds
  const proofs=archived ? count : bits===0 ? 0 : count*c.balances.length
  check(Number.isInteger(rounds) && rounds>=1 && rounds<=32 && hex32(c.session) && hex32(c.hash) &&
    Array.isArray(c.balances) && c.balances.length>=2 && c.balances.length<=4 &&
    Array.from(c.balances).every(v=>Number.isSafeInteger(v) && v>=0) &&
    Array.isArray(c.rolls) && c.rolls.length===count &&
    [c.windows,c.nonces].every(a=>Array.isArray(a) && a.length===proofs) &&
    Array.from(c.rolls).every(hex32) && new Set(c.rolls).size===count &&
    Array.from(c.windows).every(n=>Number.isInteger(n) && n>=0 && n<=0xffffffff) &&
    Array.from(c.nonces).every(n=>typeof n==='string' && /^(0|[1-9][0-9]{0,19})$/.test(n) && BigInt(n)<=U64),
    'Invalid game completion certificate')
  const header=archived ? ['cryptopoly/completed/v1',c.session,rounds] :
    ['cryptopoly/completed/v2',c.session,rounds,bits]
  return encoder.encode([...header,c.hash,c.balances.join(','),
    c.rolls.join(','),c.windows.join(','),c.nonces.join(',')].join('|'))
}
export const signCompletion = async (key,c,rounds,bits) => signBytes(key,completedBytes(c,rounds,bits))
export const checkCompletion = async (key,c,rounds,sig,bits) => checkBytes(key,completedBytes(c,rounds,bits),sig)

// The previous dice digest links successive outcomes, including rolls made
// by other players. Every seat consumes exactly one link on every roll.
async function diceFor(session, data, reveals) {
  check(Array.isArray(reveals) && reveals.length===data.heads.length &&
    Array.from(reveals).every(Boolean), 'Missing dice contribution')
  await Promise.all(reveals.map((x,i) => checkReveal(data.heads[i],x,data.rolls)))
  const values = reveals.map(x => x.value ?? x)
  const digest = await sha(['cryptopoly/dice/v1',session,data.diceHash,data.state.dice.join(','),data.rolls,...values].join('|'))
  // Six divides 252. Skip the highest four byte values to avoid modulo bias.
  const dice = []
  let stream = digest
  for (let j=0; ; ++j) {
    for (const b of unhex(stream)) if (b<252) {
      dice.push((b%6)+1)
      if (dice.length===2) return {dice,digest}
    }
    stream = await sha(['cryptopoly/more/v1',digest,j].join('|'))
  }
}
export async function checkReveal(head, value, rolls = 0) {
  if (rolls % links === links-2) {
    check(value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === 2 && Object.hasOwn(value,'value') && Object.hasOwn(value,'next') &&
      hex32(value.next), 'Missing next dice commitment')
    value = value.value
  }
  check(hex32(value) && await link(value) === head,'Invalid dice contribution')
}

async function receipt(session, sequence, previous, data, action, final) {
  const hash = await sha('cryptopoly/state/v1|'+canonical({session,sequence,previous,action,data}))
  return { session, sequence, hash, balances:data.state.players.map(p=>p.balance), final, signatures:[] }
}
export async function initial(meta) {
  const {terms,names,pieces,maxRounds,token,ante} = meta
  const session = await termsId(terms)
  check(Array.isArray(names) && names.length===terms.accounts.length, 'Invalid seat names')
  check(Array.isArray(pieces) && pieces.length===names.length &&
    Array.from(pieces).every(id=>validPiece(id) || id===RETIRED_PIECE) && new Set(pieces).size===pieces.length,
    'Each seat must have a distinct game piece')
  check(typeof token === 'string' && /^[a-zA-Z0-9.-]{1,16}$/.test(token) && Number.isSafeInteger(ante) && ante>0 && Number.isSafeInteger(ante*names.length), 'Invalid ante')
  // Presets are deterministic solo tutorials. Never accept a supplied board
  // state, a wallet account, or a peer-selected alternative starting balance.
  const preset=Object.hasOwn(meta,'preset')
  if (preset) {
    check(meta.preset==='ipo' && meta.mode==='practice' && terms.network==='0'.repeat(64) &&
      terms.accounts.every((account,index)=>account===String(index+1)),
      'The IPO preset requires local practice')
  } else check(!Object.hasOwn(meta,'mode'),'Unexpected practice mode')
  // The digest identifies the assets. New opening-roll games also sign their
  // circuit in state, keeping the permanent tile IDs independent of position.
  check(meta.openingRoll===undefined || typeof meta.openingRoll==='boolean','Invalid opening rules')
  const ranked=Object.hasOwn(meta,'allSeatBits')
  if (Object.hasOwn(meta,'power')) check(ranked && meta.power===false,
    'Invalid sponsored match')
  if(ranked) check(meta.allSeatBits===(meta.power===false ? 0 : RANKED_BITS) && meta.earn===true && token==='OPLY',
    'Invalid ranked proof schedule')
  const liveMarket=Object.hasOwn(meta,'liveMarket')
  if (liveMarket) check(meta.liveMarket===true && (meta.openingRoll===true || ranked),'Invalid live market rules')
  const state = (preset ? createIpoGame : createGame)(names,maxRounds,{history:false,openingRoll:meta.openingRoll===true,ranked,liveMarket})
  const boardHash = meta.openingRoll || ranked
    ? await boardDigest(BOARD_VERSION,boardFor(state),setsFor(state))
    : await boardDigest(originalVersion,HISTORICAL_BOARD,GROUPS)
  const data = { boardHash, pieces:[...pieces], state, heads:terms.commitments, rolls:0, diceHash:session, token, ante }
  if (liveMarket) data.liveMarket=true
  if (meta.openingRoll!==undefined) data.openingRoll=meta.openingRoll
  if (meta.idleSeconds!==undefined || maxRounds===0) {
    const idle=meta.idleSeconds===undefined ? 120 : meta.idleSeconds
    check(idle===0 || (Number.isInteger(idle) && idle>=75 && idle<=3600),'Invalid idle timeout')
    data.idleSeconds=idle
  }
  if(Object.hasOwn(meta,'asset')){
    const a=meta.asset
    check(a && a.id===terms.token && token===String(a.id) && terms.ante===String(ante) &&
      Number.isInteger(a.precision) && a.precision>=0 && a.precision<=18 &&
      typeof a.symbol==='string' && a.symbol.length<=32 && typeof a.issuer==='string' && a.issuer.length<=64 &&
      terms.network!=='0'.repeat(64),'Invalid settlement asset')
    data.asset=a
  }
  if(Object.hasOwn(meta,'introduction')){
    const intro=meta.introduction
    check(!preset && hex32(intro?.id) &&
      Array.isArray(intro.accounts) && intro.accounts.length===names.length && new Set(intro.accounts).size===names.length &&
      intro.accounts.every((a,i)=>typeof a==='string' && /^[a-zA-Z0-9.-]{1,30}$/.test(a) && names[i]==='@'+a) &&
      Array.isArray(intro.instances) && intro.instances.length===names.length &&
      intro.instances.every(n=>typeof n==='string' && /^[0-9a-f]{16}$/.test(n)),
      'Invalid account introduction')
    data.introduction=intro
  }
  if(terms.token===0 || Object.hasOwn(meta,'earn')){
    check(maxRounds>0 && !meta.openingRoll && terms.token===0 && meta.earn===true && (ranked || token==='CPL') && ante===100000 &&
      !!data.introduction && !data.asset && !preset, 'Rewards require a free named match')
    data.earn=true
    if (ranked) data.allSeatBits=meta.allSeatBits
    if (meta.power===false) data.power=false
  }
  if (preset) Object.assign(data,{mode:meta.mode,preset:meta.preset})
  return { data, action:null, reveals:[], proof:await receipt(session,0,null,data,null,false) }
}
export async function advance(current, input, reveals=[]) {
  const {proof:p, data} = current
  check(!p.final && p.sequence<0xffffffff,'Final state already reached')
  check(input && typeof input==='object' && !Array.isArray(input) && typeof input.type==='string', 'Invalid action')
  const action = structuredClone(input)
  if (action.type==='settleTrade') check(action.parent===p.hash,'Stale trade approval')
  const final = action.type==='exit'
  let next = {...data}
  if (action.type==='roll') {
    const {dice,digest} = await diceFor(p.session,data,reveals)
    if (data.rolls % links === links-2) {
      next.nextHeads = reveals.map(r => r.next)
      check(new Set(next.nextHeads).size === reveals.length,'Duplicate dice commitment')
      next.heads = reveals.map(r => r.value)
    } else if (data.rolls % links === links-1) {
      check(Array.isArray(data.nextHeads), 'Missing dice commitments')
      next.heads = data.nextHeads
      delete next.nextHeads
    } else next.heads = [...reveals]
    next.diceHash = digest
    next.rolls++
    if (Object.hasOwn(action,'dice')) check(canonical(action.dice)===canonical(dice), 'Incorrect dice')
    action.dice = dice
  } else check(Array.isArray(reveals) && reveals.length===0,'Unexpected dice contribution')
  if (final) check(Object.keys(action).length===1, 'Invalid exit')
  else next.state = applyAction(data.state,action,legacyRecords.has(current) ? LEGACY_BOARD : boardFor(data.state))
  const result = {data:next, action, reveals, proof:await receipt(p.session,p.sequence+1,p.hash,next,action,final)}
  if (legacyRecords.has(current)) legacyRecords.add(result)
  return result
}

// Reconstruct only released openings. No order, prices or rule switches
// proposed by a peer or stored in unsigned metadata are used here.
async function priorOpenings(data) {
  if (Object.hasOwn(data,'allSeatBits') || data.liveMarket) return []
  if (data.openingRoll) {
    const boardHash=await boardDigest(originalVersion,BOARD,GROUPS)
    // Rebuild the old game, including the IPO preset's original prices,
    // stakes and log. Removing just the route would leave new balances.
    const create=data.preset==='ipo' ? createIpoGame : createGame
    const previous=create(data.state.players.map(p=>p.name),data.state.maxRounds,
      {history:false,openingRoll:true,historical:true})
    const original={...previous}
    delete original.fallingAsk
    return [{...data,boardHash,state:previous},{...data,boardHash,state:original}]
  }
  const boardHash=await boardDigest('history-v1-2026-12-25',LEGACY_BOARD,GROUPS)
  return boardHash===LEGACY_BOARD_HASH ? [{...data,boardHash}] : []
}

async function verifyOpening(current, verify) {
  try {
    await verify(current.proof)
    return current
  } catch (error) {
    // All seats must have signed the same candidate. Once selected, every
    // subsequent receipt must descend from that exact signed state.
    for (const data of await priorOpenings(current.data)) {
      const proof=await receipt(current.proof.session,0,null,data,null,false)
      try { await verify(proof) } catch { continue }
      const accepted={...current,data,proof}
      if (!data.openingRoll) legacyRecords.add(accepted)
      return accepted
    }
    throw error
  }
}

export async function replay(bundle, expectedSession, {history=false}={}) {
  check(bundle?.format==='cryptopoly/v1' && Array.isArray(bundle.history) && bundle.history.length>0 &&
    (bundle.meta?.maxRounds===0 || bundle.meta?.openingRoll===true || bundle.history.length<=10000), 'Invalid proof file')
  let current = await initial(bundle.meta)
  if (expectedSession!==undefined) check(current.proof.session===expectedSession, 'Evidence belongs to a different table')
  const keys = await importKeys(bundle.meta.publicKeys,bundle.meta.terms)
  const rolls=[]
  for (const [index,entry] of bundle.history.entries()) {
    if (index>0) current = await advance(current,entry.action,entry.reveals)
    check(canonical(current.action)===canonical(entry.action) && canonical(current.reveals)===canonical(entry.reveals),
      'The move does not match the transcript')
    const sigs = entry.signatures
    check(Array.isArray(sigs) && sigs.length===keys.length,'Missing state signatures')
    const verify=proof=>Promise.all(keys.map((key,i)=>checkSignature(key,proof,sigs[i])))
    if (index===0) {
      current=await verifyOpening(current,verify)
      if (history) startBotHistory(current.data.state)
    } else await verify(current.proof)
    current.proof.signatures=sigs
    if (entry.action?.type==='roll') rolls.push(current.proof.hash)
  }
  check(canonical(current.proof)===canonical(bundle.proof),'Altered settlement proof')
  if (Object.hasOwn(bundle,'completion')) {
    const c=bundle.completion, p=current.proof, rounds=bundle.meta.maxRounds
    // The board always keeps the real outcome. For a short game the
    // separately signed certificate waives all credits, even if filed later.
    const waiver=Object.hasOwn(current.data,'allSeatBits') &&
      Array.isArray(c?.balances) && c.balances.length===p.balances.length && c.balances.every(v=>v===0)
    check(current.data.earn && current.data.state.phase==='over' && p.final &&
      c?.session===p.session && c.hash===p.hash && (waiver || canonical(c.balances)===canonical(p.balances)) &&
      canonical(c.rolls)===canonical(rolls) && Array.isArray(c.signatures) && c.signatures.length===keys.length,
      'Completion does not match the signed game')
    // Replay checks transcript coverage and both attestations. The issuing
    // service separately verifies each work ticket against its ledger window.
    const bytes=completedBytes(c,rounds,current.data.allSeatBits??null)
    await Promise.all(keys.map((key,i)=>checkBytes(key,bytes,c.signatures[i])))
  }
  return current
}
export async function verifyProof(bundle,expectedSession) {
  return (await replay(bundle,expectedSession)).proof
}

// Free OPLY uses all positive ending balances after automatic liquidation.
// A zero certificate means no payment. A receipt alone never proves delivery.
export function rankedPayouts(balances) {
  check(Array.isArray(balances) && balances.length>=2 && balances.length<=4 &&
    Array.from(balances).every(n=>Number.isSafeInteger(n) && n>=0),'Invalid OPLY balances')
  return balances.some(Boolean) ? calculatePayouts('100000',balances) : balances.map(()=>'0')
}

// Only the enrolled ledger can confirm delivery. A signed final state by
// itself (including an early agreed exit) cannot establish inbox credits.
export function checkRankedDelivery(current,room,short=false) {
  const p=current?.proof, data=current?.data
  check(room?.status==='settled' && p?.final && data?.earn && room.power===(data.power!==false) &&
    data.allSeatBits===(room.power ? RANKED_BITS : 0) && (short || room.rounds>=MIN_REWARD_ROUNDS) &&
    data.state.phase==='over' && data.rolls===room.rounds*p.balances.length &&
    room.session===p.session && room.hash===p.hash && room.token===0 && room.ante==='100000' &&
    room.eligible===!short && canonical(room.balances)===canonical(short?p.balances.map(()=>0):p.balances),
    'The ledger result differs from this game')
  const units=rankedPayouts(room.balances)
  const delivered=units.reduce((mask,v,i)=>v==='0'?mask:mask|(1<<i),0)
  check(Array.isArray(room.payouts) && canonical(room.payouts)===canonical(units) &&
    room.claimed===delivered,'The ledger did not confirm the expected OPLY inbox credits')
}

// Use integer token units throughout. The full pot, including bank funds,
// goes to responding seats in proportion to their last signed cash balances.
export function calculatePayouts(ante, balances, eligible=balances.map(()=>true)) {
  check(eligible.length===balances.length && eligible.some(Boolean) && balances.every(n=>Number.isSafeInteger(n) && n>=0),
    'No eligible player or invalid balances')
  const pot = BigInt(ante)*BigInt(balances.length)
  let weights = balances.map((b,i)=>eligible[i]?BigInt(b):0n)
  if (weights.every(w=>!w)) weights = eligible.map(b=>b?1n:0n)
  const sum = weights.reduce((a,b)=>a+b)
  const amounts = weights.map(w=>pot*w/sum)
  const order = weights.map((w,i)=>({i,r:pot*w%sum})).sort((a,b)=>a.r===b.r?a.i-b.i:(a.r>b.r?-1:1))
  const rest = Number(pot-amounts.reduce((a,b)=>a+b))
  for (let i=0;i<rest;++i) amounts[order[i].i]++
  return amounts.map(x=>typeof ante==='string'?String(x):Number(x))
}

// The WebRTC channel authenticates the seat. Vault authenticates each
// line independently, including at practice tables without a ledger row.
// A screen name or an anonymous seat key never establishes an account.
const chats = new WeakMap()
export function bindTableChat(s, terms, session, seat) {
  const accounts = s.introduction?.accounts
  if (s.lan || !Array.isArray(accounts) || accounts.length !== terms.accounts.length ||
      !accounts[seat] || !hex32(session) || new Set(accounts).size !== accounts.length) {
    chats.delete(s)
    return
  }
  chats.set(s, {accounts:[...accounts], session, seat, recent:new Set()})
}
export function tableChatStatus(s) {
  const b = chats.get(s)
  if (!b) return 'Text chat requires a Home account invitation. Game commands still work.'
  if (s.me !== b.seat || globalThis.cryptopolyDock?.account !== b.accounts[b.seat] ||
      b.accounts.some((name,i)=>name !== s.introduction?.accounts?.[i]))
    return 'Sign in with your invited account to use text chat.'
  const wallet = globalThis.cryptopolyEscrow
  if (!wallet?.signTableChat || !wallet.verifyTableChat)
    return 'Connect to Home and Vault to use text chat.'
  return ''
}
function activeChat(s, b) {
  const reason = tableChatStatus(s)
  check(!reason && b && b === chats.get(s), reason || 'Table changed')
}
function tableLine(b, seat, nonce, text) {
  check(Number.isInteger(seat) && seat >= 0 && seat < b.accounts.length &&
    typeof text === 'string' && !!text && text.length <= 360 && text.trim() === text &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(text),
    'Invalid table message')
  return {session:unhex(b.session), seat, nonce, text}
}
export async function signTableChat(s, text) {
  const b = chats.get(s)
  activeChat(s, b)
  const nonce = crypto.getRandomValues(new Uint8Array(16))
  const line = tableLine(b, b.seat, nonce, text)
  const signature = await globalThis.cryptopolyEscrow.signTableChat(line, b.accounts[b.seat])
  activeChat(s, b)
  check(signature instanceof Uint8Array && signature.length === 68, 'Vault could not sign this message.')
  // Only the nonce and versioned signature travel beside the original
  // text in the existing RTC game frame. Rebuild all other fields locally.
  return [...nonce, ...signature]
}
export async function receiveTableChat(s, from, text, seal) {
  const b = chats.get(s)
  activeChat(s, b)
  check(from !== b.seat && Array.isArray(seal) && seal.length === 84 &&
    seal.every(x=>Number.isInteger(x) && x>=0 && x<256), 'Invalid table receipt')
  const nonce = Uint8Array.from(seal.slice(0,16))
  const line = tableLine(b, from, nonce, text)
  const id = from + ':' + hex(nonce)
  check(!b.recent.has(id), 'Repeated table message')
  const proof = await globalThis.cryptopolyEscrow.verifyTableChat({
    ...line, author:b.accounts[from], signature:Uint8Array.from(seal.slice(16))
  }, b.accounts[b.seat])
  activeChat(s, b)
  check(proof instanceof Uint8Array && proof.length > 68 && proof.length <= 2048, 'Invalid table receipt')
  // Verification is asynchronous. A concurrent duplicate can finish first.
  check(!b.recent.has(id), 'Repeated table message')
  b.recent.add(id)
  return proof
}
