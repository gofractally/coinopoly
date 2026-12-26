// Wire format shared with the PsiDE service. The browser verifies the full
// transcript. Only the final compact receipt has to go to the chain.
import { createGame, createIpoGame, applyAction, settlementBalances, tradedSeats, BOARD, LEGACY_BOARD, GROUPS } from './engine.js'
import { marketChance } from './events.js'
import { BOARD_VERSION } from './market.js'

const encoder = new TextEncoder()
const curve = { name: 'ECDSA', namedCurve: 'P-256' }
const signature = { name: 'ECDSA', hash: 'SHA-256' }
const order = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n
const U64 = 0xffffffffffffffffn
const links = 256
export const TRADE_INTERVAL=5000
export const LEGACY_BOARD_HASH = '824f1ad10c1e345cc767389ba5433087aeba1e8070e43befeb109152fb8223d1'
// Only a verified opening can opt its descendants into legacy logging.
// This marker is private and never arrives in a peer packet or save file.
const legacyRecords = new WeakSet()

export function check(value, message) {
  if (!value) throw new Error(message)
}
export const validPiece = value => Number.isInteger(value) && value>=0 && value<7
export const hex = arr => Array.from(new Uint8Array(arr), x => x.toString(16).padStart(2,'0')).join('')
export const hex32 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const unhex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair,16))
export const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
export const sha = async s => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)))
// Market credits use cents and the market index has nine decimal places.
// JSON number formatting is deterministic across the JS peers.
export function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  if (v !== null && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map(k => JSON.stringify(k)+':'+canonical(v[k])).join(',') + '}'
  }
  check(v === null || typeof v === 'string' || typeof v === 'boolean' || Number.isSafeInteger(v) ||
    (Number.isFinite(v) && Math.abs(v)<=Number.MAX_SAFE_INTEGER && v===Number(v.toFixed(9))), 'Invalid game data')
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
async function seatFrom({sign,raw,seed}) {
  const chain = [seed]
  for (let i=0; i<links; ++i) chain.push(await link(chain[i]))
  return {
    sign, raw, key: compress(raw), commitment: chain[links],
    reveal(index) {
      check(index>=0 && index<links, 'The seed chain is exhausted. Settle this game.')
      return chain[links-1-index]
    }
  }
}
export async function newSeat() {
  return seatFrom(await material())
}

// Only an opted-in local table keeps this record. Peer seats never expose
// the seed, and the key remains a nonextractable CryptoKey in IndexedDB.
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
  const market=Object.hasOwn(t,'marketMode')
  if (market) check(t.marketMode===true && t.network==='0'.repeat(64) && t.token>0 &&
    t.accounts.every((a,i)=>a===String(i+1)), 'Market tables use practice credits only')
  return sha([market?'cryptopoly/session/market/v1':'cryptopoly/session/v1',
    t.network,t.accounts.join(','),t.token,t.ante,t.keys.join(','),t.commitments.join(','),t.nonce].join('|'))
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

// The parent proof commits to the board and the active turn. The priority
// vector spells out the engine's clockwise tie-break. Intent, including a
// pass, remains private until every seat approves this exact list.
function batchContext(current) {
  const {hash:parent,session,sequence}=current.proof
  const {players,turn}=current.data.state
  return {session,parent,sequence:sequence+1,priority:players.map((_,i)=>(turn+i)%players.length)}
}
export function orderDigest(current,seat,{salt,order}) {
  check(hex32(salt),'Invalid market salt')
  return sha('cryptopoly/order/v1|'+canonical({...batchContext(current),seat,salt,order}))
}
export function orderList(current,commitments) {
  const context=batchContext(current)
  check(Array.isArray(commitments) && commitments.length===context.priority.length &&
    Array.from(commitments).every(hex32),'Missing order commitments')
  return sha('cryptopoly/order-list/v1|'+canonical({...context,commitments}))
}
const agreement=list=>encoder.encode('cryptopoly/order-agree/v1|'+list)
const opening=(list,i,digest)=>encoder.encode(['cryptopoly/order-open/v1',list,i,digest].join('|'))
export const signList=(key,list)=>signBytes(key,agreement(list))
export const checkList=(key,list,sig)=>checkBytes(key,agreement(list),sig)
export const signOpening=(key,list,i,digest)=>signBytes(key,opening(list,i,digest))
export const checkOpening=(key,list,i,digest,sig)=>checkBytes(key,opening(list,i,digest),sig)

