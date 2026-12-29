import { chatBlocks } from './chat-blocks.js'
import { peerKey, moderatedIncoming, warningText } from './chat-moderation.js'
import { chatGuard, orderedDelivery } from './chat-guard.js'
import { copyPrices } from './share-prices.js'
import { marketQuote, marketSeats, MARKET_INTERVAL, legalActions, auctionCanBid, auctionAsk, validateDeal, PIECES, RETIRED_PIECE } from './engine.js'
import { startBotHistory, copyBotHistory } from './bot-history.js'
import { CHAIN_ID, TEST_NETWORK, NATIVE_POWER } from './network.js'
// One authoritative rules engine, whether all seats are local or held by
// independent WebRTC peers. The UI only sees states signed by every seat.
import {
  check, bindTableChat, signTableChat, receiveTableChat, tableChatStatus, random, newSeat, soloSeat, termsId, importKeys, canonical, sha, hex, hex32, checkReveal, validPiece,
  initial, advance, signProof, checkSignature, signMarket, checkMarket, signPing, checkPing, replay, calculatePayouts, rankedPayouts, checkRankedDelivery,
  MIN_REWARD_ROUNDS, REWARD_SECONDS, RANKED_BITS, signCompletion, checkCompletion, LEGACY_BOARD_HASH
} from './receipts.js'
export { verifyProof, calculatePayouts, rankedPayouts, termsId } from './receipts.js'

const ZERO = '0'.repeat(64)
const TIMEOUT = 300000
const PREFIX='cryptopoly/v1/'
const DEFAULT_IDLE_SECONDS=120
const OFFER_SECONDS=30
const AUCTION_SECONDS=7
const CHAT_LIMIT=100
const CHAT_LENGTH=240
const idleAction=Object.freeze({order:'roll',roll:'roll',buy:'auction',auction:'pass',offer:'decline',end:'end'})
const pauseIntents=new Set(['request','decline','resume'])
const copy = x => structuredClone(x)
const nativePower=!TEST_NETWORK && NATIVE_POWER===true
const participant = (person, account, name, piece) => ({
  account, name, piece, raw:person.raw, key:person.key, commitment:person.commitment
})
const mask = (bits, i) => !!(bits & (1<<i))

// Seat order decides conflicts. The host picks first, then every duplicate
// takes the lowest remaining ID. A bot always requests the lowest ID.
export function assignPieces(roster) {
  const available=Array.from(PIECES.keys())
  return roster.map(({piece})=>{
    check(validPiece(piece),'Invalid game piece in invitation')
    const index=available.indexOf(piece)
    return available.splice(index<0 ? 0 : index,1)[0]
  })
}

// Signed records retain their original IDs. Only the UI substitutes a retired
// model, using the first free piece so every seat still looks distinct.
function visiblePieces(ids) {
  const pieces=[...ids]
  const seat=pieces.indexOf(RETIRED_PIECE)
  if (seat!==-1) pieces[seat]=PIECES.findIndex((_,id)=>!pieces.includes(id))
  return Object.freeze(pieces)
}

// Omitted fields stay absent in historical fixed-round invitations and saves.
export function tableRules(options) {
  const rules={}
  if (options.openingRoll!==undefined) {
    check(typeof options.openingRoll==='boolean','Invalid opening rules')
    rules.openingRoll=options.openingRoll
  }
  const idle=options.idleSeconds
  if (idle!==undefined) {
    check(idle===0 || (Number.isInteger(idle) && idle>=75 && idle<=3600),
      'Turn timer must be off or between 75 and 3600 seconds')
    rules.idleSeconds=idle
  }
  return rules
}

export function tableOptions(options) {
  const maxRounds = options.maxRounds ?? 12
  check(Number.isInteger(maxRounds) && maxRounds>=0 && maxRounds<=32,'Use elimination or 1 to 32 rounds')
  const rules=tableRules({...options,maxRounds})
  if(maxRounds===0) {
    rules.openingRoll??=true
    rules.idleSeconds??=DEFAULT_IDLE_SECONDS
  }
  if (options.earn===true) {
    check(maxRounds>0 && !rules.openingRoll,'Rewards require fixed rounds without opening rolls')
    check(!options.escrow && (options.token??'OPLY')==='OPLY' && (options.tokenId??0)===0 &&
      Number(options.ante??100000)===100000,'Rewards require a free OPLY table')
    check(options.power===undefined || typeof options.power==='boolean','Invalid proof setting')
    const allSeatBits=options.power===false ? 0 : RANKED_BITS
    check(options.allSeatBits===undefined || options.allSeatBits===allSeatBits,'Incompatible OPLY proof schedule')
    return {token:'OPLY',tokenId:0,ante:100000,anteUnits:'100000',maxRounds,funded:false,earn:true,allSeatBits,...(options.power===false?{power:false}:{}),...rules}
  }
  const token = String(options.token ?? (options.tokenId!==undefined ? String(options.tokenId) : options.escrow?'PSI':'CREDITS')).trim().toUpperCase()
  const tokenId = Number(options.tokenId ?? (/^[1-9][0-9]*$/.test(token) ? token : 1))
  const ante = Number(options.ante ?? 1000)
  const funded = !!options.escrow
  check(/^[A-Z0-9.-]{1,16}$/.test(token) && Number.isSafeInteger(ante) && ante>0 &&
    Number.isSafeInteger(ante*4) && Number.isInteger(tokenId) && tokenId>0 && tokenId<=0xffffffff, 'Check the ante and token')
  // New tables use the selected asset ID and indivisible units, regardless of
  // symbol. Retain whole-PSI input for old clients and signed backups only.
  const legacyPSI = funded && tokenId===1 && token==='PSI'
  if (funded) check(legacyPSI || token===String(tokenId), 'Use the selected wallet token ID')
  const anteUnits = String(BigInt(ante)*(legacyPSI ? 10000n : 1n))
  return {token,tokenId,ante,anteUnits,maxRounds,funded,...rules}
}

function makeTerms(cfg, roster, network, nonce) {
  return {network,accounts:roster.map(p=>p.account),token:cfg.tokenId,ante:cfg.anteUnits,
    keys:roster.map(p=>p.key),commitments:roster.map(p=>p.commitment),nonce}
}

// Sign the actual DTLS certificate pair observed on this transport. A forwarded
// seat signature from another WebRTC connection does not confirm this one.
export function certificate(description) {
  const lines=description?.sdp?.split(/\r?\n/).filter(line=>/^a=fingerprint:/i.test(line)) ?? []
  const fingerprints=lines.map(line=>{
    const match=/^a=fingerprint:sha-256\s+((?:[\da-f]{2}:){31}[\da-f]{2})\s*$/i.exec(line)
    check(match,'Unsupported WebRTC certificate')
    return match[1].replaceAll(':','').toLowerCase()
  })
  check(new Set(fingerprints).size===1,'Ambiguous WebRTC certificate')
  return fingerprints[0]
}

function pack(data) {
  return 'CP1.'+btoa(Array.from(new TextEncoder().encode(JSON.stringify(data)),x=>String.fromCharCode(x)).join(''))
}
function unpack(text, type) {
  try {
    const value = text.trim()
    check(value.length<64000 && value.startsWith('CP1.'),'Invalid message')
    const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.slice(4)),x=>x.charCodeAt(0))))
    check(data.description.type===type && typeof data.description.sdp==='string','Invalid description')
    return data
  } catch { throw new Error('Paste the complete Coinopoly Founders '+(type==='offer'?'invite':'answer')+'.') }
}

export async function gather(pc) {
  if (pc.iceGatheringState!=='complete') await new Promise(resolve=>{
    const done = ()=>{
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange',listener)
      resolve()
    }
    const listener = ()=>{ if (pc.iceGatheringState==='complete') done() }
    const timer = setTimeout(done,5000)
    pc.addEventListener('icegatheringstatechange',listener)
    listener()
  })
  check(pc.localDescription?.sdp?.includes('a=candidate:'),'No WebRTC network route found. Check local network permissions.')
  return pc.localDescription.toJSON()
}

function waitFor(items, key, ms=15000) {
  check(!items.has(key),'A request is already pending')
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      items.delete(key)
      reject(new Error('Peer did not respond. Preserve the last signed state.'))
    }, ms)
    items.set(key, (value,error)=>{
      clearTimeout(timer)
      items.delete(key)
      if (error) reject(error)
      else resolve(value)
    })
  })
}

export function peer(options={}, callbacks={}) {
  return makeSession(options,callbacks,false)
}

// Wallet checkpoints contain public evidence only. A browser restart never
// recovers a peer's signing key. Escrow actions remain available.
export function backups() {
  const list=[]
  try {
    for (let i=0;i<localStorage.length;i++) {
      const key=localStorage.key(i)
      if (key?.startsWith(PREFIX)) {
        try {
          const data=JSON.parse(localStorage.getItem(key))
          if (data?.session===key.slice(PREFIX.length) && hex32(data.session) && data.bundle?.meta?.terms?.network===CHAIN_ID &&
            Number.isSafeInteger(data.savedAt)) list.push(data)
        } catch { /* Ignore corrupt entries from other tables. */ }
      }
    }
  } catch { /* Storage may be disabled inside a sandboxed frame. */ }
  return list.sort((a,b)=>b.savedAt-a.savedAt)
}

export async function recover(bundle,escrow,callbacks={}) {
  check(escrow && bundle?.meta?.terms && Array.isArray(bundle.history),'Select a wallet backup')
  check(!Object.hasOwn(bundle.meta,'preset'),'A practice preset cannot use a wallet')
  check(!bundle.meta.earn && bundle.meta.terms.token!==0,'Free matches do not use escrow recovery')
  const {token,ante,maxRounds,terms}=bundle.meta
  const s=makeSession({token,ante,maxRounds,tokenId:terms.token,escrow,...tableRules(bundle.meta)},callbacks,false,true)
  await s.restore(copy(bundle))
  return s
}

export async function practice(options={}, callbacks={}) {
  check(!options.escrow && !options.earn,'Practice cannot use a wallet or earn rewards')
  const s = makeSession(options,callbacks,true)
  try { await s.startLocal() }
  catch (e) { s.close();throw e }
  return s
}

// Read only this installation's private solo slot. Never resume a table
// from uploaded evidence, a caller-supplied state or an escrow backup.
const openSolo=async()=> (await import('./solo-save.js')).openSolo()
export async function restorePractice(callbacks={}) {
  const store=await openSolo()
  try {
    const saved=await store.read()
    if (saved===undefined) { store.close();return null }
    const {bundle,seats}=saved
    const {terms,names,pieces,maxRounds,token,ante,preset}=bundle.meta
    check(terms.network===ZERO && terms.token>0 && !bundle.proof?.final &&
      !Object.hasOwn(bundle,'completion') && Array.isArray(names) && Array.isArray(seats) &&
      seats.length===names.length && terms.accounts.every((a,i)=>a===String(i+1)),
      'Invalid solo practice save')
    const s=makeSession({names,piece:visiblePieces(pieces)[0],maxRounds,token,ante,tokenId:terms.token,preset,autoSave:true,tournament:saved.tournament===true,...tableRules(bundle.meta)},callbacks,true)
    await s.startLocal({store,bundle,seats,marketUntil:saved.marketUntil})
    return s
  } catch (e) {
    store.close()
    throw e
  }
}

const waitingWork=total=>({status:'waiting',rolls:0,total,verified:0,mine:0,submitted:0,lastProof:null,progress:null,error:''})

