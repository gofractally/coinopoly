import { CHAIN_ID, TEST_NETWORK } from './network.js'
import { startBotHistory, copyBotHistory } from './bot-history.js'
import { legalActions } from './engine.js'
// One authoritative rules engine, whether all seats are local or held by
// independent WebRTC peers. The UI only sees states signed by every seat.
import {
  check, random, newSeat, termsId, importKeys, canonical, sha, hex32, checkReveal, validPiece,
  initial, advance, signProof, checkSignature, signPing, checkPing, replay, calculatePayouts
} from './receipts.js'
export { verifyProof, calculatePayouts, termsId } from './receipts.js'

const ZERO = '0'.repeat(64)
const TIMEOUT = 300000
const PREFIX='cryptopoly/v1/'
const DEFAULT_IDLE_SECONDS=120
const OFFER_SECONDS=30
const CHAT_LIMIT=100
const CHAT_LENGTH=240
const idleAction=Object.freeze({order:'roll',roll:'roll',buy:'auction',auction:'pass',offer:'decline',end:'end'})
const pauseIntents=new Set(['request','decline','resume'])
const copy = x => structuredClone(x)
const participant = (person, account, name, piece) => ({
  account, name, piece, raw:person.raw, key:person.key, commitment:person.commitment
})
const mask = (bits, i) => !!(bits & (1<<i))

// Seat order decides conflicts. The host picks first, then every duplicate
// takes the lowest remaining ID. A bot always requests the lowest ID.
function assignPieces(roster) {
  const available=[0,1,2,3]
  return roster.map(({piece})=>{
    check(validPiece(piece),'Invalid game piece in invitation')
    const index=available.indexOf(piece)
    return available.splice(index<0 ? 0 : index,1)[0]
  })
}

function tableOptions(options) {
  const token = String(options.token ?? 'PSI').trim().toUpperCase()
  const tokenId = Number(options.tokenId ?? (/^[1-9][0-9]*$/.test(token) ? token : 1))
  const ante = Number(options.ante ?? 1000)
  const funded = !!options.escrow
  check(/^[A-Z0-9.-]{1,16}$/.test(token) && Number.isSafeInteger(ante) && ante>0 &&
    Number.isSafeInteger(ante*4) && Number.isInteger(tokenId) && tokenId>0 && tokenId<=0xffffffff, 'Check the ante and token')
  if (funded) check(token===(tokenId===1 ? 'PSI' : String(tokenId)), 'Use PSI or an integer token ID')
  const anteUnits = String(BigInt(ante)*(funded && tokenId===1 ? 10000n : 1n))
  const maxRounds = options.maxRounds ?? 12
  check(Number.isInteger(maxRounds) && maxRounds>=0 && maxRounds<=32,'Use elimination or 1 to 32 rounds')
  const idleSeconds = options.idleSeconds ?? DEFAULT_IDLE_SECONDS
  check(idleSeconds===0 || (Number.isInteger(idleSeconds) && idleSeconds>=75 && idleSeconds<=3600),
    'Turn timer must be off or between 75 and 3600 seconds')
  return {token,tokenId,ante,anteUnits,maxRounds,idleSeconds,funded,openingRoll:maxRounds===0 && options.openingRoll!==false}
}

function makeTerms(cfg, roster, network, nonce) {
  return {network,accounts:roster.map(p=>p.account),token:cfg.tokenId,ante:cfg.anteUnits,
    keys:roster.map(p=>p.key),commitments:roster.map(p=>p.commitment),nonce}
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
  } catch { throw new Error('Paste the complete Cryptopoly '+(type==='offer'?'invite':'answer')+'.') }
}

async function gather(pc) {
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

// Checkpoints contain public evidence only. A browser restart never recovers
// a signing key. The wallet can still dispute, respond, finalize and claim.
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
  const {token,ante,maxRounds,idleSeconds,terms}=bundle.meta
  const s=makeSession({token,ante,maxRounds,idleSeconds,tokenId:terms.token,escrow},callbacks,false,true)
  await s.restore(copy(bundle))
  return s
}

export async function practice(options={}, callbacks={}) {
  check(!options.escrow,'Practice cannot use a wallet')
  const s = makeSession(options,callbacks,true)
  await s.startLocal()
  return s
}

