import { CHAIN_ID, TEST_NETWORK, NATIVE_POWER } from './network.js'
import { validateOrder, quoteOrder, marketBotOrder, offerSeats, purchaseRequest, auctionCost } from './engine.js'
import { ipoCost } from './relay.js'
import { createAuction } from './auction.js'
// One authoritative rules engine, whether all seats are local or held by
// independent WebRTC peers. The UI only sees states signed by every seat.
import {
  check, random, newSeat, soloSeat, termsId, importKeys, canonical, sha, hex, hex32, checkReveal, validPiece,
  initial, advance, signProof, checkSignature, signPing, checkPing, replay, calculatePayouts,
  signCompletion, checkCompletion, LEGACY_BOARD_HASH, orderDigest, orderList, signList, checkList, signOpening, checkOpening,
  TRADE_INTERVAL, RANKED_BITS
} from './receipts.js'
export { verifyProof, verifyMarketFault, calculatePayouts, termsId } from './receipts.js'

const ZERO = '0'.repeat(64)
const TIMEOUT = 300000
const PREFIX='cryptopoly/v1/'
const copy = x => structuredClone(x)
const nativePower=!TEST_NETWORK && NATIVE_POWER===true
const participant = (person, account, name, piece) => ({
  account, name, piece, raw:person.raw, key:person.key, commitment:person.commitment
})
const mask = (bits, i) => !!(bits & (1<<i))

// Seat order decides conflicts. The host picks first, then every duplicate
// takes the lowest remaining ID. A bot always requests the lowest ID.
export function assignPieces(roster) {
  const available=[0,1,2,3,4,5,6]
  return roster.map(({piece})=>{
    check(validPiece(piece),'Invalid game piece in invitation')
    const index=available.indexOf(piece)
    return available.splice(index<0 ? 0 : index,1)[0]
  })
}