// Each native ticket belongs to one miner and roll. The challenge separately
// binds the signed post-roll state. Only the local service supplies the round.
async function nativeRound(rewards,job,window) {
  const r=await rewards.workRound(window??0)
  check(r && (window===undefined || window===r.window) && r.app==='1091446160230449152' &&
    hex32(r.seed) && hex32(r.program) && r.target===RANKED_BITS,'Native PoWer Play round unavailable')
  const {session,hash,index,account}=job
  const bytes=h=>Uint8Array.from(h.match(/../g),v=>parseInt(v,16))
  const scope=await sha(['coinopoly/miner/v1',session,index,account].join('|'))
  const challenge=await sha(['cryptopoly/power/v1',session,hash,index,account].join('|'))
  const app=new Uint8Array(8)
  new DataView(app.buffer).setBigUint64(0,BigInt(r.app),true)
  const tag=new TextEncoder().encode('powerplay/app-ticket/v1\0')
  const payload=Uint8Array.of(...tag,...bytes(r.seed),...app,...bytes(scope),...bytes(challenge))
  const ticketSeed=hex(await crypto.subtle.digest('SHA-256',payload))
  return {...r,ticketSeed}
}

// This lane observes committed rolls only. Work never influences dice, alters
// the game hash, waits on a proposer, or gates an ordinary move or exit.
export function rewardSession({s,callbacks,terms,rounds,seat,key,publicKeys,send,onSettle,info,changed,rewards}) {
  const powered=s.power!==false, bits=powered?RANKED_BITS:0
  const n=terms.accounts.length, rollCount=n*rounds, total=powered?rollCount*n:0, session=s.sessionId
  check(s.earn && !s.marketMode && !terms.marketMode && !s.funded && !s.local && (!powered || TEST_NETWORK || nativePower) && terms.network===CHAIN_ID &&
    terms.token===0 && terms.ante==='100000' && hex32(session) && n>=2 && n<=4 &&
    publicKeys.length===n && Number.isInteger(seat) && seat>=0 && seat<n &&
    Number.isInteger(rounds) && rounds>=1 && rounds<=32,'Rewards require a named OPLY match')
  const view=s.work=waitingWork(total)
  // One agreed hash per roll, one proof per seat. The signer of the
  // authenticated channel fixes the column. Packets cannot name a miner.
  const rolls=[], windows=Array(total), nonces=Array(total)
  const contexts=[], slot=(index,miner)=>index*n+miner
  view.perSeat=powered?rollCount:0
  view.bySeat=Array(n).fill(0)
  const searches=new Map()
  const incoming=new Map(), signatures=Array(n).fill(null)
  let power=null, ended=null, certificate=null, stopped=false, started=false
  let revision=Promise.resolve()
  // Freeze eligibility at the last board move. A slow worker or a delayed
  // exit signature must never make a short game qualify retroactively.
  let endHash, short=rounds<MIN_REWARD_ROUNDS
  const decisions=Array(n).fill(null)
  s.shortGame=short
  s.rewardRemaining=()=>s.startedAt==null?null:Math.max(0,s.startedAt+REWARD_SECONDS*1000-Date.now())
  function clock(room,now) {
    if (room.status==='active' && Number.isSafeInteger(room.started) && Number.isSafeInteger(now) && now>=room.started)
      s.startedAt=Date.now()-(now-room.started)*1000
  }
  function duration(from,item) {
    if (stopped || certificate) return
    if (decisions[from]) {
      if (decisions[from].hash!==item.hash || decisions[from].short!==item.short) stop('Conflicting game duration')
      return
    }
    decisions[from]={hash:item.hash,short:item.short}
    if (!endHash) return
    if (decisions.some(v=>v && v.hash!==endHash)) return stop('Duration vote for a different game result')
    short ||= decisions.some(v=>v?.short)
    if (short) {
      s.shortGame=true
      s.payoutUnits=Array(n).fill('0')
      s.payouts=Array(n).fill(0)
    }
    changed()
    complete()
  }
  async function freeze(hash) {
    endHash=hash
    const {started,now}=await enrollment()
    if (stopped) return
    const item={type:'duration',hash,short:rounds<MIN_REWARD_ROUNDS || now-started<REWARD_SECONDS}
    duration(seat,item)
    if (!stopped) send(item)
  }
  function update(status,error='') {
    Object.assign(view,{status,error})
    changed()
  }
  function stop(reason='Proof work stopped',notify=true) {
    if (stopped || certificate || view.status==='settled') return
    stopped=true
    power?.stop?.()
    incoming.clear()
    s.payoutUnits=Array(n).fill('0')
    s.payouts=Array(n).fill(0)
    update('ineligible',String(reason))
    if (notify && started) {
      try { send({type:'stop'}) } catch { /* Disconnected peers also stop. */ }
    }
  }
  const failed=e=>stop(e?.message||'Could not verify roll proofs')
  function begin() {
    check(!started && (!powered || callbacks.createPower && callbacks.verifyPower),'Roll proof worker unavailable')
    started=true
    if (!powered) return update('active')
    power=callbacks.createPower({
      ranked:true,
      onUpdate(progress) {
        if (stopped || certificate) return
        if (progress.phase==='done') searches.set(progress.index,progress)
        view.progress=progress
        changed()
      },
      onShare:callbacks.onShare
    })
    s.power={
      pause:()=>power.pause?.(),
      resume:()=>power.resume?.(),
      stop:()=>stop()
    }
    update('active')
  }
  async function enrollment() {
    const {room,now}=await info()
    check(room?.status==='active' && room.session===session && room.rounds===rounds && room.power===powered &&
      room.token===0 && canonical(room.accounts)===canonical(terms.accounts) &&
      Number.isSafeInteger(room.started) && Number.isSafeInteger(now) && room.started<=now,
      'Free match enrollment changed')
    // Do not retain all previous native share rows for every new roll.
    return {started:room.started,now}
  }
  async function ticket(index,miner,item) {
    const position=slot(index,miner)
    // All verifiers share a single enrollment read per signed roll. Refresh
    // the cutoff if a remote miner started after a round boundary.
    let {started,now}=await contexts[index]
    if (stopped) return
    if (item && Number.isInteger(item.window) && item.window>Math.floor(now/420)) ({started,now}=await enrollment())
    if (stopped) return
    const job={session,hash:rolls[index],index,account:terms.accounts[miner]}
    if (item) check(Number.isInteger(item.window) && item.window>=0 && item.window<=0xffffffff,
      'Invalid roll proof window')
    if (nativePower) job.round=await nativeRound(rewards,job,item?.window)
    else {
      const latest=Math.floor(now/420)
      const window=item ? item.window : latest
      check(window>=Math.floor(started/420) && window<=latest,'Roll proof is outside the match window')
      const seed=await sha(['cryptopoly/pwp/fixture/v1',terms.network,window].join('|'))
      job.round={seed,difficulty:14,target:RANKED_BITS,window}
    }
    const {window}=job.round
    if (stopped) return
    const nonce=item ? item.nonce : await power.queue(copy(job))
    if (stopped) return
    check(typeof nonce==='string' && /^(0|[1-9][0-9]{0,19})$/.test(nonce) &&
      BigInt(nonce)<=0xffffffffffffffffn && await callbacks.verifyPower({...job,nonce}),
      'Invalid roll proof')
    if (stopped) return
    if (!item) {
      if (nativePower) {
        await rewards.prove({session,index,hash:job.hash,window,nonce})
        // The wallet confirms a transaction, not the amount of winning weight.
        // A late disconnect cannot revoke the miner's on-chain submission.
        view.submitted++
      }
      const {difficulty,target}=job.round
      view.lastProof={index,window,hash:job.hash,nonce,account:job.account,difficulty,target}
      view.lastSearch=searches.get(index)
      searches.delete(index)
      if (stopped) return changed()
      send({type:'ticket',index,window,nonce})
    }
    windows[position]=window
    nonces[position]=nonce
    view.bySeat[miner]++
    view.verified++
    if (!item) view.mine++
    changed()
    complete()
  }
  // A peer can finish checking its last ticket before us. Serialize only
  // completion signing so every party signs exactly the same ordered list.
  function complete() {
    revision=revision.then(async()=>{
      if (stopped || certificate || !ended || view.verified!==total || !decisions.every(Boolean)) return
      const c={session,hash:ended.hash,balances:short?Array(n).fill(0):[...ended.balances],rolls,windows,nonces,signatures}
      if (!signatures[seat]) {
        const sig=await signCompletion(key,c,rounds,bits)
        if (stopped) return
        signatures[seat]=sig
        send({type:'signature',sig})
      }
      if (!signatures.every(Boolean)) return
      await Promise.all(publicKeys.map((k,i)=>checkCompletion(k,c,rounds,signatures[i],bits)))
      if (stopped) return
      certificate=copy(c)
      power?.stop?.()
      if (view.status!=='settled') {
        update('ready')
        if (seat===0) await settle()
      }
    }).catch(failed)
  }
  async function settle() {
    check(certificate,'Wait for all roll proofs and completion signatures')
    if (view.status==='settled' || view.status==='settling') return
    update('settling')
    try {
      // Only ranked settlement needs a completed game. Native work is credited by prove().
      await onSettle()
      update('settled')
    } catch(e) { update('error',e.message||'Unable to post the completed game') }
  }
  function receive(from,item) {
    if (stopped || certificate || !Number.isInteger(from) || from===seat || from<0 || from>=n) return
    if (item?.type==='stop') return stop('A player left the OPLY game',false)
    if (item?.type==='duration' && hex32(item.hash) && typeof item.short==='boolean') return duration(from,item)
    if (item?.type==='signature') {
      if (typeof item.sig!=='string' || !/^[0-9a-f]{128}$/.test(item.sig) || signatures[from]) return
      signatures[from]=item.sig
      complete()
    }
    if (!powered || item?.type!=='ticket') return
    const {index,window,nonce}=item
    if (!Number.isInteger(index) || index<0 || index>=rollCount || index>rolls.length) return
    const position=slot(index,from)
    if (incoming.has(position)) return
    // A peer can send before our final ACK. No search or check runs until
    // this browser has committed that exact roll. Retries count once.
    incoming.set(position,{window,nonce})
    if (rolls[index]) void ticket(index,from,incoming.get(position)).catch(failed)
  }
  function commit(next,actor) {
    if (stopped || certificate) return
    const {proof:p,action,data}=next
    try {
      check(p.session===session && p.signatures.length===n && data.earn,'Unexpected reward game')
      if (p.sequence===0) return begin()
      check(started && !ended,'Reward game already ended')
      if (action?.type==='roll') {
        const index=rolls.length
        check(index<rollCount && index+1===data.rolls && actor===index%n,'Missing or unexpected roll')
        rolls.push(p.hash)
        view.rolls=rolls.length
        changed()
        if (powered) {
          contexts.push(enrollment())
          void ticket(index,seat).catch(failed)
          for (let other=0;other<n;other++) {
            const pending=incoming.get(slot(index,other))
            if (pending) void ticket(index,other,pending).catch(failed)
          }
        }
      }
      if (data.state.phase==='over' && rolls.length===rollCount && !endHash) void freeze(p.hash).catch(failed)
      if (p.final) {
        if (data.state.phase!=='over' || data.rolls!==rollCount || rolls.length!==rollCount)
          return stop('The match ended before the scheduled last turn')
        ended=copy(p)
        update('finishing')
        complete()
      }
    } catch(e) { failed(e) }
  }
  return {commit,receive,stop,settle,clock,short:()=>short,certificate:()=>copy(certificate)}
}