async function verifyBatch(current,orders,batch) {
  const keys=current.marketKeys
  check(batch && Object.keys(batch).sort().join(',')==='commitments,openings,salts,signatures' &&
    [batch.salts,batch.signatures,batch.openings,orders].every(a=>Array.isArray(a) && a.length===keys.length),
    'Every seat must sign the list and open an order or pass')
  const list=await orderList(current,batch.commitments)
  await Promise.all(keys.map(async (key,i)=>{
    const digest=await orderDigest(current,i,{salt:batch.salts[i],order:orders[i]})
    check(digest===batch.commitments[i],'Altered market order')
    await checkList(key,list,batch.signatures[i])
    await checkOpening(key,list,i,digest,batch.openings[i])
  }))
}

// A signed inconsistent opening is attributable. A timeout cannot be
// proved this way and never produces an allegation in the signed ledger.
export async function verifyMarketFault(bundle,fault) {
  const head=await replay(bundle)
  const {seat:i,commitments,signatures,open}=fault
  check(head.data.marketMode && !head.proof.final && head.data.state.phase!=='over' &&
    Number.isInteger(i) && head.marketKeys[i] && Array.isArray(signatures) &&
    signatures.length===head.marketKeys.length,'Invalid market fault')
  const list=await orderList(head,commitments)
  await Promise.all(head.marketKeys.map((key,j)=>checkList(key,list,signatures[j])))
  const digest=await orderDigest(head,i,open)
  await checkOpening(head.marketKeys[i],list,i,digest,open.sig)
  check(digest!==commitments[i],'The opening matches its commitment')
  return i
}

// A normal exit signature can also mean an early cash-out. Only sign this
// additional message after the scheduled final turn and every roll proof.
// V2 signs one roll hash per turn and one proof per (roll, seat), in
// roster order. The required cost is fixed independently of the browser.
export const RANKED_BITS=13
function completedBytes(c, rounds, archived=false) {
  const count=c.balances.length*rounds
  const proofs=archived ? count : count*c.balances.length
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
    ['cryptopoly/completed/v2',c.session,rounds,RANKED_BITS]
  return encoder.encode([...header,c.hash,c.balances.join(','),
    c.rolls.join(','),c.windows.join(','),c.nonces.join(',')].join('|'))
}
export const signCompletion = async (key,c,rounds) => signBytes(key,completedBytes(c,rounds))
export const checkCompletion = async (key,c,rounds,sig) => checkBytes(key,completedBytes(c,rounds),sig)