export function tableOptions(options) {
  const maxRounds = options.maxRounds ?? 12
  check(Number.isInteger(maxRounds) && maxRounds>0 && maxRounds<=32,'Use 1 to 32 rounds')
  check(options.marketMode===undefined || typeof options.marketMode==='boolean','Invalid market setting')
  if (options.marketMode) check(!options.escrow && !options.funded && !options.earn && !options.rewards,
    'Market tables use practice credits only')
  if (options.earn===true) {
    check(!options.escrow && (options.token??'OPLY')==='OPLY' && (options.tokenId??0)===0 &&
      Number(options.ante??100000)===100000,'Rewards require a free OPLY table')
    check(options.allSeatBits===undefined || options.allSeatBits===RANKED_BITS,'Incompatible ranked proof schedule')
    return {token:'OPLY',tokenId:0,ante:100000,anteUnits:'100000',maxRounds,funded:false,earn:true,allSeatBits:RANKED_BITS}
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
  if (options.marketVersion!==undefined)
    check(options.marketMode && options.marketVersion===2,'Incompatible market version')
  return {token,tokenId,ante,anteUnits,maxRounds,funded,...(options.marketMode ? {marketMode:true,marketVersion:2} : {})}
}

function makeTerms(cfg, roster, network, nonce) {
  return {network,accounts:roster.map(p=>p.account),token:cfg.tokenId,ante:cfg.anteUnits,
    keys:roster.map(p=>p.key),commitments:roster.map(p=>p.commitment),nonce,...(cfg.marketMode ? {marketMode:true} : {})}
}

// Never compare timestamps from different computers. Every signer starts its
// own clock when a fill commits and checks it again immediately before signing
// another fill for that seat. No delay applies to rolls, passes or failed lots.
export function tradeGate(s,head) {
  const until=[]
  const remaining=(seat=s.me)=>Math.max(0,Math.ceil((until[seat]??0)-performance.now()))
  Object.defineProperty(s,'tradeRemaining',{value:remaining})
  const waitForSeats=seats=>Math.max(0,...seats.map(i=>remaining(i)))
  function actionDelay(state,action) {
    if (action?.type==='accept') return waitForSeats(offerSeats(state))
    if (action?.type==='sell' && !state.marketMode && state.tiles[action.id]?.shares)
      return remaining(state.actor)
    return 0
  }
  if (s.local) s.botMove=action=>{
    const state=head()?.data.state
    if (!state || state.actor===s.me) return action
    if (action?.type==='accept' && actionDelay(state,action)) return {type:'decline'}
    if (action?.type==='bid' && state.auction?.kind==='ipo' &&
      waitForSeats([state.actor,state.auction.seller])) return {type:'pass'}
    if (actionDelay(state,action) || (action?.type==='ipo' && remaining(state.actor)) ||
      (['offer','buyAsset','buyShares','sellShares'].includes(action?.type) &&
        waitForSeats(offerSeats(state,{...action,from:state.actor})))) {
      return {type:state.phase==='roll'?'roll':state.phase==='buy'?'auction':'end'}
    }
    return action
  }
  function localAction(action) {
    const state=head().data.state
    if (state.actor===s.me)
      check(!actionDelay(state,action),'Wait five seconds between share trades')
  }
  async function beforeSign(next) {
    if (!next.traded?.length) return
    const previous=head()
    // An auction can close on another person's pass. In that case, and for
    // ordinary transport skew, let the remaining interval elapse automatically.
    let ms
    while ((ms=waitForSeats(next.traded))>0) {
      await new Promise(done=>setTimeout(done,ms))
      check(head()===previous && !s.finished && !s.deadline && (s.local || s.connected),
        'Table changed before trade approval')
    }
  }
  function commit(next) {
    const now=performance.now()
    for (const i of next.traded||[]) until[i]=now+TRADE_INTERVAL
  }
  // Only a private IndexedDB save crosses browser time origins. Never put
  // this local estimate in the public proof or accept it from another seat.
  function save(next) {
    const now=Date.now()
    return next.data.state.players.map((_,i)=>now+(next.traded?.includes(i)?TRADE_INTERVAL:remaining(i)))
  }
  function restore(next,deadlines) {
    const now=performance.now(), wall=Date.now()
    next.lastTrades?.forEach((sequence,i)=>{
      if (!sequence) return
      const time=deadlines?.[i]
      const left=Number.isSafeInteger(time) ? Math.min(TRADE_INTERVAL,Math.max(0,time-wall)) : TRADE_INTERVAL
      until[i]=now+left
    })
  }
  return {commit,localAction,beforeSign,save,restore}
}

// Bids use the same authenticated, ordered peer channels as the signed game.
// Each connection supplies its seat index. A bidder never chooses that index.
// Only the auction service receives the capability to propose a final vector.
export function auctionChannel(s,head,broadcast,play,notify) {
  const capability={}
  const early=[]
  let bids=[]
  let stopped=false
  const service=createAuction({
    s, head,
    send(item) {
      const record=head(), opening=record?.auctionOpening
      check(!stopped && opening && item.type==='auctionBid' && item.auction===opening.hash,
        'This auction has closed')
      broadcast({...item,session:record.proof.session,openingSequence:opening.sequence})
    },
    submit:action=>play(action,capability),
    change:()=>{
      bids=s.auction?.eligible.slice() ?? []
      notify('bids')
    }
  })
  function receive(i,m) {
    const record=head()
    if (stopped || !record || m.session!==record.proof.session || !hex32(m.auction) ||
      !Number.isSafeInteger(m.openingSequence)) return
    const item={type:m.type,auction:m.auction,amount:m.amount,final:m.final}
    const opening=record.auctionOpening
    if (opening?.hash===m.auction && opening.sequence===m.openingSequence) {
      service.receive(i,item)
    } else if (!opening && m.openingSequence===record.proof.sequence+1) {
      // A bid on one direct link can precede the last opening signature
      // on a different link. Retain only one bounded successor window.
      check(early.length<64,'Too many bids before auction confirmation')
      early.push({i,item})
    }
  }
  function commit(next,previous) {
    if (stopped) return
    if (next.proof.final) { close();return }
    service.commit(next,previous)
    bids=s.auction?.eligible.slice() ?? []
    for (const {i,item} of early.splice(0))
      if (item.auction===next.auctionOpening?.hash) service.receive(i,item)
  }
  function authorize(action,source) {
    if (action?.type!=='award') return
    check(source===capability && validate(action),'Wait for all auction bids')
  }
  function validate(action) {
    return !stopped && !!head()?.auctionOpening && service.validate(action)===true
  }
  function close() {
    if (stopped) return
    stopped=true
    early.length=0
    service.close()
  }
  return {commit,receive,authorize,validate,close,bid:seat=>bids[seat] || 0}
}

// A submitted order stays on its author's device until the actor calls the batch.
// Each direct channel delivers one commitment, including for a pass. Never
// infer a pass from silence or process orders in network arrival order.
export function orderBook(s,head,privateKey,notify,stopPlay,start,request,disconnect) {
  let draft=null, pending=false, timer, intent, windowTimer, retry, confirmationTimer
  Object.defineProperties(s,{
    queuedOrder:{get:()=>draft},
    // A sealed pass for another player's trade must not lock the trade UI.
    orderPending:{get:()=>!!intent}
  })
  function reject(error) {
    intent?.reject(error)
    clearInterval(retry)
    if (!pending) clear()
  }
  function awaitList() {
    if (s.local || confirmationTimer) return
    confirmationTimer=setTimeout(()=>{
      // No unanimous list, hence no reveal obligation. Stop the incomplete
      // exchange and retain the last agreed checkpoint without any penalty.
      const reason='Market confirmation timed out. Keep the last signed state. No seat forfeits.'
      intent?.reject(Error(reason))
      clear()
      disconnect(reason)
    },30000)
  }
  // The active player serializes proposals against the current signed head.
  // An off-turn request says only that a batch is wanted. If a normal move
  // crossed the request, ask again against the new head with the same limit.
  function schedule(parent) {
    const current=head()
    if (!current?.data.marketMode || current.proof.hash!==parent || pending || windowTimer ||
      s.busy || s.finished || s.deadline || current.data.state.phase==='over' ||
      (!s.local && current.data.state.actor!==s.me)) return
    if (s.local) {
      void start().catch(reject)
      return
    }
    s.busy=true
    windowTimer=setTimeout(()=>{
      windowTimer=undefined
      s.busy=false
      if (head()===current && !s.finished && s.connected && !pending) void start().catch(reject)
    },100)
  }
  function ask() {
    if (!intent) return
    const current=head()
    // Once every seat has signed, a missing reveal gets the full grace
    // period even if that peer's channel has temporarily gone away.
    if (pending && s.revealDeadline) return
    if (!current || s.finished || s.deadline || current.data.state.phase==='over' || (!s.local && !s.connected))
      return reject(Error('The table closed before your order could be signed'))
    if (pending || s.busy) return
    if (s.tradeRemaining?.()) return reject(Error('Wait five seconds between share trades'))
    awaitList()
    const parent=current.proof.hash
    if (s.local || current.data.state.actor===s.me) schedule(parent)
    else {
      try { request(current.data.state.actor,{type:'orderRequest',parent}) }
      catch(e) { reject(e) }
    }
  }
  s.submitOrder=async order=>{
    const state=head()?.data.state
    check(state?.marketMode && state.phase!=='over' && !s.finished && !s.deadline &&
      (s.local || s.connected) && !intent,'Wait for this market trade to finish')
    validateOrder(state,order,s.me)
    s.checkAuctionOrder?.(order)
    check(!s.tradeRemaining?.(),'Wait five seconds between share trades')
    draft=Object.freeze(copy(order))
    const done=new Promise((resolve,reject)=>{ intent={resolve,reject,sealed:false} })
    intent.done=done
    if (!pending) awaitList()
    retry=setInterval(ask,s.local ? 25 : 400)
    ask()
    return done
  }
  function committed(next) {
    if (next.action?.type==='market') {
      // An order submitted after our pass was sealed belongs to a fresh
      // batch. Keep the private limit unchanged; never modify an opening.
      if (intent && !intent.sealed && next.action.orders[s.me]===null) {
        clear(true)
        setTimeout(ask,0)
        return
      }
      if (intent) {
        if (canonical(next.action.orders[s.me])===canonical(draft))
          intent.resolve(copy(next.data.state.lastBatch[s.me]))
        else intent.reject(Error('Signed orders differ from your request'))
      }
      clear()
    } else if (next.proof.final || next.data.state.phase==='over') clear()
    else if (intent) setTimeout(ask,0)
  }
  function clear(keepSubmission=false) {
    if (!keepSubmission) {
      intent?.reject(Error('The table closed before your order could be signed'))
      intent=undefined
      clearInterval(retry)
      draft=null
    }
    clearTimeout(windowTimer)
    windowTimer=undefined
    clearTimeout(confirmationTimer)
    confirmationTimer=undefined
    pending=false
    clearInterval(timer)
    timer=undefined
    delete s.marketDeadline
    delete s.revealDeadline
    delete s.missingReveals
  }
  // A timeout is a local practice result only. It cannot establish absence
  // to a third party and never creates a new signed state or settlement.
  function forfeit(missing,evidence) {
    const current=head()
    if (!current || s.finished || !current.data.marketMode || s.earn || s.funded) return
    intent?.resolve(null)
    clear()
    s.marketForfeit={missing,reason:evidence?'contradiction':'timeout',localOnly:true,...(evidence?{evidence}:{})}
    const eligible=current.proof.balances.map((_,i)=>!missing.includes(i))
    s.payoutUnits=calculatePayouts(String(s.ante),current.proof.balances,eligible)
    s.payouts=s.payoutUnits.map(Number)
    s.finished=true
    s.busy=false
    s.status=evidence?'Signed market reveal contradicted the approved list':'Market reveal timed out'
    s.social?.stop()
    stopPlay()
    notify('market-forfeit')
  }
  async function local(keys,bot) {
    const current=head(), {state}=current.data
    check(state.marketMode && state.phase!=='over','Cannot clear the market now')
    pending=true
    try {
      const orders=state.players.map((_,i)=>bot ? (i===bot.seat?bot:null) : (i===s.me?draft:null))
      if (orders[s.me]!==null) intent.sealed=true
      const salts=orders.map(()=>random())
      const commitments=await Promise.all(orders.map((order,i)=>orderDigest(current,i,{salt:salts[i],order})))
      const list=await orderList(current,commitments)
      const signatures=await Promise.all(keys.map(k=>signList(k.sign,list)))
      const openings=await Promise.all(keys.map((k,i)=>signOpening(k.sign,list,i,commitments[i])))
      return {orders,certificate:{commitments,signatures,salts,openings}}
    } catch(e) { pending=false;throw e }
  }
  function receive(x,i,m) {
    check(i!==s.me && (m.type==='orderCommit' ? hex32(m.digest) :
      m.type==='orderAgree' || (m.type==='orderOpen' && hex32(m.salt))), 'Invalid market message')
    const slots=x[m.type]??=Array(s.names.length).fill(null)
    if (!slots[i]) slots[i]=m
  }
  function watch(x,broadcast) {
    clearTimeout(confirmationTimer)
    confirmationTimer=undefined
    const deadline=Date.now()+TIMEOUT
    let notified=false
    s.marketDeadline=s.revealDeadline=deadline
    s.missingReveals=x.missing()
    timer=setInterval(()=>{
      const now=Date.now()
      if (!head() || s.finished || now>=deadline) {
        clearInterval(timer)
        const missing=x.missing()
        if (missing.length) forfeit(missing)
        return
      }
      // Even if we have all openings, a peer may still need our packet.
      try { broadcast(x.orderOpen[s.me]) } catch { /* Retry until deadline. */ }
      if (!notified && x.missing().length) {
        notified=true
        notify('reveal-wait')
      }
    },5000)
  }
  async function seal(x,broadcast) {
    const current=head(), {data,proof,marketKeys}=current
    check(data.marketMode && data.state.phase!=='over','Cannot clear the market now')
    if (x.certificate) return x.orders
    const parent=proof.hash, me=s.me, n=data.heads.length
    const commitments=x.orderCommit??=Array(n).fill(null)
    const approvals=x.orderAgree??=Array(n).fill(null)
    const openings=x.orderOpen??=Array(n).fill(null)
    if (!commitments[me]) {
      pending=true
      awaitList()
      x.mine={salt:random(),order:draft}
      if (intent) intent.sealed=true
      commitments[me]={type:'orderCommit',parent,digest:await orderDigest(current,me,x.mine)}
      broadcast(commitments[me])
    }
    if (commitments.includes(null)) return
    check(commitments.every(m=>m.parent===parent),'Conflicting market commitments')
    if (!approvals[me]) {
      x.digests=commitments.map(m=>m.digest)
      x.list=await orderList(current,x.digests)
      approvals[me]={type:'orderAgree',parent,sig:await signList(privateKey(),x.list)}
      broadcast(approvals[me])
    }
    if (approvals.includes(null)) return
    if (!openings[me]) {
      check(approvals.every(m=>m.parent===parent),'Conflicting commitment lists')
      x.listSignatures=approvals.map(m=>m.sig)
      await Promise.all(marketKeys.map((key,i)=>checkList(key,x.list,x.listSignatures[i])))
      const sig=await signOpening(privateKey(),x.list,me,x.digests[me])
      if (head()!==current || s.finished) return
      openings[me]={type:'orderOpen',parent,...x.mine,sig}
      x.valid=new Set([me])
      x.missing=()=>marketKeys.map((_,i)=>i).filter(i=>!x.valid.has(i))
      watch(x,broadcast)
      broadcast(openings[me])
    }
    for (const i of x.missing()) {
      const m=openings[i]
      if (!m) continue
      let digest
      try {
        check(m.parent===parent,'Stale opening')
        digest=await orderDigest(current,i,m)
        await checkOpening(marketKeys[i],x.list,i,digest,m.sig)
      } catch {
        // Unattributed packets prove nothing. Allow the genuine retry.
        openings[i]=null
        continue
      }
      if (digest!==x.digests[i]) {
        forfeit([i],{seat:i,commitments:x.digests,signatures:x.listSignatures,open:copy(m)})
        return
      }
      if (m.order!==null) validateOrder(data.state,m.order,i)
      x.valid.add(i)
    }
    if (s.finished || head()!==current) return
    s.missingReveals=x.missing()
    if (s.missingReveals.length) return
    delete s.missingReveals
    delete s.marketDeadline
    delete s.revealDeadline
    x.certificate={commitments:x.digests,signatures:x.listSignatures,
      salts:openings.map(m=>m.salt),openings:openings.map(m=>m.sig)}
    x.orders=openings.map(m=>m.order)
    return x.orders
  }
  return {clear,local,receive,seal,schedule,committed,submission:()=>intent?.done}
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
  } catch { throw new Error('Paste the complete Coinopoly '+(type==='offer'?'invite':'answer')+'.') }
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
          if (data?.session===key.slice(PREFIX.length) && hex32(data.session) && data.bundle?.meta &&
            Number.isSafeInteger(data.savedAt)) list.push(data)
        } catch { /* Ignore corrupt entries from other tables. */ }
      }
    }
  } catch { /* Storage may be disabled inside a sandboxed frame. */ }
  return list.sort((a,b)=>b.savedAt-a.savedAt)
}