// Private offers are ephemeral. The two traders independently authorize the
// same exact package on a common signed parent. Only the current actor may
// propose its settlement, just like an off-turn auction bid. An unrelated
// actor does not receive the quote until both players have agreed.
function privateDeals(s,{emit,direct,connected,state,blocked,open,fail}) {
  const life=OFFER_SECONDS*1000
  const quotes=new Map(), seen=new Map(), rates=new Map(), ready=new Map()
  const game=()=>state().data.state
  const parent=()=>state().proof.hash
  const me=()=>s.me
  const current=q=>({...q.action,parent:parent()})
  const same=(a,b)=>canonical(a)===canonical(b)
  const other=a=>a.from===me()?a.to:a.from
  const find=id=>[...quotes.values()].find(q=>q.action.id===id)
  const remaining=q=>Math.min(q.until-performance.now(),q.action.issuedAt+life-Date.now())
  let expiry
  Object.assign(s,{deals:[],sendDeal,answerDeal,dealRemaining(id) {
    const q=find(id)
    return q && !q.accepted ? Math.max(0,Math.ceil(remaining(q)/1000)) : 0
  }})

  function available(signing=false) {
    check(!s.local && open() && s.ready && s.connected && !s.connectionLost,'Connect all players before trading.')
    connected()
    check(!s.paused,'Resume play before trading.')
    check(!blocked() && !s.exitVotes.some(Boolean) && (signing || !s.busy),'Wait for the pending move or exit vote.')
  }
  function checkTerms(a,preview=false) {
    if (!preview) check(['roll','buy','end'].includes(game().phase),
      'Wait for the opening rolls, auction or pending offer to finish before accepting.')
    validateDeal(game(),a,preview)
    check(a.parent===parent(),'This trade belongs to a different move.')
    const age=Date.now()-a.issuedAt
    check(age>=-5000 && age<life,'This quote expired. Ask for a fresh offer.')
  }
  function rate(i,kind) {
    const key=i+':'+kind, now=performance.now()
    const recent=(rates.get(key)||[]).filter(t=>t>now-4000)
    check(recent.length<8,'Please wait before sending another trade.')
    rates.set(key,[...recent,now])
  }
  function lots(a) {
    const ids=[...a.give,...a.take,...[...a.giveShares??[],...a.takeShares??[]].map(l=>l.id)]
    return canonical(ids.map(id=>game().tiles[id]))
  }
  function publish() {
    clearTimeout(expiry)
    const all=[...quotes.values()]
    s.deals=all.filter(q=>!q.accepted).map(q=>copy(q.action))
    if (all.length) {
      expiry=setTimeout(prune,Math.max(1,Math.ceil(Math.min(...all.map(remaining)))))
      expiry.unref?.()
    }
    emit('deals')
  }
  function prune() {
    for (const [i,q] of quotes) if (remaining(q)<=0) quotes.delete(i)
    publish()
  }
  function clear() {
    ready.clear()
    if (quotes.size) { quotes.clear(); publish() }
  }
  function commit() {
    ready.clear()
    if (!open()) return clear()
    const before=quotes.size
    for (const [i,q] of quotes) {
      // Never carry a Yes to another move. A still unanswered quote may
      // survive a roll only if the identical assets and funds remain valid.
      try {
        if (!q.accepted && remaining(q)>0 && lots(q.action)===q.lots) {
          checkTerms(current(q),true)
          continue
        }
      } catch { /* A player went out, or can no longer afford this offer. */ }
      quotes.delete(i)
    }
    if (before!==quotes.size) publish()
  }
  function store(i,a) {
    const now=performance.now()
    for (const [id,until] of seen) if (until<=now) seen.delete(id)
    check(!seen.has(a.id),'Quote already received.')
    seen.set(a.id,now+life+5000)
    quotes.set(i,{action:a,lots:lots(a),until:now+life,accepted:false})
    publish()
  }
  function sendDeal(input) {
    available()
    check(input?.type==='trade' && !['from','parent','id','issuedAt'].some(k=>Object.hasOwn(input,k)),
      'Send a trade from your own seat.')
    const a={...copy(input),type:'settleTrade',from:me(),id:random(),issuedAt:Date.now(),parent:parent()}
    checkTerms(a,true)
    rate(me(),'quote')
    const old=quotes.get(a.to)
    if (old && remaining(old)>0) {
      check(!old.accepted && old.action.to===me(),'One pending offer per pair. Cancel your existing offer first.')
      answerDeal(old.action.id,false)
    }
    direct(a.to,{type:'deal-offer',action:a})
    store(a.to,a)
    s.chatActivity?.(me())
    return a.id
  }
  function answerDeal(id,yes) {
    available()
    const q=find(id)
    check(q && !q.accepted && remaining(q)>0,'This offer expired or was withdrawn.')
    const a=current(q), i=other(a)
    check(typeof yes==='boolean','Choose Yes or No.')
    if (!yes) {
      direct(i,{type:'deal-cancel',id})
      quotes.delete(i)
      publish()
      return
    }
    check(a.to===me(),'Only the recipient can accept an offer.')
    checkTerms(a)
    if(game().route) check(marketSeats(game(),a).every(i=>!s.marketRemaining(i)),
      'Wait five seconds between share trades.')
    direct(i,{type:'deal-yes',action:a})
    q.accepted=true
    publish()
    if (game().actor!==i) authorize(a)
  }
  function authorize(a) {
    const actor=game().actor
    if (actor===me()) approve(me(),a)
    else direct(actor,{type:'deal-ready',action:a})
  }
  function both(a) {
    return [a.from,a.to].every(i=>ready.has(i) && same(ready.get(i),a))
  }
  function approve(i,a) {
    ready.set(i,a)
    if (!both(a)) return
    // Never await the signatures in the inbound message queue. play()
    // reserves this sequence synchronously before yielding to the network.
    void s.play(a).catch(fail)
  }
  function checkConsent(a) {
    available(true)
    checkTerms(a)
    if (a.from===me() || a.to===me()) {
      const q=quotes.get(other(a))
      check(q?.accepted && remaining(q)>0 && same(current(q),a),'This trade requires your exact consent.')
    }
    if (game().actor===me()) check(both(a),'Both players must approve this trade.')
  }
  function receive(i,m) {
    if (!['deal-offer','deal-cancel','deal-yes','deal-ready'].includes(m.type)) return false
    // A delayed or invalid side message cannot replace a signed move or
    // interrupt an otherwise valid game. Identity comes only from the link.
    try {
      const q=quotes.get(i)
      if (m.type==='deal-cancel') {
        if (q && !q.accepted && q.action.id===m.id) { quotes.delete(i); publish() }
        return true
      }
      available()
      const a=m.action
      rate(i,m.type)
      checkTerms(a,m.type==='deal-offer')
      if (m.type==='deal-offer') {
        if (a.from!==i || a.to!==me() || seen.has(a.id)) return true
        // If two fresh quotes cross, keep the same winner on both peers.
        if (q && remaining(q)>0 && (q.accepted || q.action.from===i || q.action.id<a.id)) return true
        store(i,copy(a))
        s.chatActivity?.(i)
      } else if (m.type==='deal-yes') {
        if (a.to!==i || a.from!==me() || !q || q.accepted || remaining(q)<=0 || !same(current(q),a)) return true
        q.accepted=true
        publish()
        if (game().actor===me()) approve(i,a)
        authorize(a)
      } else if (game().actor===me() && (i===a.from || i===a.to)) {
        if (me()===a.from || me()===a.to) {
          if (!q?.accepted || remaining(q)<=0 || !same(current(q),a)) return true
        }
        approve(i,a)
      }
    } catch { /* Expired, busy, forged or no longer affordable. */ }
    return true
  }
  return {clear,commit,receive,checkConsent}
}

export const marketMove=a=>a?.type==='buyMarket' || a?.type==='sellMarket'