// The previous dice digest links successive outcomes, including rolls made
// by other players. Every seat consumes exactly one link on every roll.
async function diceFor(session, data, reveals) {
  check(Array.isArray(reveals) && reveals.length===data.heads.length &&
    reveals.every(hex32), 'Missing dice contribution')
  await Promise.all(reveals.map(async (x,i) => check(await link(x) === data.heads[i], 'Invalid dice contribution')))
  const digest = await sha(['cryptopoly/dice/v1',session,data.diceHash,data.state.dice.join(','),data.rolls,...reveals].join('|'))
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
export async function checkReveal(head, value) {
  check(hex32(value) && await link(value) === head,'Invalid dice contribution')
}

// Movement, the size of the market move and the Chance card are separate
// samples. Eleven divides 253, so all eleven cards are equally reachable.
async function marketRoll(digest) {
  let marketDie
  for (let counter=0; ; ++counter) {
    const stream=await sha(['cryptopoly/market-roll/v1',digest,counter].join('|'))
    for (const b of unhex(stream)) {
      if (!marketDie) {
        if (b<252) marketDie=b%6+1
      } else if (b<253) return {marketDie,marketCard:b%11}
    }
  }
}

async function receipt(session, sequence, previous, data, action, final, batch, tradeWitness) {
  const hash = await sha('cryptopoly/state/v1|'+canonical({session,sequence,previous,action,data,
    ...(batch ? {batch} : {}),...(tradeWitness ? {tradeWitness} : {})}))
  const balances=data.marketMode ? settlementBalances(data.state) : data.state.players.map(p=>p.balance)
  return { session, sequence, hash, balances, final, signatures:[] }
}
export async function initial(meta) {
  const {terms,names,pieces,maxRounds,token,ante} = meta
  const session = await termsId(terms)
  const market=terms.marketMode===true
  if (Object.hasOwn(meta,'liveAuction')) check(meta.liveAuction===true,'Invalid auction rules')
  if (Object.hasOwn(meta,'marketVersion')) check(market && meta.marketVersion===2,'Invalid market version')
  check(Object.hasOwn(meta,'marketMode')===market && (!market ||
    (meta.marketMode===true && !Object.hasOwn(meta,'asset') && !Object.hasOwn(meta,'earn') && !meta.funded)),
    'Invalid market game terms')
  check(Array.isArray(names) && names.length===terms.accounts.length, 'Invalid seat names')
  check(Array.isArray(pieces) && pieces.length===names.length &&
    Array.from(pieces).every(validPiece) && new Set(pieces).size===pieces.length,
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
  // The signed genesis includes the exact board snapshot, prices and set boundaries.
  const boardHash = await sha('cryptopoly/board/v1|' + canonical({ version:BOARD_VERSION, board:BOARD, groups:GROUPS,
    ...(market ? {marketRules:'relay/v1',marketChance} : {}) }))
  const state = (preset ? createIpoGame : createGame)(names,maxRounds,market?{marketMode:true}:undefined)
  const data = { boardHash, pieces:[...pieces], state, heads:terms.commitments, rolls:0, diceHash:session, token, ante }
  if (market) data.marketMode=true
  if (meta.liveAuction===true) data.liveAuction=true
  if (meta.marketVersion===2) Object.assign(data,{marketVersion:2,tradeIntervalMs:TRADE_INTERVAL})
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
    // Old signed exports bind the original symbol. New invitations require OPLY.
    check(terms.token===0 && meta.earn===true && (token==='OPLY' || token==='CPL') && ante===100000 &&
      !!data.introduction && !data.asset && !preset, 'Rewards require a free named match')
    data.earn=true
  }
  if (Object.hasOwn(meta,'allSeatBits')) {
    check(data.earn && token==='OPLY' && meta.allSeatBits===RANKED_BITS,'Invalid ranked proof schedule')
    data.allSeatBits=RANKED_BITS
  }
  if (preset) Object.assign(data,{mode:meta.mode,preset:meta.preset})
  if (Object.hasOwn(meta,'soloDeals')) {
    check(meta.soloDeals===true && terms.network==='0'.repeat(64) && terms.token>0 &&
      terms.accounts.every((v,i)=>v===String(i+1)) && !data.introduction && !data.asset &&
      !data.earn && !meta.funded,'Agreements require local practice')
    data.soloDeals=true
  }
  const keys=market ? {marketKeys:await importKeys(meta.publicKeys,terms)} : {}
  return { data, action:null, reveals:[], proof:await receipt(session,0,null,data,null,false), ...keys }
}
export async function advance(current, input, reveals=[], batch) {
  const {proof:p, data} = current
  check(!p.final && p.sequence<0xffffffff,'Final state already reached')
  check(input && typeof input==='object' && !Array.isArray(input) && typeof input.type==='string', 'Invalid action')
  const action = structuredClone(input)
  if (action.type==='deal') {
    check(data.soloDeals===true,'Agreements require signed local practice rules')
    // Leave room for all remaining rolls, management, auction and market
    // actions plus a final exit, even at the maximum length of a game.
    const s=data.state
    const turns=(s.maxRounds-s.round+1)*s.players.length-s.turn
    const remaining=turns*(data.marketMode ? 100 : 68)
    check(p.sequence+remaining+3<=(data.marketMode ? 16000 : 10000),'Agreement history is full')
  }
  if (action.type==='award') check(data.liveAuction && current.auctionOpening,'No live auction is open')
  if (data.liveAuction) check(action.type!=='pass' && action.type!=='bid','Use the live auction controls')
  const final = action.type==='exit'
  let next = {...data}
  if (action.type==='roll') {
    const {dice,digest} = await diceFor(p.session,data,reveals)
    next.heads = reveals
    next.diceHash = digest
    next.rolls++
    if (Object.hasOwn(action,'dice')) check(canonical(action.dice)===canonical(dice), 'Incorrect dice')
    action.dice = dice
    if (data.marketMode) {
      for (const [key,value] of Object.entries(await marketRoll(digest))) {
        if (Object.hasOwn(action,key)) check(action[key]===value, 'Incorrect market roll')
        action[key]=value
      }
    }
  } else check(Array.isArray(reveals) && reveals.length===0,'Unexpected dice contribution')
  if (data.marketMode && action.type==='market') await verifyBatch(current,action.orders,batch)
  else check(batch===undefined,'Unexpected market batch')
  if (final) check(Object.keys(action).length===1, 'Invalid exit')
  else next.state = applyAction(data.state,action,legacyRecords.has(current) ? LEGACY_BOARD : BOARD)
  // Each signer measures the interval locally before countersigning. The
  // witness identifies exactly which prior fills that attestation covers.
  // Replay verifies these links and approvals, not elapsed wall time.
  const traded=final ? [] : tradedSeats(data.state,action,next.state)
  const lastTrades=current.lastTrades?.slice() ?? data.heads.map(()=>0)
  const previous=traded.filter(i=>lastTrades[i]>0).map(seat=>({seat,sequence:lastTrades[seat]}))
  for (const i of traded) lastTrades[i]=p.sequence+1
  const witness=data.marketVersion===2 && previous.length ? {minimumMs:TRADE_INTERVAL,previous} : null
  const result = {data:next, action, reveals, traded, lastTrades,
    proof:await receipt(p.session,p.sequence+1,p.hash,next,action,final,batch,witness)}
  if (witness) result.tradeWitness=witness
  if (batch) result.batch=batch
  if (data.marketMode) result.marketKeys=current.marketKeys
  // Auction messages refer to the signed opening, even when ordinary market
  // fills have subsequently advanced the state. Reconstruct it on replay.
  if (data.liveAuction && !final && next.state.auction)
    result.auctionOpening=current.auctionOpening ?? {hash:result.proof.hash,sequence:result.proof.sequence}
  if (legacyRecords.has(current)) legacyRecords.add(result)
  return result
}

export async function replay(bundle, expectedSession) {
  check(bundle?.format==='cryptopoly/v1' && Array.isArray(bundle.history) && bundle.history.length>0 &&
    bundle.history.length<=(bundle.meta?.marketMode===true ? 16000 : 10000), 'Invalid proof file')
  let current = await initial(bundle.meta)
  if (expectedSession!==undefined) check(current.proof.session===expectedSession, 'Evidence belongs to a different table')
  const keys = await importKeys(bundle.meta.publicKeys,bundle.meta.terms)
  const rolls=[]
  for (const [index,entry] of bundle.history.entries()) {
    if (index>0) current = await advance(current,entry.action,entry.reveals,entry.batch)
    else check(!Object.hasOwn(entry,'batch'),'Unexpected market batch')
    check(Object.hasOwn(entry,'tradeWitness')===!!current.tradeWitness &&
      (!current.tradeWitness || canonical(entry.tradeWitness)===canonical(current.tradeWitness)),
      'Missing or altered trading interval')
    check(canonical(current.action)===canonical(entry.action) && canonical(current.reveals)===canonical(entry.reveals),
      'The move does not match the transcript')
    const sigs = entry.signatures
    check(Array.isArray(sigs) && sigs.length===keys.length,'Missing state signatures')
    const verify=proof=>Promise.all(keys.map((key,i)=>checkSignature(key,proof,sigs[i])))
    try {
      await verify(current.proof)
    } catch (e) {
      // Only the opening has two possibilities. Rebuild the original board
      // locally and require unanimous signatures over that exact snapshot.
      if (index!==0 || current.data.marketMode) throw e
      const boardHash=await sha('cryptopoly/board/v1|' + canonical({
        version:'history-v1-2026-12-25',board:LEGACY_BOARD,groups:GROUPS
      }))
      if (boardHash!==LEGACY_BOARD_HASH) throw e
      const data={...current.data,boardHash}
      const proof=await receipt(current.proof.session,0,null,data,null,false)
      await verify(proof)
      current={...current,data,proof}
      legacyRecords.add(current)
    }
    current.proof.signatures=sigs
    if (entry.action?.type==='roll') rolls.push(current.proof.hash)
  }
  check(canonical(current.proof)===canonical(bundle.proof),'Altered settlement proof')
  if (Object.hasOwn(bundle,'completion')) {
    const c=bundle.completion, p=current.proof, rounds=bundle.meta.maxRounds
    check(current.data.earn && current.data.state.phase==='over' && p.final &&
      c?.session===p.session && c.hash===p.hash && canonical(c.balances)===canonical(p.balances) &&
      canonical(c.rolls)===canonical(rolls) && Array.isArray(c.signatures) && c.signatures.length===keys.length,
      'Completion does not match the signed game')
    // Replay checks transcript coverage and both attestations. The issuing
    // service separately verifies each work ticket against its ledger window.
    // V1 receipts can be replayed for history only. Neither live signing
    // nor server settlement accepts a one-miner-per-turn certificate.
    const archived=!current.data.allSeatBits
    const bytes=completedBytes(c,rounds,archived)
    await Promise.all(keys.map((key,i)=>checkBytes(key,bytes,c.signatures[i])))
  }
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