export async function recover(bundle,escrow,callbacks={}) {
  check(escrow && bundle?.meta?.terms && Array.isArray(bundle.history),'Select a wallet backup')
  check(!Object.hasOwn(bundle.meta,'marketMode') && !Object.hasOwn(bundle.meta.terms,'marketMode'),
    'Market tables do not use escrow')
  check(!Object.hasOwn(bundle.meta,'preset'),'A practice preset cannot use a wallet')
  check(!Object.hasOwn(bundle.meta,'soloDeals'),'Local practice cannot use a wallet')
  check(!bundle.meta.earn && bundle.meta.terms.token!==0,'Free matches do not use escrow recovery')
  const {token,ante,maxRounds,terms}=bundle.meta
  const s=makeSession({token,ante,maxRounds,tokenId:terms.token,escrow},callbacks,false,true)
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
    const s=makeSession({names,piece:pieces[0],maxRounds,token,ante,tokenId:terms.token,preset,
      marketMode:bundle.meta.marketMode,autoSave:true},callbacks,true)
    await s.startLocal({store,bundle,seats,tradeDeadlines:saved.tradeDeadlines})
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
  check(r && (window===undefined || window===r.window) && r.app==='5507708022037610496' &&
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
  const n=terms.accounts.length, rollCount=n*rounds, total=rollCount*n, session=s.sessionId
  check(s.earn && !s.marketMode && !terms.marketMode && !s.funded && !s.local && (TEST_NETWORK || nativePower) && terms.network===CHAIN_ID &&
    terms.token===0 && terms.ante==='100000' && hex32(session) && n>=2 && n<=4 &&
    publicKeys.length===n && Number.isInteger(seat) && seat>=0 && seat<n &&
    Number.isInteger(rounds) && rounds>=1 && rounds<=32,'Rewards require a named test match')
  const view=s.work=waitingWork(total)
  // One agreed hash per roll, one proof per seat. The signer of the
  // authenticated channel fixes the column. Packets cannot name a miner.
  const rolls=[], windows=Array(total), nonces=Array(total)
  const contexts=[], slot=(index,miner)=>index*n+miner
  view.perSeat=rollCount
  view.bySeat=Array(n).fill(0)
  const searches=new Map()
  const incoming=new Map(), signatures=Array(n).fill(null)
  let power=null, ended=null, certificate=null, stopped=false, started=false
  let revision=Promise.resolve()
  function update(status,error='') {
    Object.assign(view,{status,error})
    changed()
  }
  function stop(reason='Proof work stopped',notify=true) {
    if (stopped || certificate) return
    stopped=true
    power?.stop?.()
    incoming.clear()
    update('ineligible',String(reason))
    if (notify && started) {
      try { send({type:'stop'}) } catch { /* Disconnected peers also stop. */ }
    }
  }
  const failed=e=>stop(e?.message||'Could not verify roll proofs')
  function begin() {
    check(!started && callbacks.createPower && callbacks.verifyPower,'Roll proof worker unavailable')
    started=true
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
    check(room?.status==='active' && room.session===session && room.rounds===rounds &&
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
      if (stopped || certificate || !ended || view.verified!==total) return
      const c={session,hash:ended.hash,balances:[...ended.balances],rolls,windows,nonces,signatures}
      if (!signatures[seat]) {
        const sig=await signCompletion(key,c,rounds)
        if (stopped) return
        signatures[seat]=sig
        send({type:'signature',sig})
      }
      if (!signatures.every(Boolean)) return
      await Promise.all(publicKeys.map((k,i)=>checkCompletion(k,c,rounds,signatures[i])))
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
    if (item?.type==='stop') return stop('A player stopped proof work',false)
    if (item?.type==='signature') {
      if (typeof item.sig!=='string' || !/^[0-9a-f]{128}$/.test(item.sig) || signatures[from]) return
      signatures[from]=item.sig
      complete()
    }
    if (item?.type!=='ticket') return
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
        contexts.push(enrollment())
        void ticket(index,seat).catch(failed)
        for (let other=0;other<n;other++) {
          const pending=incoming.get(slot(index,other))
          if (pending) void ticket(index,other,pending).catch(failed)
        }
      }
      if (p.final) {
        if (data.state.phase!=='over' || data.rolls!==rollCount || rolls.length!==rollCount)
          return stop('The match ended before the scheduled last turn')
        ended=copy(p)
        update('finishing')
        complete()
      }
    } catch(e) { failed(e) }
  }
  return {commit,receive,stop,settle,certificate:()=>copy(certificate)}
}