// The actor sequences one successor at a time. An off-turn trader signs
// only an intent at first, never a competing successor. Each peer checks
// that intent separately, then signs the same state via the normal path.
// A concurrent roll, bid, or unrelated trade wins normally. The originating
// browser alone may re-issue the unchanged quote against the new parent.
function liveOrders(s,{state,blocked,open,direct,propose,signIntent,verifyIntent}) {
  const pending=new Map(), deadlines=[]
  const snapshot=()=>state()?.data.state
  const active=()=>open() && !s.paused && (s.local || (s.ready && s.connected)) && !s.exitVotes.some(Boolean)
  const busy=()=>s.busy || blocked() || executing
  const same=(a,b)=>canonical(a)===canonical(b)
  const remaining=(seat=s.me)=>Math.max(0,Math.ceil((deadlines[seat]??0)-performance.now()))
  let executing=null, retry, previous
  Object.assign(s,{marketRemaining:remaining,marketPending:false,tradeMarket})
  function checkSeat(seat) {
    check(Number.isInteger(seat) && !!snapshot()?.players[seat] && (s.local || seat===s.me),
      'Trade only from your own seat.')
  }
  function checkQuote(seat,quote) {
    const {type,id,shares}=quote
    check(marketMove(quote) && snapshot()?.route && same(marketQuote(snapshot(),seat,type,id,shares),quote),
      'Market quote changed or unavailable. Review the current price.')
  }
  function checkClock(a) {
    if (!snapshot()?.route) return
    for (const seat of marketSeats(snapshot(),a))
      check(!remaining(seat),'Wait five seconds between share trades.')
  }
  function finish(q,error,action) {
    if (pending.get(q.seat)!==q) return
    pending.delete(q.seat)
    s.marketPending=pending.has(s.me)
    if (error) q.reject(error)
    else q.resolve(copy(action))
    if (!pending.size) clearTimeout(retry)
  }
  function clear() {
    for(const q of pending.values()) finish(q,Error('The market request stopped. Check the signed state.'))
  }
  function schedule(delay=0) {
    clearTimeout(retry)
    if(pending.size) retry=setTimeout(pump,delay)
  }
  function issue(action,sig,q) {
    // play reserves the proposal before returning control. Never wait for
    // the replies from inside the ordered data-channel message queue.
    const task=propose(action,sig)
    executing=task
    task.catch(e=>{ if(q)finish(q,e) }).finally(()=>{
      if(executing===task) executing=null
      schedule()
    })
  }
  function pump() {
    clearTimeout(retry)
    if(!active()) return clear()
    const head=state(),actor=snapshot().actor,now=performance.now()
    for(const q of pending.values()) {
      if(now>=q.until+(q.accepting?20000:0)) {
        finish(q,Error('No market confirmation. Check the signed state before trying again.'))
        continue
      }
      if(busy() || q.accepting) continue
      try {
        checkQuote(q.seat,q.quote)
        if(q.parent!==head.proof.hash){
          const at=Math.max(Date.now(),(snapshot().marketClock?.[q.seat]||0)+MARKET_INTERVAL)
          q.action={...q.quote,seat:q.seat,at}
          checkClock(q.action)
          q.parent=head.proof.hash
          q.auth=null
          if(!s.local && actor!==s.me){
            const action=q.action
            signIntent(head.proof,action).then(sig=>{
              if(pending.get(q.seat)===q && q.action===action){
                q.auth=sig
                schedule()
              }
            }).catch(err=>finish(q,err))
          }
        }
        if(s.local || actor===s.me){
          q.accepting=true
          issue(q.action,'',q)
        } else if(q.auth && now>=(q.nextSend??0)) {
          q.nextSend=now+300
          direct(actor,{type:'market-intent',parent:q.parent,action:q.action,consent:q.auth})
        }
      } catch(e) {finish(q,e)}
    }
    schedule(50)
  }
  async function tradeMarket(input,seat=s.me){
    check(active(),'Market trading is unavailable while paused, disconnected or exiting.')
    checkSeat(seat)
    check(!pending.has(seat),'Wait for the previous market trade.')
    check(!remaining(seat),'Wait five seconds between share trades.')
    const quote=copy(input)
    checkQuote(seat,quote)
    return new Promise((resolve,reject)=>{
      pending.set(seat,{seat,quote,resolve,reject,until:performance.now()+18000})
      s.marketPending=pending.has(s.me)
      pump()
    })
  }
  function legacy(a){
    const seat=s.local?snapshot()?.actor:s.me
    check(s.local || seat===snapshot()?.actor,'Wait for your turn or submit your own market trade.')
    check(Object.keys(a).every(k=>['type','id','shares','amount'].includes(k)),'Invalid market fields.')
    const quote=marketQuote(snapshot(),seat,a.type,a.id,a.shares)
    return tradeMarket({...a,amount:Object.hasOwn(a,'amount')?a.amount:quote?.amount},seat)
  }
  async function receive(i,m) {
    if(!active() || busy() || i===s.me || snapshot().actor!==s.me ||
        m.parent!==state().proof.hash || !marketMove(m.action) || m.action.seat!==i ||
        remaining(i) || !Number.isSafeInteger(m.action.at)) return
    const {seat,at,...quote}=m.action
    try {
      checkQuote(seat,quote)
      const head=state()
      await verifyIntent(i,head.proof,m.action,m.consent)
      if(head!==state() || !active() || busy() || remaining(i))return
      // Validate the full signed form before broadcasting to the table.
      await advance(head,m.action)
      if(head===state() && active() && !busy())issue(m.action,m.consent)
    } catch { /* Stale or forged side messages cannot become a proposal. */ }
  }
  async function approve(a,sig){
    const head=state()
    if(!snapshot().route && !marketMove(a))return
    if(marketMove(a)){
      check(Number.isInteger(a.seat) && !!snapshot().players[a.seat] && Number.isSafeInteger(a.at),
        'Missing market authority.')
      const {seat,at,...quote}=a
      checkQuote(seat,quote)
      if(a.seat!==snapshot().actor) await verifyIntent(seat,head.proof,a,sig)
      if(a.seat===s.me){
        const q=pending.get(s.me)
        check(q && performance.now()<q.until && q.parent===head.proof.hash && same(q.action,a),'No matching market consent.')
        q.accepting=true
      }
    }
    // Each signer times the interval independently. The signed at field
    // establishes deterministic replay ordering, never elapsed wall time.
    for (const seat of marketSeats(snapshot(),a)) {
      const ms=remaining(seat)
      if(ms) await new Promise(resolve=>setTimeout(resolve,ms))
      check(!remaining(seat) && state()===head && open() && !s.paused && s.connected,
        'Share trade cooldown or table changed.')
    }
  }
  function commit(){
    const {action,proof,data}=state(),current=data.state
    const now=performance.now()
    if(previous?.route && action) {
      for(const seat of marketSeats(previous,action))deadlines[seat]=now+MARKET_INTERVAL
    } else if(current.marketClock) {
      // Reloads have a new monotonic clock. Carry only the still unexpired
      // part, and never let a system-clock change impose more than 5 s.
      current.marketClock.forEach((at,i)=>{
        deadlines[i]=now+Math.max(0,Math.min(MARKET_INTERVAL,at+MARKET_INTERVAL-Date.now()))
      })
    }
    if(current.route && !s.state.marketClock)s.state.marketClock=current.players.map(()=>0)
    previous=current
    if(marketMove(action)){
      const q=pending.get(action.seat)
      if(q && q.action && same(q.action,action))finish(q,null,action)
    }
    if(proof.final || current.phase==='over')return clear()
    for(const q of pending.values())q.nextSend=0
    schedule()
  }
  // Wall-clock reminders are private to solo autosaves. They cannot alter a
  // signed state or shorten an interval reconstructed from the receipt.
  function save(next) {
    const before=snapshot()
    if(!before?.route || !next.action)return
    const moved=marketSeats(before,next.action), now=Date.now()
    return before.players.map((_,i)=>now+(moved.includes(i)?MARKET_INTERVAL:remaining(i)))
  }
  function restore(until) {
    if(!Array.isArray(until) || !snapshot()?.route || until.length!==snapshot().players.length)return
    const now=performance.now(), wall=Date.now()
    until.forEach((end,i)=>{
      if(Number.isSafeInteger(end) && end>wall)
        deadlines[i]=Math.max(deadlines[i]||0,now+Math.min(MARKET_INTERVAL,end-wall))
    })
  }
  return {clear,commit,legacy,receive,checkClock,approve,save,restore,
    pendingMove:()=>executing,async wait(){
      const before=snapshot()
      if(executing)await executing.catch(()=>{})
      check(snapshot()?.actor===before?.actor && snapshot()?.phase===before?.phase,'Turn changed during the trade.')
    }}
}

const activityKinds=new Set(['','trade','market','stake','portfolio','ipo','review','bank'])
const activityLifetime=12000

