// Wire format shared with the PsiDE service. The browser verifies the full
// transcript. Only the final compact receipt has to go to the chain.
import { createGame, applyAction, BOARD, GROUPS } from './engine.js'
import { BOARD_VERSION } from './market.js'

const encoder = new TextEncoder()
const curve = { name: 'ECDSA', namedCurve: 'P-256' }
const signature = { name: 'ECDSA', hash: 'SHA-256' }
const order = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n
const U64 = 0xffffffffffffffffn
const links = 256

export function check(value, message) {
  if (!value) throw new Error(message)
}
export const validPiece = value => Number.isInteger(value) && value>=0 && value<4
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
async function freshChain() {
  const chain = [await sha(['cryptopoly/seed/v1',random(),random()].join('|'))]
  for (let i=0; i<links; ++i) chain.push(await link(chain[i]))
  return chain
}
export async function newSeat(maxRounds = 0) {
  const pair = await crypto.subtle.generateKey(curve, false, ['sign','verify'])
  const raw = hex(await crypto.subtle.exportKey('raw',pair.publicKey))
  let chain = await freshChain()
  let epoch = 0, renewal
  return {
    sign: pair.privateKey, raw, key: compress(raw), commitment: chain[links],
    reveal(index) {
      check(Number.isSafeInteger(index) && index>=0, 'Invalid roll number')
      const requested = Math.floor(index / links)
      if (requested === epoch + 1 && renewal?.chain) {
        chain = renewal.chain
        renewal = undefined
        epoch++
      }
      check(requested === epoch && chain, 'Missing seed chain for this roll.')
      const offset = index % links, value = chain[links-1-offset]
      // Commit independent fresh chains in the signed penultimate roll.
      // A retry of that roll must always propose the same commitment.
      if (maxRounds === 0 && offset === links-2) {
        if (!renewal) {
          const pending = renewal = {}
          pending.ready = freshChain().then(next => { pending.chain = next; return next[links] })
        }
        return renewal.ready.then(next => ({value, next}))
      }
      return value
    }
  }
}

export function termsId(t) {
  const n = t.accounts.length
  const amount = v => typeof v === 'string' && /^[1-9][0-9]{0,19}$/.test(v) && BigInt(v)<=U64
  check(Number.isInteger(t.token) && t.token >= 1 && t.token <= 0xffffffff &&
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
    Array.from(pieces).every(validPiece) && new Set(pieces).size===pieces.length,
    'Each seat must have a distinct game piece')
  check(typeof token === 'string' && /^[a-zA-Z0-9.-]{1,16}$/.test(token) && Number.isSafeInteger(ante) && ante>0 && Number.isSafeInteger(ante*names.length), 'Invalid ante')
  // The signed genesis includes the exact board snapshot, prices and set boundaries.
  const boardHash = await sha('cryptopoly/board/v1|' + canonical({ version:BOARD_VERSION, board:BOARD, groups:GROUPS }))
  check(meta.openingRoll===undefined || typeof meta.openingRoll==='boolean' && (!meta.openingRoll || maxRounds===0), 'Invalid opening rules')
  const data = { boardHash, pieces:[...pieces], state:createGame(names,maxRounds,{history:false,openingRoll:meta.openingRoll===true}), heads:terms.commitments, rolls:0, diceHash:session, token, ante }
  if (maxRounds === 0 || meta.idleSeconds !== undefined) {
    const idle = meta.idleSeconds === undefined ? 120 : meta.idleSeconds
    check(idle === 0 || (Number.isInteger(idle) && idle >= 75 && idle <= 3600), 'Invalid idle timeout')
    data.idleSeconds = idle
  }
  return { data, action:null, reveals:[], proof:await receipt(session,0,null,data,null,false) }
}
export async function advance(current, input, reveals=[]) {
  const {proof:p, data} = current
  check(!p.final && p.sequence<0xffffffff,'Final state already reached')
  check(input && typeof input==='object' && !Array.isArray(input) && typeof input.type==='string', 'Invalid action')
  const action = structuredClone(input)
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
  else next.state = applyAction(data.state,action)
  return {data:next, action, reveals, proof:await receipt(p.session,p.sequence+1,p.hash,next,action,final)}
}

export async function replay(bundle, expectedSession) {
  check(bundle?.format==='cryptopoly/v1' && Array.isArray(bundle.history) && bundle.history.length>0 &&
    (bundle.meta?.maxRounds===0 || bundle.history.length<=10000), 'Invalid proof file')
  let current = await initial(bundle.meta)
  if (expectedSession!==undefined) check(current.proof.session===expectedSession, 'Evidence belongs to a different table')
  const keys = await importKeys(bundle.meta.publicKeys,bundle.meta.terms)
  for (const [index,entry] of bundle.history.entries()) {
    if (index>0) current = await advance(current,entry.action,entry.reveals)
    check(canonical(current.action)===canonical(entry.action) && canonical(current.reveals)===canonical(entry.reveals),
      'The move does not match the transcript')
    const sigs = entry.signatures
    check(Array.isArray(sigs) && sigs.length===keys.length,'Missing state signatures')
    await Promise.all(keys.map((key,i)=>checkSignature(key,current.proof,sigs[i])))
    current.proof.signatures=sigs
  }
  check(canonical(current.proof)===canonical(bundle.proof),'Altered settlement proof')
  return current
}
export async function verifyProof(bundle,expectedSession) {
  return (await replay(bundle,expectedSession)).proof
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