function makeSession(options,callbacks,local,recovery=false) {
  const {escrow,preset,rewards}=options
  check(preset===undefined || (preset==='ipo' && local && !escrow),'The IPO preset requires local practice')
  const preferredPiece=options.piece===undefined ? 0 : options.piece
  check(validPiece(preferredPiece),'Choose a game piece from 0 to 6')
  let cfg=tableOptions(options)
  const ledger=cfg.earn ? rewards : escrow
  if (cfg.earn) check(!local && !recovery && (TEST_NETWORK || nativePower) && rewards?.enroll && rewards?.attest,
    'Ranked OPLY games require a named PsiDE test table')
  const s = {
    ...cfg, me:0, local, recovery, preset, backupError:'', state:null, names:[], pieces:[preferredPiece], lastAction:null, connected:false, ready:false, connectionLost:false, accepted:[],
    exitVotes:[], responded:[], evidence:null, terms:null, payouts:[], settlementBalances:null, stateHash:null, room:null, error:'',
    deadline:null, busy:false, finished:false, status:local?'Preparing practice':'Waiting for a peer',
    checkedIn:[false,false],checkIn,invite,join,connect,accept,fund,play,exit,declineExit,dispute,submit,finalize,claim,cancel,refresh,close,
    export:exportBundle,settle
  }
  let privates=[], publicKeys=[], roster=[], network=ZERO, nonce=random(), meta=null, current=null
  Object.defineProperty(s,'soloDeals',{enumerable:true,get:()=>!!(local && current?.data.soloDeals)})
  if (local) Object.assign(s,{settleDeal,submitBotOrder})
  let auction=null, waitingAward=null
  const trades=tradeGate(s,()=>closed ? null : current)
  const book=orderBook(s,()=>closed ? null : current,()=>privates[s.me].sign,
    event=>emit(event),()=>{ waits.get('orders')?.(null); waits.get('ack')?.(null) },
    ()=>play({type:'market'},book),(_,m)=>send(m),reason=>{
      disconnected(reason)
      channel?.close()
      pc?.close()
    })
  let batch=null
  let pc=null, channel=null, closed=false, inQueue=Promise.resolve(), election=null, awaitingRoll=null
  let genesis=null, genesisSent=false, initialPeerSig=null, starting=false, sessionId=null, challenge=null
  let history=[], heartbeat, binding
  let work=null
  if(cfg.earn) s.work=waitingWork(4*cfg.maxRounds)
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
    s.pieces=Object.freeze([...meta.pieces])
    check(await refresh(),'Wallet table not found on this ledger')
    delete s.restore
  }

  async function wallet(session='') {
    check(ledger && typeof ledger.info==='function','Open this table in the configured Home wallet')
    const info=await ledger.info(session)
    check(info?.sandbox===TEST_NETWORK && typeof info.account==='string' && info.network===CHAIN_ID &&
      info.network!==ZERO, 'Use a signed-in wallet on the configured network')
    if (meta) check(info.account===meta.terms.accounts[me()] && info.network===meta.terms.network,
      'Wallet account or network changed')
    return info
  }

  async function makeSeat() {
    const i=me()
    const name=options.name?.trim() || 'Player '+(i+1)
    check(/^[^<>\x00-\x1f\x7f]{1,32}$/.test(name),'Enter a name of 1 to 32 characters')
    let account=String(i+1)
    if (cfg.funded || cfg.earn) {
      if (cfg.earn) check(s.introduction,'Use an account invitation to play for rank')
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

  async function prepare(savedMeta) {
    const terms=makeTerms(cfg,roster,network,nonce)
    sessionId=await termsId(terms)
    const names=roster.map(p=>p.name)
    if (!local) check(names.every(name=>typeof name==='string' && !/[<>]/.test(name)),'Invalid player name')
    const pieces=assignPieces(roster)
    meta={terms,publicKeys:roster.map(p=>p.raw),names,pieces,maxRounds:cfg.maxRounds,token:cfg.token,ante:cfg.ante}
    if (local && (!savedMeta || savedMeta.soloDeals===true)) meta.soloDeals=true
    if ((savedMeta ?? callbacks).liveAuction===true) meta.liveAuction=true
    if (cfg.marketMode) {
      meta.marketMode=true
      if (!savedMeta || savedMeta.marketVersion===2) meta.marketVersion=cfg.marketVersion
      else { delete cfg.marketVersion; delete s.marketVersion }
    }
    if (cfg.earn) Object.assign(meta,{earn:true,allSeatBits:cfg.allSeatBits})
    if (s.asset) meta.asset=copy(s.asset)
    if (s.introduction) {
      const intro=copy(s.introduction)
      s.introduction=Object.freeze({...intro,accounts:Object.freeze(intro.accounts),instances:Object.freeze(intro.instances)})
      meta.introduction=copy(intro)
    }
    if (preset) Object.assign(meta,{mode:'practice',preset})
    publicKeys=await importKeys(meta.publicKeys,terms)
    genesis=await initial(meta)
    // Bind human-facing terms and rules to the transport check as well.
    challenge=await sha(canonical({sessionId,genesis:genesis.proof.hash}))
    Object.assign(s,cfg,{names:[...names],pieces:Object.freeze([...pieces]),terms:copy(terms),sessionId,accepted:names.map(()=>local),
      exitVotes:names.map(()=>false),responded:names.map(()=>false)})
    if (meta.liveAuction) {
      s.liveAuction=true
      auction=auctionChannel(s,()=>closed?null:current,item=>{if (!local) send(item)},play,emit)
    }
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
    await prepare(resume?.bundle.meta)
    s.ready=true
    if (resume) {
      const {bundle}=resume
      // Rebuilding the roster checks every seed commitment, public key,
      // piece, account and option. Also test possession of each private key.
      check(canonical(meta)===canonical(bundle.meta),'Saved practice roster differs')
      const head=await replay(bundle,sessionId)
      s.legacyBoard=head.data.boardHash===LEGACY_BOARD_HASH
      const test=random()
      await Promise.all(privates.map(async(p,i)=>
        checkPing(publicKeys[i],sessionId,test,await signPing(p.sign,sessionId,test))))
      history=bundle.history.slice(0,-1).map(({action,reveals,signatures,batch,tradeWitness})=>
        ({action,reveals,signatures,...(batch?{batch}:{}),...(tradeWitness?{tradeWitness}:{})}))
      commit(head,null)
      trades.restore(head,resume.tradeDeadlines)
      s.status='Practice'
    } else await signLocal(genesis,'start')
    delete s.startLocal
  }

  const entry=next=>({action:next.action,reveals:next.reveals,signatures:next.proof.signatures,
    ...(next.batch ? {batch:next.batch} : {}),...(next.tradeWitness ? {tradeWitness:next.tradeWitness} : {})})
  async function signLocal(next,event,confirm) {
    next.proof.signatures=await Promise.all(privates.map(p=>signProof(p.sign,next.proof)))
    confirm?.()
    if (soloStore) {
      try {
        const bundle={format:'cryptopoly/v1',meta,history:[...history,entry(next)],proof:next.proof}
        await soloStore.write(bundle,soloKeys,current?.proof.hash,trades.save(next))
        if (next.proof.final) closeSave()
      } catch { saveFailed() }
    }
    commit(next,event)
  }

  function payoutView(balances,units) {
    s.settlementBalances=[...balances]
    s.payoutUnits=units ? [...units] : calculatePayouts(meta.terms.ante,balances)
    s.payouts=s.payoutUnits.map(value=>Number(value)/(cfg.earn ? 100 : s.asset ? 10**s.asset.precision : cfg.funded && cfg.token==='PSI' ? 10000 : 1))
  }

  function commit(next,event) {
    const previous=current
    const actor=current?.data.state.actor
    trades.commit(next)
    book.committed(next)
    if (next.action?.type==='market' || next.proof.final) batch=null
    current=next
    const p=next.proof
    history.push(entry(next))
    s.evidence=copy(p)
    if (s.agentOrder) delete s.agentOrder
    s.state=copy(next.data.state)
    s.lastAction=copy(next.action)
    s.stateHash=p.hash
    s.finished=p.final
    payoutView(p.balances)
    s.busy=false
    s.error=''
    election=null
    awaitingRoll=null
    waitingAward=null
    s.exitVotes.fill(p.final)
    if (p.final) { s.deadline=null; s.social?.stop() }
    auction?.commit(next,previous)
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
    clearInterval(heartbeat)
    auction?.close()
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
          if(m.type==='social') { if(!s.finished)s.social?.receive(m.item); return }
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
    check(cfg.funded===offer.cfg?.funded && !!cfg.earn===!!offer.cfg?.earn,
      'The invitation and table must use the same practice or wallet mode')
    if (s.introduction || options.marketMode!==undefined)
      check(!!cfg.marketMode===!!offer.cfg.marketMode,'Choose the same market setting as the host')
    cfg=tableOptions({...offer.cfg,escrow})
    check(canonical(cfg)===canonical(offer.cfg),'Mismatched table settings')
    s.me=1
    nonce=offer.nonce
    network=offer.network
    check(cfg.funded || cfg.earn || network===ZERO,'Invalid practice network')
    if (cfg.earn) s.work.total=4*cfg.maxRounds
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
          if (cfg.earn) await rewards.enroll(copy(meta.terms),cfg.maxRounds)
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
  function canMove() {
    ensureOpen()
    check(!recovery && current && !s.busy && !s.deadline && !pending && !awaitingRoll && !batch && !election && !signingExit,
      'Wait for the pending move or complete settlement')
  }
  // Only a private practice key set may sign both sides of a chat agreement.
  // The caller can retain its original snapshot to reject a stale model answer.
  function soloHead(expected) {
    canMove()
    check(local && !ledger && !cfg.funded && !cfg.earn && current.data.soloDeals &&
      current.data.state.phase!=='over','Start a new solo practice game to trade anytime')
    check(s.state===expected && !book.submission(),'The table changed. Review the trade again.')
    return current
  }
  function protectBid(state,seat,cost) {
    const bid=auction?.bid(seat)
    if (!bid) return
    const cents=n=>Math.round(n*100)
    check(cents(cost)+cents(auctionCost(state,bid))<=cents(state.players[seat].balance),
      'That cash is reserved for an auction bid.')
  }
  async function settleDeal(from,action,expected=s.state) {
    const record=soloHead(expected)
    const request=copy({type:'deal',from,action})
    s.busy=true
    try {
      const next=await advance(record,request)
      const offer=request.action
      const buyer=purchaseRequest(offer.type) ? from : offer.to
      const cost=record.data.marketMode && next.traded.length ? ipoCost(offer.price) : offer.price
      const confirm=()=>{
        ensureOpen()
        check(current===record && !s.deadline,'The table changed before agreement')
        check(next.traded.every(i=>!s.tradeRemaining(i)),'Wait five seconds between share trades')
        protectBid(record.data.state,buyer,cost)
      }
      confirm()
      await signLocal(next,'move',confirm)
      return copy(next.action)
    } finally { s.busy=false }
  }
  function quotedTo(seat,id) {
    const matches=q=>q?.action?.id===id && (q.seat===undefined || q.seat===seat)
    return matches(s.social?.pendingDeal) || s.social?.pendingDeals?.some(matches) ||
      s.social?.outboundQuotes?.some(matches)
  }
  async function submitBotOrder(order,expected=s.state) {
    const {data:{state}}=soloHead(expected)
    const item=copy(order)
    check(state.marketMode && item?.seat>0,'Choose another computer seat in Market Mode')
    validateOrder(state,item,item.seat)
    check(!s.tradeRemaining(item.seat),'Wait five seconds between share trades')
    check(!quotedTo(item.seat,item.id),'That network has a pending agreement')
    check(quoteOrder(state,item.id,item.seat,item.quantity).limit===item.limit,
      'The market price has changed')
    if (item.quantity>0) protectBid(state,item.seat,item.limit)
    await play({type:'market'},book,item)
    return copy(current.data.state.lastBatch[item.seat])
  }
  // Advice is a one-use draft for this public snapshot only. Reprice against
  // the private signed head, then follow the ordinary market/signature path.
  function soloOrder(state) {
    const draft=s.agentOrder, seat=state.actor
    delete s.agentOrder
    if (draft?.state===s.state) {
      if (draft.order===null) return null
      if (typeof s.askAgent==='function') {
        try {
          const order=copy(draft.order)
          validateOrder(state,order,seat)
          if (quotedTo(seat,order.id)) return null
          if (quoteOrder(state,order.id,seat,order.quantity).limit===order.limit) return order
        } catch { /* A bad recommendation cannot interrupt the turn. */ }
      }
    }
    const fallback=marketBotOrder(state,seat)
    return fallback && quotedTo(seat,fallback.id) ? null : fallback
  }

  async function play(input,source,bot) {
    // Give an accepted human trade its own signed successor before a fast
    // local bot can finish the turn. No network handshake waits on this.
    if (local && source!==book && book.submission()) await book.submission().catch(()=>{})
    canMove()
    check(input?.type!=='market' || source===book,'Use submitOrder for market trades')
    const action=copy(input)
    check(action?.type!=='deal','Use settleDeal for a solo agreement')
    if (action?.type==='award') {
      check(auction,'No live auction')
      auction.authorize(action,source)
    }
    check(action && action.type!=='exit' && !Object.hasOwn(action,'dice') && !Object.hasOwn(action,'orders'),
      'The table generates its own dice and collects market orders')
    const isRoll=action.type==='roll'
    if (isRoll) check(Object.keys(action).length===1 && current.data.state.phase==='roll','Cannot roll now')
    if (!local) {
      requireConnected()
      check(current.data.state.actor===me(),'Wait for your turn')
    }
    trades.localAction(action)
    if (local && !s.continuousAgents && cfg.marketMode && action.type==='end' && current.data.state.phase==='end' &&
        current.data.state.actor!==me() && !s.tradeRemaining(current.data.state.actor) && Object.keys(action).length===1) {
      const auto=soloOrder(current.data.state)
      if (auto) await play({type:'market'},book,auto)
      if (book.submission()) {
        await book.submission().catch(()=>{})
        canMove()
      }
    }
    const parent=current.proof.hash
    s.busy=true
    try {
      const reveals=[]
      if (cfg.marketMode && action.type==='market') {
        check(current.data.state.phase!=='over' && Object.keys(action).length===1,'Cannot clear the market now')
        if (local) {
          batch=await book.local(privates,bot)
          action.orders=batch.orders
        }
        else {
          batch={}
          await book.seal(batch,send)
          action.orders=batch.orders || await waitFor(waits,'orders',TIMEOUT+30000)
          if (s.finished) return
        }
      }
      if (isRoll) {
        if (local) reveals.push(...privates.map(p=>p.reveal(current.data.rolls)))
        else {
          reveals[me()]=privates[me()].reveal(current.data.rolls)
          send({type:'roll',parent,value:reveals[me()]})
          reveals[other()]=await waitFor(waits,'roll')
        }
      }
      const next=await advance(current,action,reveals,batch?.certificate)
      await trades.beforeSign(next)
      if (local) {
        await signLocal(next,'move')
      } else {
        // Never sign a competing successor if the acknowledgement is lost.
        pending=next
        const sig=await signProof(privates[me()].sign,next.proof)
        next.proof.signatures[me()]=sig
        send({type:'propose',parent,action:next.action,sig})
        await waitFor(waits,'ack',batch?TIMEOUT+30000:15000)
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
    if (m.type==='auctionBid') {
      auction?.receive(i,m)
      if (waitingAward && auction?.validate(waitingAward.action)) {
        const deferred=waitingAward
        waitingAward=null
        await receive(deferred)
      }
      return
    }
    if (m.type==='orderRequest') { book.schedule(m.parent);return }
    if (m.type==='orderOpen' && m.parent!==p.hash) return
    if (['exit','continue'].includes(m.type) && m.parent!==p.hash) return // A move crossed an exit request.
    check(m.parent===p.hash,'Stale game state')
    if (m.type==='dispute') {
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
      if (pending || awaitingRoll || batch || s.busy) return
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
    if (m.type==='orderCommit' || m.type==='orderAgree' || m.type==='orderOpen') {
      if (m.type==='orderOpen' && batch?.certificate) return
      check(cfg.marketMode && current.data.state.phase!=='over' && !pending && !s.deadline &&
        !awaitingRoll && !election && !signingExit,'Unexpected market message')
      if (!batch) {
        check(current.data.state.actor===i && !s.busy && m.type==='orderCommit','Wait for the active player')
        batch={}
      }
      book.receive(batch,i,m)
      const orders=await book.seal(batch,send)
      if (orders) waits.get('orders')?.(orders)
      if (orders && batch.deferred) await receive(batch.deferred)
      return
    }
    if (m.type==='reveal') {
      check(waits.has('roll') && current.data.state.actor===me(),'Unexpected dice response')
      await checkReveal(current.data.heads[i],m.value)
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
    check(!s.deadline && !s.busy && !pending && !election && current.data.state.actor===i,'Unexpected peer move')
    if (batch && !batch.orders && m.type==='propose' && m.action?.type==='market') {
      batch.deferred??=m
      return
    }
    if (batch || (cfg.marketMode && m.action?.type==='market'))
      check(batch?.orders && m.type==='propose' && m.action?.type==='market' &&
        canonical(m.action.orders)===canonical(batch.orders),'Missing or altered market orders')
    if (m.type==='roll') {
      check(current.data.state.phase==='roll' && !awaitingRoll,'Unexpected roll')
      await checkReveal(current.data.heads[i],m.value)
      const value=privates[me()].reveal(current.data.rolls)
      awaitingRoll=[]
      awaitingRoll[me()]=value
      awaitingRoll[i]=m.value
      send({type:'reveal',parent:p.hash,value})
      return
    }
    check(m.type==='propose' && m.action?.type!=='exit' && (m.action?.type==='roll')===!!awaitingRoll,
      'Unexpected proposal')
    if (m.action?.type==='award') {
      check(auction && current.auctionOpening,'Unexpected auction award')
      if (!auction.validate(m.action)) { waitingAward??=m;return }
    }
    s.busy=true
    try {
      const next=await advance(current,m.action,awaitingRoll||[],batch?.certificate)
      check(canonical(next.action)===canonical(m.action),'Incorrect roll')
      await checkSignature(publicKeys[i],next.proof,m.sig)
      next.proof.signatures[i]=m.sig
      await trades.beforeSign(next)
      const sig=await signProof(privates[me()].sign,next.proof)
      next.proof.signatures[me()]=sig
      // Retain the proof even if the peer disappears during acknowledgement.
      try { send({type:'ack',parent:p.hash,sig}) }
      finally { commit(next,'move') }
    } finally { s.busy=false }
  }

  async function exit() {
    ensureOpen()
    check(!recovery && current && !s.busy && !pending && !awaitingRoll && !batch,'Wait for the current signature')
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
    if (cfg.earn) check(room.rounds===cfg.maxRounds,'The scheduled rounds changed')
  }
  async function refresh(quiet=false) {
    check((cfg.funded || cfg.earn) && sessionId,'No wallet table selected')
    const {room,now}=await wallet(sessionId)
    if (!room) return null
    checkRoom(room)
    if (quiet===true && canonical(room)===canonical(s.room)) return room
    const keepDeadline=s.room?.deadline===room.deadline && s.room?.status===room.status
    s.room=room
    if(['disputed','cancelled','settled'].includes(room.status))s.social?.stop()
    s.accepted=s.names.map((_,i)=>mask(room.joined,i))
    s.responded=s.names.map((_,i)=>mask(room.responded,i))
    if (!keepDeadline && !cfg.earn) s.deadline=['disputed','lobby'].includes(room.status) ? Date.now()+1000*(room.deadline-now) : null
    if (['settled','cancelled'].includes(room.status)) {
      if (cfg.earn) {
        check(room.status==='settled' && current?.proof.final && room.hash===current.proof.hash &&
          canonical(room.balances)===canonical(current.proof.balances),'The ledger result differs from this game')
        Object.assign(s.work,{status:'settled',error:''})
        emit('work')
      }
      clearInterval(poll)
      poll=null
      s.finished=true
      payoutView(room.balances,room.payouts)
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
      },20000)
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
    work?.stop('Only a completed game earns OPLY')
    if (s.deadline && Date.now()>=s.deadline) throw new Error('The response window has ended')
    if (!s.deadline || newer) s.deadline=Date.now()+TIMEOUT
    s.responded[i]=true
    inform('Five-minute response window','dispute')
  }

  async function dispute() {
    ensureOpen()
    if (cfg.funded) {
      const room=await refresh()
      check(room && ['active','disputed'].includes(room.status),'Escrow is not active')
      if (current && (room.status==='active' || current.proof.sequence>room.sequence))
        await escrow.submit(copy(current.proof))
      else await escrow.respond(sessionId)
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
    check(candidate?.meta?.liveAuction===meta.liveAuction,'The auction rules differ from this table')
    check(candidate?.meta?.soloDeals===meta.soloDeals,'The agreement rules differ from this table')
    const next=await replay(candidate,sessionId)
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
    const room=await refresh()
    check(['settled','cancelled'].includes(room?.status) && !mask(room.claimed,me()),'No unclaimed payout')
    if (cfg.earn) await rewards.acceptOply()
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
    closed=true
    book.clear()
    closeSave()
    clearInterval(poll)
    work?.stop('Table closed')
    disconnected('Closed')
    channel?.close()
    pc?.close()
  }
  return s
}