// Peer and mesh timers are local UI state. Only the subsequent legal
// action enters the transcript. A pause never stops a ledger deadline.
export function tableControls(s,{emit,send,direct,connected,state,closed,blocked,fail,propose,signIntent,verifyIntent}) {
  const local=s.local,me=()=>s.me
  let idleUntil=0, idleFrozen=0, offerUntil=0, offerFrozen=0
  let auctionUntil=0, auctionFrozen=0, intent=null
  // A duel uses its public fields for invitations until prepare() supplies defaults.
  if (s.group || s.recovery) s.idleSeconds??=DEFAULT_IDLE_SECONDS
  Object.assign(s,{paused:false, pauseVotes:[], messages:[], activity:'',setActivity,
    bidPending:false,raise,auctionRemaining,closeAuction,
    idleRemaining,expireTurn,offerRemaining,expireOffer,requestPause,declinePause,resume,chat,chatActivity})
  const deals=privateDeals(s,{emit,direct,connected,state,blocked,open:sidebandOpen,fail})
  const orders=liveOrders(s,{state,blocked,open:sidebandOpen,direct,propose,signIntent,verifyIntent})
  // A hint is only valid while its sender is the current actor on the
  // verified link. No hints enter the move history or affect any play clock.
  let activityTimer, sentActivity=''
  function activeSeat(i) {
    if (local || !s.ready || !s.connected || !sidebandOpen() || s.paused) return false
    const game=state().data.state
    return i===game.actor && !game.players[i].out
  }
  function setActivity(kind) {
    if (!activityKinds.has(kind) || !activeSeat(me()) || (!kind && !sentActivity)) return false
    // Older peers already tolerate social items without chat or voice fields.
    try {
      send({type:'social',item:{activity:kind,parent:state().proof.hash}})
      sentActivity=kind
      return true
    } catch { return false } // A channel closing must never interrupt play.
  }
  function clearActivity() {
    clearTimeout(activityTimer)
    s.activity=sentActivity=''
  }
  function receiveActivity(i,item) {
    if (i===me() || !activeSeat(i) || item.parent!==state().proof.hash ||
        Object.keys(item).length!==2 || !activityKinds.has(item.activity)) return
    const changed=s.activity!==item.activity
    clearTimeout(activityTimer)
    s.activity=item.activity
    if (s.activity) activityTimer=setTimeout(()=>{
      s.activity=''
      emit('activity')
    },activityLifetime)
    if (changed) emit('activity')
  }
  function clearDeals() {
    orders.clear()
    clearActivity()
    deals.clear()
  }
  function commit() {
    orders.commit()
    // A share fill advances the signed parent but never sets or extends
    // any turn, pause, offer, or auction deadline.
    if(marketMove(state().action)){
      clearBid()
      deals.commit()
      return
    }
    clearActivity()
    clearPause()
    s.pauseVotes=s.state.players.map(()=>false)
    // A package between two other seats is not activity by the turn owner.
    const a=state().action
    if (a?.type!=='settleTrade' || a.from===s.state.actor || a.to===s.state.actor) resetIdle(false)
    clearBid()
    deals.commit()
    // Start another seven seconds only after all seats sign the new price.
    // A close with the same auction still open lowered the bank's ask.
    if (!inAuction()) auctionUntil=0
    else if (!auctionUntil || a?.type==='raise' || a?.type==='closeAuction')
      auctionUntil=performance.now()+AUCTION_SECONDS*1000
    offerUntil=s.state.phase==='offer' ? performance.now()+OFFER_SECONDS*1000 : 0
  }
  function inAuction() {
    const snapshot=state()?.data.state
    return snapshot?.phase==='auction' && snapshot.auction?.live===true && !s.finished
  }
  function auctionRemaining() {
    if (!inAuction() || closed()) return 0
    const ms=s.paused ? auctionFrozen : auctionUntil-performance.now()
    return Math.ceil(Math.max(0,ms)/1000)
  }
  function clearBid() {
    intent=null
    s.bidPending=false
  }
  function available() {
    return sidebandOpen() && inAuction() && (local || (s.ready && s.connected)) &&
      !intent && !s.paused && !s.busy && !blocked() && !s.exitVotes[me()]
  }
  function eligible(bidder,price) {
    return available() && auctionRemaining()>0 && Number.isInteger(bidder) &&
      auctionCanBid(state().data.state,bidder) && price===auctionAsk(state().data.state)
  }
  // Bind a tap to one exact signed parent. Only the turn owner proposes.
  // Losing a race clears the losing tap on commit, never at the new ask.
  async function place(bidder,price) {
    const {proof,data}=state()
    const vote=intent={parent:proof.hash,bidder,price}
    s.bidPending=true
    try {
      if (local || data.state.actor===me()) await s.play({type:'raise',bidder,price})
      else {
        direct(data.state.actor,{type:'bid-intent',parent:vote.parent,price})
        emit('clock')
      }
      return true
    } catch(e) {
      if (intent===vote) clearBid()
      throw e
    }
  }
  async function raise(bidder,price) {
    check(local || bidder===me(),'Bid only from your own seat')
    if (!eligible(bidder,price)) return false
    return place(bidder,price)
  }
  async function closeAuction() {
    if (!available() || auctionRemaining()>0 || (!local && state().data.state.actor!==me())) return false
    await s.play({type:'closeAuction'})
    return true
  }
  function checkBid(action) {
    check(intent && intent.parent===state().proof.hash && intent.bidder===action.bidder &&
      intent.price===action.price,'A bid requires the bidder’s consent at this price')
  }
  async function checkProposal(action,consent) {
    await orders.approve(action,consent)
    if (action.type==='settleTrade') deals.checkConsent(action)
    if (action.type==='raise' && action.bidder===me()) checkBid(action)
    // Honest peers can complete a signature exchange a little later than
    // the auctioneer. Wait out that difference before co-signing a close.
    if (action.type==='closeAuction' && inAuction()) {
      const delay=auctionUntil-performance.now()
      if (delay>0) await new Promise(resolve=>setTimeout(resolve,Math.ceil(delay)))
      check(!s.paused && !closed() && s.connected && !s.deadline,'Cannot close this auction')
    }
  }
  function chatActivity(seat) {
    if (sidebandOpen() && seat===state().data.state.actor) resetIdle()
  }
  function checkAction(action) {
    orders.checkClock(action)
    if (action.type==='settleTrade') deals.checkConsent(action)
    if (action.type==='raise') checkBid(action)
    if (action.type==='closeAuction')
      check(Object.keys(action).length===1 && !intent && inAuction() && auctionRemaining()===0,'The auction is still open')
    if (state().data.state.phase==='offer' && ['accept','counter'].includes(action.type))
      check(offerRemaining()>0,'The offer expired')
    if (!local && s.pauseVotes[me()]) sendPause('decline')
  }
  function receive(i,m) {
    if (m.type==='social') {
      if (s.finished) return true
      const item=m.item
      if (item && typeof item==='object' && Object.hasOwn(item,'activity')) receiveActivity(i,item)
      else s.social?.receive(item,i)
      return true
    }
    if (m.type==='market-intent') {
      // Validate consent in order; proposal signatures are handled by
      // the usual message loop, outside this promise.
      return orders.receive(i,m).then(()=>true)
    }
    if (deals.receive(i,m)) return true
    if (m.type==='bid-intent') {
      // i comes from the authenticated data channel, never the payload.
      // Do not await an acknowledgement inside the inbound packet queue.
      if (inAuction() && state().data.state.actor===me() && state().proof.hash===m.parent &&
          eligible(i,m.price)) void place(i,m.price).catch(fail)
      else if (hex32(m.parent) && s.connected) direct(i,{type:'bid-rejected',parent:m.parent})
      return true
    }
    if (m.type==='bid-rejected') {
      if (intent && i===state().data.state.actor && m.parent===intent.parent) {
        clearBid()
        emit('clock')
      }
      return true
    }
    if(m.type==='chat-warning'){
      if(!chatBlocks.blocked(peerKey(s,i)) && Number.isInteger(m.warning) && m.warning>0 && m.warning<=3){
        if(s.social)s.social.receive({warning:m.warning},i)
        else if((s.chatWarnings?.[i] || 0)<m.warning){
          s.chatWarnings??={}
          s.chatWarnings[i]=m.warning
          emit('status',warningText(m.warning))
        }
      }
      return true
    }
    if (m.type!=='chat' && m.type!=='pause') return false
    check(m.seat===i && hex32(m.parent),'Unexpected message sender or state')
    if (!sidebandOpen() || m.parent!==state().proof.hash) return true
    if (m.type==='chat') {
      if (tableChatStatus(s)) return true
      const text=chatText(m.text)
      if(s.social)s.social.receive({text,seal:m.seal},i)
      else void receiveTableChat(s,i,text,m.seal).then(proof=>{
        if(!sidebandOpen())return
        return moderatedIncoming(peerKey(s,i),text,{
          show:()=>addChat(i,text,undefined,proof),active:sidebandOpen,
          warn:warning=>direct(i,{type:'chat-warning',warning})
        })
      }).catch(()=>{})
    }
    else {
      check(pauseIntents.has(m.intent),'Invalid pause request')
      if (m.intent!=='request' || (!s.busy && !blocked())) pauseIntent(i,m.intent)
    }
    return true
  }
  function idleRemaining() {
    if (!s.idleSeconds || !state() || s.state.phase==='over' || s.finished || closed()) return 0
    const ms = s.paused ? idleFrozen : idleUntil - performance.now()
    return Math.ceil(Math.max(0, ms) / 1000)
  }

  function offerRemaining() {
    if (s.state?.phase!=='offer' || s.finished || closed()) return 0
    const ms=s.paused ? offerFrozen : offerUntil-performance.now()
    return Math.ceil(Math.max(0,ms)/1000)
  }

  function resetIdle(notify=true) {
    const duration=s.idleSeconds*1000
    if (s.paused) idleFrozen=duration
    else idleUntil=performance.now()+duration
    if (notify) emit('clock')
  }

  function clearPause() {
    s.pauseVotes.fill(false)
    if (s.paused) {
      const now=performance.now()
      idleUntil=now+idleFrozen
      if (s.state?.phase==='offer') offerUntil=now+offerFrozen
      if (inAuction()) auctionUntil=now+auctionFrozen
    }
    idleFrozen=offerFrozen=auctionFrozen=0
    s.paused=false
  }

  function pauseIntent(seat,intent) {
    if (intent==='request') {
      s.pauseVotes[seat]=true
      if (!s.paused && (local || s.pauseVotes.every((vote,i)=>vote || s.state.players[i].out))) {
        const now=performance.now()
        idleFrozen=Math.max(0,idleUntil-now)
        offerFrozen=Math.max(0,offerUntil-now)
        auctionFrozen=Math.max(0,auctionUntil-now)
        s.paused=true
        clearDeals()
      }
    } else clearPause()
    emit('clock')
  }

  function sidebandOpen() {
    return state() && s.state.phase!=='over' && !closed() && !s.finished && !s.recovery && !s.deadline
  }

  function sendPause(intent) {
    if (!local) {
      connected()
      send({type:'pause',parent:state().proof.hash,seat:me(),intent})
    }
    pauseIntent(me(),intent)
  }
  function requestPause() {
    check(sidebandOpen() && !s.busy && !blocked(),
      'Wait for the pending move or complete settlement')
    if (!s.pauseVotes[me()]) sendPause('request')
  }
  function declinePause() {
    check(sidebandOpen() && !s.paused && s.pauseVotes.some(Boolean),'No pending pause request')
    sendPause('decline')
  }
  function resume() {
    check(sidebandOpen() && s.paused,'The table is not paused')
    sendPause('resume')
  }

  function chatText(text) {
    check(typeof text==='string' && text.length<=CHAT_LENGTH && text.trim() &&
      !/[\x00-\x1f\x7f-\x9f]/.test(text), 'Enter a message of 1 to 240 characters on one line')
    return text.trim()
  }
  // Receiving a message never blocks the signed turn protocol. Basic checks
  // stay synchronous. Only accepted text can enter the history or reset idle.
  const deliver=orderedDelivery()
  function checkLine(text,outgoing,accept) {
    const version=chatGuard.version
    const finish=reason=>{
      if(version!==chatGuard.version)return false
      if(reason){ if(outgoing)throw Error(reason);return false }
      return accept() ?? true
    }
    const result=chatGuard.check(text,outgoing)
    if(!outgoing)return deliver(result,finish)
    return typeof result==='string'?finish(result):result.then(finish)
  }
  if (local) s.botReply = (seat,text,online=false) => {
    if (!sidebandOpen() || seat===me() || !s.state.players[seat] || s.state.players[seat].out) return
    const line=chatText(text)
    return checkLine(line,false,()=>{
      if(sidebandOpen() && !s.state.players[seat]?.out) addChat(seat,line,{online:!!online})
    })
  }
  function addChat(seat,text,reply,proof) {
    if (s.messages.length>=CHAT_LIMIT) s.messages.shift()
    s.messages.push({seat,text,...reply,...(proof?.length ? {proof} : {})})
    if (!reply && seat===state().data.state.actor) resetIdle(false)
    emit('chat')
    if (!reply && seat===state().data.state.actor) emit('clock')
  }
  let nextSoloChat=0
  function checkSoloChat() {
    if (local) check(performance.now()>=nextSoloChat,'Send one message every 3 seconds.')
  }
  function chat(input) {
    check(sidebandOpen(),'Chat is available during play')
    const reason = !local && tableChatStatus(s)
    check(!reason, reason)
    const text=chatText(input)
    checkSoloChat()
    return checkLine(text,true,()=>{
      check(sidebandOpen(),'Chat is available during play')
      if (local) {
        // A review may complete after another line. Reserve only when the
        // checked message is about to enter this table's chat.
        checkSoloChat()
        nextSoloChat=performance.now()+3000
      } else {
        connected()
        const other=s.names.map((_,i)=>i).filter(i=>i!==me() && !chatBlocks.blocked(peerKey(s,i)))
        check(other.length>0,'Chat is blocked for the other players')
        const version=chatGuard.version
        return signTableChat(s,text).then(seal=>{
          if(!sidebandOpen() || version!==chatGuard.version)return false
          connected()
          for(const i of other)if(!chatBlocks.blocked(peerKey(s,i)))
            direct(i,{type:'chat',parent:state().proof.hash,seat:me(),text,seal})
          addChat(me(),text)
          return true
        })
      }
      addChat(me(),text)
    })
  }

  async function expireTurn() {
    if (inAuction() || (!local && !s.connected) || s.funded || s.earn || blocked() || !sidebandOpen() || !s.idleSeconds || s.paused || s.busy ||
        state().data.state.actor!==me() || idleRemaining()>0) return false
    const snapshot=state().data.state
    const action=legalActions(snapshot).find(a=>a.type===idleAction[snapshot.phase])
    if (!action) return false
    await s.play(action)
    return true
  }

  async function expireOffer() {
    if (!sidebandOpen() || s.paused || s.busy || blocked() ||
        (!local && (!s.connected || state().data.state.actor!==me())) ||
        state().data.state.phase!=='offer' || offerRemaining()>0) return false
    await s.play({type:'decline'})
    return true
  }

  return {commit,checkAction,checkProposal,receive,clearPause,clearBid,clearDeals,orders}
}