function makeSession(options,callbacks,local,recovery=false) {
  const {escrow}=options
  const preferredPiece=options.piece===undefined ? 0 : options.piece
  check(validPiece(preferredPiece),'Choose a game piece from 0 to 3')
  let cfg=tableOptions(options)
  const s = {
    ...cfg, me:0, local, recovery, backupError:'', state:null, names:[], pieces:[preferredPiece], lastAction:null, connected:false, ready:false, accepted:[],
    exitVotes:[], responded:[], paused:false, pauseVotes:[], messages:[], evidence:null, terms:null, payouts:[], settlementBalances:null, stateHash:null, room:null, error:'',
    deadline:null, busy:false, finished:false, status:local?'Preparing practice':'Waiting for a peer',
    invite,join,connect,accept,fund,play,exit,declineExit,dispute,submit,finalize,claim,cancel,refresh,close,
    export:exportBundle,settle,idleRemaining,expireTurn,offerRemaining,expireOffer,requestPause,declinePause,resume,chat
  }
  let privates=[], publicKeys=[], roster=[], network=ZERO, nonce=random(), meta=null, current=null
  let pc=null, channel=null, closed=false, inQueue=Promise.resolve(), election=null, awaitingRoll=null
  let genesis=null, genesisSent=false, initialPeerSig=null, starting=false, sessionId=null, challenge=null
  let history=[]
  let idleUntil=0, idleFrozen=0, offerUntil=0, offerFrozen=0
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
    sessionId=await termsId(meta.terms)
    const seat=meta.terms.accounts.indexOf(info.account)
    check(seat>=0 && info.network===meta.terms.network && meta.terms.ante===cfg.anteUnits,
      'Choose the account and network that joined this table')
    check(meta.names?.every(n=>typeof n==='string' && !/[<>]/.test(n)),'Invalid roster')
    Object.assign(s,{me:seat,sessionId,names:meta.names,terms:copy(meta.terms),exitVotes:meta.names.map(()=>false),pauseVotes:meta.names.map(()=>false)})
    if (bundle.proof) {
      const head=await replay(bundle,sessionId)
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
    check(escrow && typeof escrow.info==='function','Open this table in the configured Home wallet')
    const info=await escrow.info(session)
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
    if (cfg.funded) {
      const info=await wallet()
      if (i===1) check(network===info.network, 'Different wallet network')
      network=info.network
      account=info.account
    }
    privates[i]=await newSeat(cfg.maxRounds)
    roster[i]=participant(privates[i],account,name,preferredPiece)
  }

  async function prepare() {
    const terms=makeTerms(cfg,roster,network,nonce)
    sessionId=await termsId(terms)
    const names=roster.map(p=>p.name)
    if (!local) check(names.every(name=>typeof name==='string' && !/[<>]/.test(name)),'Invalid player name')
    const pieces=assignPieces(roster)
    meta={terms,openingRoll:cfg.openingRoll,publicKeys:roster.map(p=>p.raw),names,pieces,maxRounds:cfg.maxRounds,idleSeconds:cfg.idleSeconds,token:cfg.token,ante:cfg.ante}
    publicKeys=await importKeys(meta.publicKeys,terms)
    genesis=await initial(meta)
    // Bind human-facing terms and rules to the transport check as well.
    challenge=await sha(canonical({sessionId,genesis:genesis.proof.hash}))
    Object.assign(s,cfg,{names:[...names],pieces:Object.freeze([...pieces]),terms:copy(terms),sessionId,accepted:names.map(()=>local),
      exitVotes:names.map(()=>false),pauseVotes:names.map(()=>false),responded:names.map(()=>false)})
  }

  if (local) s.startLocal=async()=>{
    const names=options.names ?? ['You','Nova','Atlas']
    check(Array.isArray(names) && names.length>=2 && names.length<=4,'Use two to four seats')
    privates=await Promise.all(names.map(()=>newSeat(cfg.maxRounds)))
    roster=privates.map((p,i)=>participant(p,String(i+1),names[i],i===0 ? preferredPiece : 0))
    await prepare()
    s.ready=true
    await signLocal(genesis)
    // Record only local practice. Wallet and peer tables retain signed evidence alone.
    startBotHistory(genesis.data.state)
    commit(genesis,'start')
    delete s.startLocal
  }

  async function signLocal(next) {
    next.proof.signatures=await Promise.all(privates.map(p=>signProof(p.sign,next.proof)))
  }

  function payoutView(balances,units) {
    s.settlementBalances=[...balances]
    s.payoutUnits=units ? [...units] : calculatePayouts(meta.terms.ante,balances)
    s.payouts=s.payoutUnits.map(value=>Number(value)/(cfg.funded && cfg.tokenId===1 ? 10000 : 1))
  }

  function commit(next,event) {
    current=next
    const p=next.proof
    history.push({action:next.action,reveals:next.reveals,signatures:p.signatures})
    s.evidence=copy(p)
    s.state=copy(next.data.state)
    if (local) copyBotHistory(next.data.state,s.state)
    s.lastAction=copy(next.action)
    s.stateHash=p.hash
    s.finished=p.final
    payoutView(p.balances)
    s.busy=false
    s.error=''
    election=null
    awaitingRoll=null
    s.exitVotes.fill(p.final)
    if (p.final) s.deadline=null
    clearPause()
    resetIdle(false)
    offerUntil=s.state.phase==='offer' ? performance.now()+OFFER_SECONDS*1000 : 0
    if (event) {
      persist()
      inform(p.final?'Exit signed by every player':local?'Practice':'Both signatures verified',event)
    }
  }
  function exportBundle() {
    check(meta,'No table yet')
    if (!current) return copy({format:'cryptopoly/lobby/v1',meta,history:[],proof:null})
    return copy({format:'cryptopoly/v1',meta,history,proof:current.proof})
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
    s.connected=false
    s.ready=false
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
          await receive(m)
        }
      }).catch(fail)
    }
    dc.onopen=async()=>{
      try {
        await ping()
        s.connected=s.ready=true
        inform('WebRTC verified. Review the table terms.','ready')
      } catch (e) { fail(e) }
    }
    dc.onclose=()=>disconnected('Peer disconnected')
    dc.onerror=()=>disconnected('WebRTC channel failed')
  }
  async function ping() {
    const id=random()
    send({type:'ping',nonce:id})
    await waitFor(waits,id,8000)
  }
  function openConnection() {
    check(typeof RTCPeerConnection==='function','WebRTC requires a compatible browser on localhost or HTTPS')
    check(!pc,'Start a new table to exchange another invitation')
    pc=new RTCPeerConnection({iceServers:options.iceServers||[]})
    pc.onconnectionstatechange=()=>{
      if (['failed','closed'].includes(pc.connectionState)) disconnected('WebRTC connection failed')
    }
  }
  async function invite() {
    check(!local && !recovery,'Start a new table to invite someone')
    ensureOpen()
    await makeSeat()
    openConnection()
    attach(pc.createDataChannel('cryptopoly/v1',{ordered:true}))
    await pc.setLocalDescription(await pc.createOffer())
    const description=await gather(pc)
    inform('Share the invite, then paste the answer.')
    return pack({description,cfg,network,nonce,seat:roster[0]})
  }
  async function join(text) {
    check(!local && !recovery,'Start a new table to join someone')
    ensureOpen()
    const offer=unpack(text,'offer')
    check(cfg.funded===offer.cfg?.funded,'The invitation and table must use the same practice or wallet mode')
    const requireOrder = cfg.openingRoll
    cfg=tableOptions({...offer.cfg,escrow})
    check(!requireOrder || cfg.openingRoll,'Ask the host to create a new table with opening rolls')
    check(canonical(cfg)===canonical(offer.cfg),'Mismatched table settings')
    s.me=1
    nonce=offer.nonce
    network=offer.network
    check(cfg.funded || network===ZERO,'Invalid practice network')
    roster[0]=offer.seat
    await makeSeat()
    await prepare()
    openConnection()
    pc.ondatachannel=e=>attach(e.channel)
    await pc.setRemoteDescription(offer.description)
    await pc.setLocalDescription(await pc.createAnswer())
    const description=await gather(pc)
    inform('Send the answer to the host.')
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
    check(!s.accepted[me()] && !current && !s.busy,'Seat already accepted or pending')
    s.busy=true
    try {
      await ping()
      requireConnected()
      if (cfg.funded) {
        const {room}=await wallet(sessionId)
        if (room) {
          checkRoom(room)
          check(room.status==='lobby' || room.status==='active','The lobby has closed')
        }
        requireConnected()
        if (!mask(room?.joined||0,me())) {
          persist()
          await escrow.join(copy(meta.terms))
        }
        await refresh()
        check(s.accepted[me()],'Ledger has not confirmed this ante. Refresh before retrying.')
      } else s.accepted[me()]=true
      send({type:'accept'})
    } finally { s.busy=false }
    inform('Waiting for both seats to sign')
    await startIfReady()
  }
  async function startIfReady() {
    if (starting || current || !s.accepted.every(Boolean) || !s.connected) return
    if (cfg.funded && s.room?.status!=='active') return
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

  function idleRemaining() {
    if (!s.idleSeconds || !current || s.state.phase==='over' || s.finished || closed) return 0
    const ms = s.paused ? idleFrozen : idleUntil - performance.now()
    return Math.ceil(Math.max(0, ms) / 1000)
  }

  function offerRemaining() {
    if (s.state?.phase!=='offer' || s.finished || closed) return 0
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
    }
    idleFrozen=offerFrozen=0
    s.paused=false
  }

  function pauseIntent(seat,intent) {
    if (intent==='request') {
      s.pauseVotes[seat]=true
      if (!s.paused && (local || s.pauseVotes.every(Boolean))) {
        const now=performance.now()
        idleFrozen=Math.max(0,idleUntil-now)
        offerFrozen=Math.max(0,offerUntil-now)
        s.paused=true
      }
    } else clearPause()
    emit('clock')
  }

  function sidebandOpen() {
    return current && s.state.phase!=='over' && !closed && !s.finished && !recovery && !s.deadline
  }

  function sendPause(intent) {
    if (!local) {
      requireConnected()
      send({type:'pause',parent:current.proof.hash,seat:me(),intent})
    }
    pauseIntent(me(),intent)
  }
  function requestPause() {
    check(sidebandOpen() && !s.busy && !pending && !awaitingRoll && !election && !signingExit,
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
  if (local) s.botReply = (seat,text,online=false) => {
    if (sidebandOpen() && seat!==me() && s.state.players[seat] && !s.state.players[seat].out)
      addChat(seat,chatText(text),{online:!!online})
  }
  function addChat(seat,text,reply) {
    if (s.messages.length>=CHAT_LIMIT) s.messages.shift()
    s.messages.push({seat,text,...reply})
    if (!reply && seat===current.data.state.actor) resetIdle(false)
    emit('chat')
    if (!reply && seat===current.data.state.actor) emit('clock')
  }
  function chat(input) {
    check(sidebandOpen(),'Chat is available during play')
    const text=chatText(input)
    if (!local) {
      requireConnected()
      send({type:'chat',parent:current.proof.hash,seat:me(),text})
    }
    addChat(me(),text)
  }

  async function expireTurn() {
    if ((!local && !s.connected) || cfg.funded || !sidebandOpen() || !s.idleSeconds || s.paused || s.busy ||
        current.data.state.actor!==me() || idleRemaining()>0) return false
    const state=current.data.state
    const action=legalActions(state).find(a=>a.type===idleAction[state.phase])
    if (!action) return false
    await play(action)
    return true
  }

  async function expireOffer() {
    if (!sidebandOpen() || s.paused || s.busy || pending || awaitingRoll || election || signingExit ||
        (!local && (!s.connected || current.data.state.actor!==me())) ||
        current.data.state.phase!=='offer' || offerRemaining()>0) return false
    await play({type:'decline'})
    return true
  }

  let pending=null
  function canMove() {
    ensureOpen()
    check(!s.paused,'Resume play first')
    check(!recovery && current && !s.busy && !s.deadline && !pending && !awaitingRoll && !election && !signingExit,
      'Wait for the pending move or complete settlement')
  }
  async function play(input) {
    canMove()
    const action=copy(input)
    check(action && action.type!=='exit' && !Object.hasOwn(action,'dice'),'The table generates its own dice')
    if (current.data.state.phase==='offer' && (action.type==='accept' || action.type==='counter'))
      check(offerRemaining()>0,'The offer expired')
    const isRoll=action.type==='roll'
    if (isRoll) check(Object.keys(action).length===1 && ['order','roll'].includes(current.data.state.phase),'Cannot roll now')
    if (!local) {
      requireConnected()
      check(current.data.state.actor===me(),'Wait for your turn')
    }
    if (!local && s.pauseVotes[me()]) sendPause('decline')
    const parent=current.proof.hash
    s.busy=true
    try {
      const reveals=[]
      if (isRoll) {
        if (local) reveals.push(...await Promise.all(privates.map(p=>p.reveal(current.data.rolls))))
        else {
          reveals[me()]=await privates[me()].reveal(current.data.rolls)
          send({type:'roll',parent,value:reveals[me()]})
          const reply=waitFor(waits,'roll')
          resetIdle()
          reveals[other()]=await reply
        }
      }
      const next=await advance(current,action,reveals)
      if (local) {
        await signLocal(next)
        commit(next,'move')
      } else {
        // Never sign a competing successor if the acknowledgement is lost.
        pending=next
        const sig=await signProof(privates[me()].sign,next.proof)
        next.proof.signatures[me()]=sig
        send({type:'propose',parent,action:next.action,sig})
        const reply=waitFor(waits,'ack')
        resetIdle()
        await reply
      }
      return s.lastAction
    } finally { s.busy=false }
  }

  async function receive(m) {
    const i=other()
    if (m.type==='accept') {
      if (current) return
      if (cfg.funded) await refresh()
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
    if (cfg.funded && (m.type==='dispute' || m.type==='settled')) {
      // The other seat can be on a stale checkpoint. Consult the ledger
      // before deciding whether there is a newer proof to submit.
      await refresh()
      return
    }
    if (s.finished) return
    const p=current.proof
    if (m.type==='chat' || m.type==='pause') {
      check(m.seat===i,'Unexpected message sender')
      check(hex32(m.parent),'Invalid message state')
      if (m.type==='pause') check(pauseIntents.has(m.intent),'Invalid pause request')
      const text=m.type==='chat' ? chatText(m.text) : null
      // An in-flight chat or pause request can cross a committed move.
      if (!sidebandOpen() || m.parent!==p.hash) return
      if (m.type==='chat') addChat(i,text)
      else if (m.intent!=='request' || (!s.busy && !pending && !awaitingRoll && !election && !signingExit))
        pauseIntent(i,m.intent)
      return
    }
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
      resetIdle()
      return
    }
    check(m.type==='propose' && m.action?.type!=='exit' && (m.action?.type==='roll')===!!awaitingRoll,
      'Unexpected proposal')
    s.busy=true
    try {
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
        await signLocal(next)
        commit(next,'exit')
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
  }
  async function refresh(quiet=false) {
    check(cfg.funded && sessionId,'No wallet table selected')
    const {room,now}=await wallet(sessionId)
    if (!room) return null
    checkRoom(room)
    if (quiet===true && canonical(room)===canonical(s.room)) return room
    const keepDeadline=s.room?.deadline===room.deadline && s.room?.status===room.status
    s.room=room
    s.accepted=s.names.map((_,i)=>mask(room.joined,i))
    s.responded=s.names.map((_,i)=>mask(room.responded,i))
    if (!keepDeadline) s.deadline=['disputed','lobby'].includes(room.status) ? Date.now()+1000*(room.deadline-now) : null
    if (s.deadline || ['settled','cancelled'].includes(room.status)) clearPause()
    if (['settled','cancelled'].includes(room.status)) {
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
    else inform('Escrow '+room.status,room.status==='disputed'?'dispute':'status')
    return room
  }

  async function settle() {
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
    if (s.deadline && Date.now()>=s.deadline) throw new Error('The response window has ended')
    if (!s.deadline || newer) s.deadline=Date.now()+TIMEOUT
    s.responded[i]=true
    clearPause()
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
    const candidate=copy(bundle)
    const next=await replay(candidate,sessionId)
    check(canonical(candidate.meta.pieces)===canonical(meta.pieces),'The game pieces differ from this table')
    check(!!candidate.meta.openingRoll===!!meta.openingRoll && candidate.meta.maxRounds===cfg.maxRounds && (candidate.meta.idleSeconds ?? DEFAULT_IDLE_SECONDS)===cfg.idleSeconds,
      'The game options differ from this table')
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
    await escrow.claim(sessionId)
    await refresh()
  }
  async function cancel() {
    const room=await refresh()
    check(room?.status==='lobby','No unfilled lobby')
    await escrow.cancel(sessionId)
    await refresh()
  }
  function close() {
    closed=true
    clearInterval(poll)
    disconnected('Closed')
    channel?.close()
    pc?.close()
  }
  return s
}