function makeSession(options,callbacks,local,recovery=false) {
  const {escrow,preset,rewards}=options
  check(preset===undefined || (preset==='ipo' && local && !escrow),'The IPO preset requires local practice')
  const preferredPiece=options.piece===undefined ? 0 : options.piece
  check(validPiece(preferredPiece),'Choose a valid game piece')
  let cfg=tableOptions(options)
  const ledger=cfg.earn ? rewards : escrow
  if (cfg.earn) check(!local && !recovery && (cfg.power===false || TEST_NETWORK || nativePower) && rewards?.enroll && rewards?.attest,
    'Free OPLY rewards require a named Home table')
  const s = {
    ...cfg, stakeId:escrow?.stakeId, me:0, local, recovery, preset, tournament:local && options.tournament===true, backupError:'', state:null, names:[], pieces:[preferredPiece], lastAction:null, connected:false, ready:false, connectionLost:false, accepted:[],
    exitVotes:[], responded:[], evidence:null, terms:null, payouts:[], settlementBalances:null, stateHash:null, room:null, error:'',
    deadline:null, busy:false, finished:false, status:local?'Preparing practice':'Waiting for a peer',
    checkedIn:[false,false],checkIn,invite,join,connect,accept,fund,play:input=>play(input),exit,declineExit,dispute,confirmClaim,submit,finalize,claim,cancel,refresh,close,
    export:exportBundle,settle
  }
  let privates=[], publicKeys=[], roster=[], network=ZERO, nonce=random(), meta=null, current=null
  let pc=null, channel=null, closed=false, inQueue=Promise.resolve(), election=null, awaitingRoll=null
  let genesis=null, genesisSent=false, initialPeerSig=null, starting=false, sessionId=null, challenge=null
  let history=[], heartbeat, binding
  let work=null
  if(cfg.earn) s.work=waitingWork(cfg.power===false?0:4*cfg.maxRounds)
  // The same private connection carries table conversation. It never enters
  // action processing, settlement, the AI context or saved transcripts.
  function bindTransport(){
    if(!binding){
      const ids=[certificate(pc.localDescription),certificate(pc.remoteDescription)]
      if(me()===1)ids.reverse()
      binding=sha(canonical({game:challenge,dtls:ids})).then(key=>{challenge=key})
    }
    return binding
  }
  function checkIn(){
    requireConnected()
    check(s.introduction && !current && !s.checkedIn[me()],'Already marked ready')
    send({type:'ready'})
    s.checkedIn[me()]=true
    emit('status')
  }
  async function loadAsset(){
    if(!cfg.funded || cfg.token!==String(cfg.tokenId) || typeof escrow?.token!=='function')return
    const t=await escrow.token(cfg.tokenId)
    check(t?.eligible && Number(t.id)===cfg.tokenId, t?.reason || 'The requested token is unavailable')
    s.asset={id:cfg.tokenId,precision:Number(t.precision),symbol:String(t.symbol||''),issuer:String(t.issuer||'')}
  }
  let poll=null,polling=false
  const waits=new Map()
  const me=()=>s.me
  const other=()=>1-me()
  const emit=event=>{
    if (!closed) callbacks.onChange?.(s,event)
  }
  const inform=(message,event='status')=>{
    s.status=message
    emit(event)
  }
  const fail=err=>{
    s.error=err.message||String(err)
    inform(s.error,'error')
  }
  const ensureOpen=()=>check(!closed && !s.finished,'Table closed')
  const requireConnected=()=>check(s.connected && s.ready && channel?.readyState==='open','Connect and verify both peers first')

  if (recovery) s.restore=async bundle=>{
    const info=await wallet()
    meta=bundle.meta
    if(meta.asset)s.asset=copy(meta.asset)
    sessionId=await termsId(meta.terms)
    const seat=meta.terms.accounts.indexOf(info.account)
    check(seat>=0 && info.network===meta.terms.network && meta.terms.ante===cfg.anteUnits,
      'Choose the account and network that joined this table')
    check(meta.names?.every(n=>typeof n==='string' && !/[<>]/.test(n)),'Invalid roster')
    Object.assign(s,{me:seat,sessionId,names:meta.names,terms:copy(meta.terms),exitVotes:meta.names.map(()=>false)})
    if (bundle.proof) {
      const head=await replay(bundle,sessionId)
      s.legacyBoard=head.data.boardHash===LEGACY_BOARD_HASH
      history=bundle.history.slice(0,-1)
      commit(head,null)
    } else {
      check(bundle.format==='cryptopoly/lobby/v1' && !bundle.history.length,'Invalid lobby backup')
      await initial(meta)
      await importKeys(meta.publicKeys,meta.terms)
    }
    s.pieces=visiblePieces(meta.pieces)
    check(await refresh(),'Wallet table not found on this ledger')
    delete s.restore
  }

  async function wallet(session='') {
    check(ledger && typeof ledger.info==='function','Open this table in Home')
    const info=await ledger.info(session)
    check(CHAIN_ID && info?.sandbox===TEST_NETWORK && typeof info.account==='string' && info.network===CHAIN_ID &&
      info.network!==ZERO, 'Use a signed-in account on the current Home network')
    if (meta) check(info.account===meta.terms.accounts[me()] && info.network===meta.terms.network,
      'Home account or network changed')
    return info
  }

  async function makeSeat() {
    const i=me()
    const name=options.name?.trim() || 'Player '+(i+1)
    check(/^[^<>\x00-\x1f\x7f]{1,32}$/.test(name),'Enter a name of 1 to 32 characters')
    let account=String(i+1)
    if (cfg.funded || cfg.earn) {
      if (cfg.earn) check(s.introduction,'Use an account invitation to earn OPLY')
      const info=await wallet()
      if (cfg.earn) check(info.user===s.introduction.accounts[i] && name==='@'+info.user,
        'The invited account does not match the signed-in account')
      await loadAsset()
      if (i===1) check(network===info.network, 'Different wallet network')
      network=info.network
      account=info.account
    }
    privates[i]=await newSeat()
    roster[i]=participant(privates[i],account,name,preferredPiece)
  }

  async function prepare(resume) {
    const terms=makeTerms(cfg,roster,network,nonce)
    sessionId=await termsId(terms)
    const names=roster.map(p=>p.name)
    if (!local) check(names.every(name=>typeof name==='string' && !/[<>]/.test(name)),'Invalid player name')
    const pieces=assignPieces(roster)
    // An old solo save can have the retired ID in the human seat. Rebuild its
    // exact opening for the full roster and signature checks in startLocal.
    if (resume?.bundle.meta.pieces[0]===RETIRED_PIECE) pieces[0]=RETIRED_PIECE
    meta={terms,...tableRules(cfg),publicKeys:roster.map(p=>p.raw),names,pieces,maxRounds:cfg.maxRounds,token:cfg.token,ante:cfg.ante}
    if (resume ? resume.bundle.meta.liveMarket===true : cfg.openingRoll || cfg.earn) meta.liveMarket=true
    if (cfg.earn) Object.assign(meta,{earn:true,allSeatBits:cfg.allSeatBits,...(cfg.power===false?{power:false}:{})})
    if (s.asset) meta.asset=copy(s.asset)
    if (s.introduction) {
      const intro=copy(s.introduction)
      s.introduction=Object.freeze({...intro,accounts:Object.freeze(intro.accounts),instances:Object.freeze(intro.instances)})
      meta.introduction=copy(intro)
    }
    if (preset) Object.assign(meta,{mode:'practice',preset})
    publicKeys=await importKeys(meta.publicKeys,terms)
    if (!local && !recovery) bindTableChat(s,terms,sessionId,me())
    genesis=await initial(meta)
    // Bind human-facing terms and rules to the transport check as well.
    challenge=await sha(canonical({sessionId,genesis:genesis.proof.hash}))
    Object.assign(s,cfg,{idleSeconds:cfg.idleSeconds??DEFAULT_IDLE_SECONDS,openingRoll:!!cfg.openingRoll,names:[...names],pieces:visiblePieces(pieces),terms:copy(terms),sessionId,accepted:names.map(()=>local),
      exitVotes:names.map(()=>false),responded:names.map(()=>false)})
    if (cfg.earn) work=rewardSession({
      s,callbacks,rewards,terms,rounds:cfg.maxRounds,seat:me(),key:privates[me()].sign,publicKeys,
      send:item=>send({type:'power',item}),onSettle:postCompletion,info:()=>wallet(sessionId),changed:()=>emit('work')
    })
  }

  let soloStore,soloKeys
  function closeSave() {
    soloStore?.close()
    soloStore=soloKeys=null
  }
  function saveFailed() {
    closeSave()
    s.backupError='Practice autosave unavailable. Further moves may be lost on reload.'
    try { callbacks.onSaveError?.(s.backupError) } catch { /* Keep local play available. */ }
  }
  if (local) s.startLocal=async resume=>{
    const names=options.names ?? ['You','Nova','Atlas']
    check(Array.isArray(names) && names.length>=2 && names.length<=4,'Use two to four seats')
    s.autoSave=options.autoSave===true
    if (s.autoSave) {
      try { soloStore=resume?.store ?? await openSolo() } catch { saveFailed() }
    }
    if (soloStore) {
      const seats=await Promise.all(names.map((_,i)=>soloSeat(resume?.seats[i])))
      soloKeys=seats.map(p=>p.secret)
      privates=seats.map(p=>p.seat)
    } else privates=await Promise.all(names.map(()=>newSeat()))
    roster=privates.map((p,i)=>participant(p,String(i+1),names[i],i===0 ? preferredPiece : 0))
    if (resume) nonce=resume.bundle.meta.terms.nonce
    await prepare(resume)
    s.ready=true
    if (resume) {
      const {bundle}=resume
      // Rebuilding the roster checks every seed commitment, public key,
      // piece, account and option. Also test possession of each private key.
      check(canonical(meta)===canonical(bundle.meta),'Saved practice roster differs')
      const head=await replay(bundle,sessionId,{history:true})
      s.legacyBoard=head.data.boardHash===LEGACY_BOARD_HASH
      // A private renewal seed must reproduce the commitment agreed before
      // each rollover, including a pending epoch that has not started yet.
      const renewals=[]
      let index=0
      for(const item of bundle.history) if(item.action?.type==='roll') {
        if(item.reveals[0]?.next) renewals.push({index,values:item.reveals})
        index++
      }
      await Promise.all(privates.map(async(p,i)=>{
        check((soloKeys[i].renewals?.length??0)===renewals.length,'Missing saved dice renewal')
        for(const {index,values} of renewals)
          check((await p.reveal(index)).next===values[i].next,'Saved dice renewal differs')
      }))
      const test=random()
      await Promise.all(privates.map(async(p,i)=>
        checkPing(publicKeys[i],sessionId,test,await signPing(p.sign,sessionId,test))))
      history=bundle.history.slice(0,-1).map(({action,reveals,signatures})=>({action,reveals,signatures}))
      commit(head,null)
      clocks.orders.restore(resume.marketUntil)
      s.status='Practice'
    } else {
      startBotHistory(genesis.data.state)
      await signLocal(genesis,'start')
    }
    delete s.startLocal
  }

  const entry=next=>({action:next.action,reveals:next.reveals,signatures:next.proof.signatures})
  async function signLocal(next,event) {
    next.proof.signatures=await Promise.all(privates.map(p=>signProof(p.sign,next.proof)))
    if (soloStore) {
      try {
        const until=clocks.orders.save(next)
        if (current) {
          await soloStore.append(next.proof,entry(next),soloKeys,current.proof.hash,s.tournament,until)
        } else {
          const opening={format:'cryptopoly/v1',meta,history:[entry(next)],proof:next.proof}
          await soloStore.write(opening,soloKeys,undefined,s.tournament,until)
        }
        if (next.proof.final) closeSave()
      } catch { saveFailed() }
    }
    commit(next,event)
  }

  function payoutView(balances,units) {
    s.settlementBalances=[...balances]
    s.payoutUnits=units ? [...units] : !cfg.earn ? calculatePayouts(meta.terms.ante,balances)
      : s.shortGame || s.work?.status==='ineligible' ? balances.map(()=>'0') : rankedPayouts(balances)
    s.payouts=s.payoutUnits.map(value=>Number(value)/(cfg.earn ? 100 : s.asset ? 10**s.asset.precision : cfg.funded && cfg.token==='PSI' ? 10000 : 1))
  }

  function commit(next,event) {
    const actor=current?.data.state.actor
    current=next
    const p=next.proof
    history.push(entry(next))
    s.evidence=copy(p)
    s.state=copy(next.data.state)
    copyPrices(next.data.state,s.state)
    if (local) copyBotHistory(next.data.state,s.state)
    s.lastAction=copy(next.action)
    s.stateHash=p.hash
    s.finished=p.final
    clocks.commit()
    payoutView(p.balances)
    s.busy=false
    s.error=''
    election=null
    awaitingRoll=null
    s.exitVotes.fill(p.final)
    if (p.final) { s.deadline=null; s.social?.stop() }
    work?.commit(next,actor)
    if (event) {
      persist()
      inform(p.final?'Exit signed by every player':local?'Practice':'Both signatures verified',event)
    }
  }
  function exportBundle() {
    check(meta,'No table yet')
    if (!current) return copy({format:'cryptopoly/lobby/v1',meta,history:[],proof:null})
    const completion=work?.certificate()
    return copy({format:'cryptopoly/v1',meta,history,proof:current.proof,...(completion ? {completion} : {})})
  }
  function persist() {
    if (!cfg.funded) return
    try {
      const key=PREFIX+sessionId
      const old=JSON.parse(localStorage.getItem(key))
      if ((old?.bundle?.proof?.sequence??-1)>(current?.proof.sequence??-1)) return
      localStorage.setItem(key,JSON.stringify({session:sessionId,savedAt:Date.now(),bundle:exportBundle()}))
      s.backupError=''
    } catch { s.backupError='Automatic backup unavailable. Save your proof before leaving.' }
  }

  function send(payload) {
    check(channel?.readyState==='open' && !closed,'WebRTC channel is not open')
    channel.send(JSON.stringify({ ...payload, table:challenge }))
  }
  function disconnected(reason) {
    clocks.clearBid()
    clocks.clearDeals()
    clearInterval(heartbeat)
    s.social?.stop()
    s.connected=false
    s.ready=false
    s.connectionLost=true
    if (work && !work.certificate()) work.stop(reason,false)
    for (const resolve of waits.values()) resolve(null,new Error(reason))
    inform(reason)
  }
  function attach(dc) {
    check(!channel && dc.label==='cryptopoly/v1' && dc.ordered,'Unexpected WebRTC channel')
    channel=dc
    dc.onmessage=({data})=>{
      inQueue=inQueue.then(async()=>{
        check(typeof data==='string' && data.length<32000,'Invalid peer message')
        const m=JSON.parse(data)
        await bindTransport()
        check(challenge && m.table===challenge,'The peer has different terms')
        if (m.type==='ping' && hex32(m.nonce)) {
          const sig=await signPing(privates[me()].sign,challenge,m.nonce)
          send({type:'pong',nonce:m.nonce,sig})
        } else if (m.type==='pong' && hex32(m.nonce)) {
          if (!waits.has(m.nonce)) return
          await checkPing(publicKeys[other()],challenge,m.nonce,m.sig)
          waits.get(m.nonce)?.(true)
        } else {
          check(s.ready,'Peer sent data before connectivity check')
          if(m.type==='social') { clocks.receive(other(),m); return }
          // Work messages may arrive after the final exit. Expensive checks
          // and worker callbacks must never block signatures or gameplay.
          if(m.type==='power' && work) {
            work.receive(other(),m.item)
            return
          }
          await receive(m)
        }
      }).catch(fail)
    }
    dc.onopen=async()=>{
      try {
        await bindTransport()
        await ping()
        if (closed || dc.readyState!=='open') return
        s.connectionLost=false
        s.connected=s.ready=true
        s.social=callbacks.createSocial?.(pc,s,item=>{
          requireConnected()
          check(!s.finished && channel.bufferedAmount<65536,'Please wait before sending another message')
          send({type:'social',item})
        })
        heartbeat=setInterval(()=>{
          if(closed || !s.ready || current) { clearInterval(heartbeat); return }
          if(!s.busy && !waits.size) ping().catch(fail)
        },12000)
        inform('WebRTC verified. Review the table terms.','ready')
      } catch (e) { fail(e) }
    }
    dc.onclose=()=>disconnected('Peer disconnected')
    dc.onerror=()=>disconnected('WebRTC channel failed')
  }
  async function ping() {
    const id=random()
    try {
      send({type:'ping',nonce:id})
      await waitFor(waits,id,8000)
    } catch (err) {
      if (!closed && !s.connectionLost) disconnected('Peer did not confirm the connection')
      throw err
    }
  }
  function openConnection() {
    check(typeof RTCPeerConnection==='function','WebRTC requires a compatible browser on localhost or HTTPS')
    check(!pc,'Start a new table to exchange another invitation')
    pc=new RTCPeerConnection({iceServers:s.iceServers||options.iceServers||[]})
    pc.onconnectionstatechange=()=>{
      if (['failed','closed'].includes(pc.connectionState)) disconnected('WebRTC connection failed')
      else if (pc.connectionState==='disconnected' && !current && s.ready && !s.accepted.some(Boolean))
        disconnected('Connection lost before the ante')
    }
  }
  async function invite() {
    check(!local && !recovery,'Start a new table to invite someone')
    ensureOpen()
    await makeSeat()
    openConnection()
    // Reserve one transceiver without touching the microphone. An explicit
    // Join voice action supplies a track only after both seats opt in.
    if(callbacks.createSocial) pc.addTransceiver?.('audio',{direction:'sendrecv'})
    attach(pc.createDataChannel('cryptopoly/v1',{ordered:true}))
    await pc.setLocalDescription(await pc.createOffer())
    const description=await gather(pc)
    inform(s.introduction?'Offering a private WebRTC connection.':'Share the invite, then paste the answer.')
    return pack({description,cfg,network,nonce,seat:roster[0]})
  }
  async function join(text) {
    check(!local && !recovery,'Start a new table to join someone')
    ensureOpen()
    const offer=unpack(text,'offer')
    check(cfg.funded===offer.cfg?.funded && !!cfg.earn===!!offer.cfg?.earn && (cfg.power===false)===(offer.cfg?.power===false),
      'The invitation and table must use the same practice or wallet mode')
    const requireOrder=cfg.openingRoll
    cfg=tableOptions({...offer.cfg,escrow})
    check(!requireOrder || cfg.openingRoll,'Ask the host to create a new table with opening rolls')
    check(canonical(cfg)===canonical(offer.cfg),'Mismatched table settings')
    s.me=1
    nonce=offer.nonce
    network=offer.network
    check(cfg.funded || cfg.earn || network===ZERO,'Invalid practice network')
    if (cfg.earn) s.work.total=cfg.power===false?0:4*cfg.maxRounds
    roster[0]=offer.seat
    await makeSeat()
    await prepare()
    openConnection()
    pc.ondatachannel=e=>attach(e.channel)
    await pc.setRemoteDescription(offer.description)
    if(callbacks.createSocial){
      const audio=pc.getTransceivers().find(x=>x.receiver.track.kind==='audio')
      if(audio)audio.direction='sendrecv'
    }
    await pc.setLocalDescription(await pc.createAnswer())
    const description=await gather(pc)
    inform(s.introduction?'Verifying the host connection.':'Send the answer to the host.')
    return pack({description,seat:roster[1],nonce})
  }
  async function connect(text) {
    check(!local && me()===0 && pc?.signalingState==='have-local-offer','Create an invitation first')
    const response=unpack(text,'answer')
    check(response.nonce===nonce,'This answer is for a different invite')
    roster[1]=response.seat
    await prepare()
    inform('Checking the WebRTC data channel…')
    await pc.setRemoteDescription(response.description)
  }

  async function accept() {
    check(!cfg.funded,'Use the PsiDE funding action')
    return acceptInternal()
  }
  async function fund() {
    check(cfg.funded,'Practice has no wallet')
    return acceptInternal()
  }
  async function acceptInternal() {
    ensureOpen()
    requireConnected()
    if(s.introduction)check(s.checkedIn.every(Boolean),'Wait for both players to mark ready')
    check(!s.accepted[me()] && !current && !s.busy,'Seat already accepted or pending')
    s.busy=true
    try {
      await ping()
      requireConnected()
      if (cfg.funded || cfg.earn) {
        const {room}=await wallet(sessionId)
        if (room) {
          checkRoom(room)
          check(room.status==='lobby' || room.status==='active','The lobby has closed')
        }
        requireConnected()
        if (!mask(room?.joined||0,me())) {
          if (cfg.earn) await rewards.enroll(copy(meta.terms),cfg.maxRounds+(cfg.power===false?128:0))
          else {
            persist()
            await escrow.join(copy(meta.terms))
          }
        }
        await refresh()
        check(s.accepted[me()],'Ledger has not confirmed this seat. Refresh before retrying.')
      } else s.accepted[me()]=true
      send({type:'accept'})
    } finally { s.busy=false }
    inform('Waiting for both seats to sign')
    await startIfReady()
  }
  async function startIfReady() {
    if (starting || current || !s.accepted.every(Boolean) || !s.connected) return
    if ((cfg.funded || cfg.earn) && s.room?.status!=='active') return
    starting=true
    try {
      const p=genesis.proof
      if (!genesisSent) {
        p.signatures[me()]=await signProof(privates[me()].sign,p)
        send({type:'genesis',sig:p.signatures[me()]})
        genesisSent=true
      }
      if (initialPeerSig) {
        await checkSignature(publicKeys[other()],p,initialPeerSig)
        p.signatures[other()]=initialPeerSig
        commit(genesis,'start')
      }
    } finally { starting=false }
  }

  let pending=null
  const clocks=tableControls(s,{emit,send,direct:(_,m)=>send(m),fail,connected:requireConnected,
    propose:play,
    signIntent:(proof,a)=>signMarket(privates[me()].sign,proof,a),
    verifyIntent:(i,proof,a,sig)=>checkMarket(publicKeys[i],proof,a,sig),
    state:()=>current, closed:()=>closed,
    blocked:()=>!!(pending || awaitingRoll || election || signingExit)})
  function canMove() {
    ensureOpen()
    check(!s.paused,'Resume play first')
    check(!recovery && current && !s.busy && !s.deadline && !pending && !awaitingRoll && !election && !signingExit,
      'Wait for the pending move or complete settlement')
  }
  async function play(input,consent) {
    if(consent===undefined){
      if(marketMove(input))return clocks.orders.legacy(input)
      if(clocks.orders.pendingMove())await clocks.orders.wait()
    }
    canMove()
    const action=copy(input)
    check(action && action.type!=='exit' && !Object.hasOwn(action,'dice'),'The table generates its own dice')
    clocks.checkAction(action)
    const isRoll=action.type==='roll'
    if (isRoll) check(Object.keys(action).length===1 && ['order','roll'].includes(current.data.state.phase),'Cannot roll now')
    if (!local) {
      requireConnected()
      check(current.data.state.actor===me(),'Wait for your turn')
    }
    const parent=current.proof.hash
    s.busy=true
    try {
      const reveals=[]
      if (isRoll) {
        if (local) reveals.push(...await Promise.all(privates.map(p=>p.reveal(current.data.rolls))))
        else {
          reveals[me()]=await privates[me()].reveal(current.data.rolls)
          send({type:'roll',parent,value:reveals[me()]})
          reveals[other()]=await waitFor(waits,'roll')
        }
      }
      const next=await advance(current,action,reveals)
      if (local) {
        await signLocal(next,'move')
      } else {
        // Never sign a competing successor if the acknowledgement is lost.
        pending=next
        const sig=await signProof(privates[me()].sign,next.proof)
        next.proof.signatures[me()]=sig
        send({type:'propose',parent,action:next.action,sig,...(consent?{consent}:{})})
        await waitFor(waits,'ack')
      }
      return s.lastAction
    } finally { s.busy=false }
  }

  async function receive(m) {
    const i=other()
    if (m.type==='ready' && s.introduction && !current) {
      if (!s.checkedIn[i]) { s.checkedIn[i]=true;emit('status') }
      return
    }
    if (m.type==='accept') {
      if(s.introduction)check(s.checkedIn.every(Boolean),'Missing ready check')
      if (current) return
      if (cfg.funded || cfg.earn) await refresh()
      else s.accepted[i]=true
      emit('status')
      await startIfReady()
      return
    }
    if (m.type==='genesis') {
      if (current) return
      await checkSignature(publicKeys[i],genesis.proof,m.sig)
      initialPeerSig=m.sig
      await startIfReady()
      return
    }
    check(current,'Wait for all seats to sign')
    if ((cfg.funded && m.type==='dispute') || ((cfg.funded || cfg.earn) && m.type==='settled')) {
      // The other seat can be on a stale checkpoint. Consult the ledger
      // before deciding whether there is a newer proof to submit.
      await refresh()
      return
    }
    if (s.finished) return
    const p=current.proof
    if (await clocks.receive(i,m)) return
    if (['exit','continue'].includes(m.type) && m.parent!==p.hash) return // A move crossed an exit request.
    check(m.parent===p.hash,'Stale game state')
    if (m.type==='dispute') {
      if (cfg.earn) return
      openDispute(i)
      return
    }
    if (m.type==='continue') {
      if (!signingExit && !s.exitVotes[i]) {
        s.exitVotes.fill(false)
        inform('The other player chose to keep playing')
      }
      return
    }
    if (m.type==='exit') {
      if (pending || awaitingRoll || s.busy) return
      s.exitVotes[i]=true
      inform('The other player requested an exit','exit-request')
      await tryExit()
      return
    }
    if (m.type==='final') {
      check(s.exitVotes.every(Boolean),'Exit requires local consent')
      await tryExit()
      check(election,'Missing exit vote')
      await checkSignature(publicKeys[i],election.proof,m.sig)
      election.proof.signatures[i]=m.sig
      commit(election,'exit')
      if (cfg.funded && me()===0) await settle()
      return
    }
    if (m.type==='reveal') {
      check(waits.has('roll') && current.data.state.actor===me(),'Unexpected dice response')
      await checkReveal(current.data.heads[i],m.value,current.data.rolls)
      waits.get('roll')(m.value)
      return
    }
    if (m.type==='ack') {
      check(pending && !election,'Unexpected signature')
      await checkSignature(publicKeys[i],pending.proof,m.sig)
      pending.proof.signatures[i]=m.sig
      const next=pending
      pending=null
      commit(next,'move')
      waits.get('ack')?.(true)
      return
    }
    check(!s.paused && !s.deadline && !s.busy && !pending && !election && current.data.state.actor===i,'Unexpected peer move')
    if (m.type==='roll') {
      check(['order','roll'].includes(current.data.state.phase) && !awaitingRoll,'Unexpected roll')
      awaitingRoll=[]
      try {
        await checkReveal(current.data.heads[i],m.value,current.data.rolls)
        const value=await privates[me()].reveal(current.data.rolls)
        awaitingRoll[me()]=value
        awaitingRoll[i]=m.value
        send({type:'reveal',parent:p.hash,value})
      } catch (e) {
        awaitingRoll=null
        throw e
      }
      return
    }
    check(m.type==='propose' && m.action?.type!=='exit' && (m.action?.type==='roll')===!!awaitingRoll,
      'Unexpected proposal')
    s.busy=true
    try {
      await clocks.checkProposal(m.action,m.consent)
      const next=await advance(current,m.action,awaitingRoll||[])
      check(canonical(next.action)===canonical(m.action),'Incorrect roll')
      await checkSignature(publicKeys[i],next.proof,m.sig)
      next.proof.signatures[i]=m.sig
      const sig=await signProof(privates[me()].sign,next.proof)
      next.proof.signatures[me()]=sig
      // Retain the proof even if the peer disappears during acknowledgement.
      try { send({type:'ack',parent:p.hash,sig}) }
      finally { commit(next,'move') }
    } finally { s.busy=false }
  }

  async function exit() {
    ensureOpen()
    check(!recovery && current && !s.busy && !pending && !awaitingRoll,'Wait for the current signature')
    if (local) {
      s.busy=true
      try {
        const next=await advance(current,{type:'exit'})
        await signLocal(next,'exit')
      } finally { s.busy=false }
      return
    }
    requireConnected()
    s.exitVotes[me()]=true
    send({type:'exit',parent:current.proof.hash})
    inform('Waiting for exit consent','exit-request')
    await tryExit()
  }
  async function declineExit() {
    ensureOpen()
    requireConnected()
    check(s.exitVotes[other()] && !s.exitVotes[me()] && !signingExit && !s.deadline,'No pending request')
    send({type:'continue',parent:current.proof.hash})
    s.exitVotes.fill(false)
    inform('Exit declined')
  }
  let signingExit=null
  async function tryExit() {
    if (!s.exitVotes.every(Boolean) || !current || s.finished) return
    if (signingExit) return signingExit
    signingExit=(async()=>{
      election=await advance(current,{type:'exit'})
      const sig=await signProof(privates[me()].sign,election.proof)
      election.proof.signatures[me()]=sig
      send({type:'final',parent:current.proof.hash,sig})
    })()
    return signingExit
  }

  function checkRoom(room) {
    const t=meta.terms
    check(room.session===sessionId && String(room.ante)===t.ante && room.token===t.token &&
      canonical(room.accounts)===canonical(t.accounts),'Escrow terms differ from the table')
    for (const k of ['keys','commitments','nonce']) if (k in room)
      check(canonical(room[k])===canonical(t[k]),'Escrow identity differs from the table')
    if (cfg.earn) check(room.rounds===cfg.maxRounds && room.power===(cfg.power!==false),'The OPLY schedule changed')
  }
  let pendingPoll=null
  async function refresh(quiet=false) {
    check((cfg.funded || cfg.earn) && sessionId,'No wallet table selected')
    const {room,now,stakeConfirmations}=await wallet(sessionId)
    if (closed) return null
    if (!room && s.stakeId && Number.isInteger(stakeConfirmations)) {
      // A public deposit can only start play after every seat has
      // confirmed these exact terms and the service creates the room.
      if (s.room) return s.room
      s.accepted=s.names.map((_,i)=>!!(stakeConfirmations & (1<<i)))
      if (!pendingPoll && typeof window!=='undefined') pendingPoll=setInterval(async()=>{
        if (polling || closed || s.busy) return
        polling=true
        try { await refresh(true) } catch(e) { clearInterval(pendingPoll);pendingPoll=null;fail(e) } finally { polling=false }
      },3000)
      if (!quiet) emit('status')
      return null
    }
    if (!room) return null
    clearInterval(pendingPoll)
    checkRoom(room)
    work?.clock(room,now)
    if (cfg.earn && !['lobby','active'].includes(room.status)) checkRankedDelivery(current,room,work.short())
    if (quiet===true && canonical(room)===canonical(s.room)) return room
    const keepDeadline=s.room?.deadline===room.deadline && s.room?.status===room.status
    s.room=room
    if(['disputed','cancelled','settled'].includes(room.status)){
      clocks.clearPause()
      clocks.clearDeals()
      s.social?.stop()
    }
    s.accepted=s.names.map((_,i)=>mask(room.joined,i))
    s.responded=s.names.map((_,i)=>mask(room.responded,i))
    if (!keepDeadline && !cfg.earn) s.deadline=['disputed','lobby'].includes(room.status) ? Date.now()+1000*(room.deadline-now) : null
    if (['settled','cancelled'].includes(room.status)) {
      clearInterval(poll)
      poll=null
      s.finished=true
      payoutView(room.balances,room.payouts)
      if (cfg.earn) {
        Object.assign(s.work,{status:'settled',error:''})
        emit('work')
      }
    } else if (!current || (room.status==='disputed' && room.sequence>=current.proof.sequence)) {
      // A backup can be older than an opponent's checkpoint. Keep the board
      // and export tied to our actual history, but quote the ledger balances.
      payoutView(room.balances)
    }
    if (!closed && !poll && typeof window!=='undefined' && !['settled','cancelled'].includes(room.status)) {
      poll=setInterval(async()=>{
        if (polling || closed || s.busy) return
        polling=true
        try { await refresh(true) } catch(e) { fail(e) } finally { polling=false }
      },cfg.funded ? 5000 : 20000)
    }
    if (!recovery && !current && room.status==='active') await startIfReady()
    else inform((cfg.earn?'Free game ':'Escrow ')+room.status,room.status==='disputed'?'dispute':'status')
    return room
  }

  async function postCompletion() {
    const c=work.certificate()
    check(c,'Wait for both completion signatures')
    const room=await refresh()
    if (room?.status!=='settled') {
      check(room?.status==='active','The free game is not active')
      await rewards.attest(c)
      await refresh()
    }
    check(s.room?.status==='settled','Refresh after the ledger confirms completion')
    if (s.connected) send({type:'settled'})
  }
  async function settle() {
    if (cfg.earn && work) return work.settle()
    check(cfg.funded && current?.proof.final,'Collect all exit signatures first')
    const room=await refresh()
    if (room?.status!=='settled') {
      check(room && ['active','disputed'].includes(room.status),'Escrow is not active')
      await escrow.submit(copy(current.proof))
      await refresh()
    }
    if (s.connected && s.room?.status==='settled') send({type:'settled'})
  }
  function openDispute(i,newer=false) {
    clocks.clearPause()
    clocks.clearDeals()
    work?.stop('Only a completed game earns OPLY')
    if (s.deadline && Date.now()>=s.deadline) throw new Error('The response window has ended')
    if (!s.deadline || newer) s.deadline=Date.now()+TIMEOUT
    if (newer) s.responded.fill(false)
    s.responded[i]=true
    inform('Five-minute response window','dispute')
  }

  async function confirmClaim(id,sequence,hash) {
    check(!closed && !s.finished && cfg.funded && id===sessionId,'Select the current paid table')
    const room=await refresh()
    check(room?.status==='disputed' && room.sequence===sequence && room.hash===hash,
      'The claim changed. Review the current balances and confirm again.')
    check(!s.responded[me()],'You already confirmed this claim.')
    // Use the checkpoint the player actually reviewed. The action checks
    // it again atomically in case another proof arrived after refresh.
    try { await escrow.confirm(id,sequence,hash) }
    finally { await refresh() }
    if (s.connected) send({type:'dispute',parent:hash})
  }
  async function dispute() {
    ensureOpen()
    check(!cfg.earn,'Only completed matches can earn OPLY')
    if (cfg.funded) {
      const room=await refresh()
      check(room && ['active','disputed'].includes(room.status),'Escrow is not active')
      if (current && (room.status==='active' || current.proof.sequence>room.sequence))
        await escrow.submit(copy(current.proof))
      else if (room.status==='active') await escrow.respond(sessionId)
      else throw Error('Review the current claim before confirming it.')
      await refresh()
    } else {
      check(current,'Wait for a signed round')
      openDispute(me())
    }
    if (current && s.connected) send({type:'dispute',parent:current.proof.hash})
  }

  async function submit(bundle) {
    ensureOpen()
    check(sessionId,'No table selected')
    check(!cfg.earn,'Free matches use the live signatures from each enrolled player')
    const candidate=copy(bundle)
    check(candidate?.meta?.preset===preset && (!preset || local),'The practice preset differs from this table')
    const next=await replay(candidate,sessionId)
    check(candidate.meta.maxRounds===meta.maxRounds && canonical(tableRules(candidate.meta))===canonical(tableRules(meta)),
      'The table rules differ')
    check(canonical(candidate.meta.pieces)===canonical(meta.pieces),'The game pieces differ from this table')
    check(!current || next.proof.sequence>=current.proof.sequence,'Stale evidence')
    check(next.proof.sequence!==current?.proof.sequence || next.proof.hash===current.proof.hash,'Conflicting evidence')
    if (cfg.funded) {
      const room=await refresh()
      check(room && ['active','disputed'].includes(room.status),'Escrow is not active')
      check(next.proof.sequence>room.sequence || room.status==='active','Submit a newer signed round')
      await escrow.submit(copy(next.proof))
    } else {
      check(!current || next.proof.sequence>current.proof.sequence,'Submit a newer signed round')
      check(!s.deadline || Date.now()<s.deadline,'The response window has ended')
      if (!next.proof.final) openDispute(me(),true)
    }
    history=candidate.history.slice(0,-1)
    commit(next,next.proof.final?'exit':'dispute')
    if (cfg.funded) await refresh()
  }

  async function finalize() {
    check(!cfg.earn,'A timed-out game does not earn OPLY')
    if (cfg.funded) {
      const room=await refresh()
      check(room?.status==='disputed','No open dispute')
      await escrow.finalize(sessionId)
      await refresh()
      if (s.connected) send({type:'settled'})
    } else {
      check(s.deadline && Date.now()>=s.deadline,'Five minutes have not elapsed')
      payoutView(current.proof.balances,calculatePayouts(meta.terms.ante,current.proof.balances,s.responded))
      s.finished=true
      s.deadline=null
      inform('Response period closed','exit')
    }
  }
  async function claim() {
    check(!cfg.earn,'OPLY payouts are delivered directly to OPLY inboxes')
    const room=await refresh()
    check(['settled','cancelled'].includes(room?.status) && !mask(room.claimed,me()),'No unclaimed payout')
    await ledger.claim(sessionId)
    await refresh()
  }
  async function cancel() {
    check(cfg.funded,'Free games have no refundable ante')
    const room=await refresh()
    check(room?.status==='lobby','No unfilled lobby')
    await escrow.cancel(sessionId)
    await refresh()
  }
  function close() {
    clearInterval(pendingPoll)
    closed=true
    closeSave()
    clearInterval(poll)
    work?.stop('Table closed')
    disconnected('Closed')
    channel?.close()
    pc?.close()
  }
  return s
}
