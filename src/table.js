import { copyPrices } from './share-prices.js'
// Full-mesh tables. Every seat observes the same proposal and verifies
// every signature independently. No host can sign on another player's behalf.
import { CHAIN_ID, TEST_NETWORK, NATIVE_POWER } from './network.js'
import {
  check, bindTableChat, sha, random, newSeat, validPiece, hex32, canonical, termsId, importKeys,
  initial, advance, signMarket, checkMarket, signPing, checkPing, checkReveal, signProof, checkSignature,
  replay, calculatePayouts, rankedPayouts, checkRankedDelivery
} from './receipts.js'
import { assignPieces, certificate, rewardSession, tableControls, tableRules, marketMove } from './protocol.js'
import { validTerms } from './invitations.js'

const copy=x=>structuredClone(x)
const bit=(bits,i)=>!!(bits & (1<<i))
const finished=room=>['settled','cancelled'].includes(room?.status)
const timeout=300000

export async function table(mesh,{piece=0,callbacks={},rewards,escrow,lan=false}={}) {
  const {me,config:cfg}=mesh
  const n=mesh.names.length
  const seats=Array.from({length:n},(_,i)=>i), others=seats.filter(i=>i!==me)
  const names=lan ? [...mesh.names] : mesh.names.map(name=>'@'+name)
  const ledger=cfg.earn ? rewards : cfg.funded ? escrow : null
  const empty=()=>Array(n).fill(false)
  check((lan ? [2,3,4] : [3,4]).includes(n) && seats.includes(me) && validTerms(cfg) && validPiece(piece) &&
    mesh.numbers.length===n && mesh.pcs.length===n && (lan || mesh.instances?.length===n),
    'Invalid group or game piece')
  if (lan) check(!escrow && !rewards && !cfg.earn && !cfg.funded && !mesh.instances &&
    cfg.token==='CREDITS' && cfg.tokenId===1 && cfg.ante===1000 &&
    mesh.numbers.every((a,i)=>a===String(i+1)) && names.every(name=>typeof name==='string' && !/[@<>]/.test(name)),
    'Local tables use only practice credits and unverified nicknames')
  const intro=lan ? null : {id:mesh.id,accounts:[...mesh.names],instances:[...mesh.instances]}
  check(!(cfg.earn || cfg.funded) || ledger?.info,'The named table requires a signed-in Home account')
  check(!cfg.earn || ((cfg.power===false || TEST_NETWORK || NATIVE_POWER) && rewards.enroll && rewards.attest),
    'Free OPLY rewards are unavailable on this network')
  const network=ledger ? CHAIN_ID : '0'.repeat(64)
  check(network,'Wait for Home to confirm the current network')
  const s={
    ...cfg,stakeId:escrow?.stakeId,me,names:[...names],pieces:[piece],local:false,recovery:false,group:true,
    accepted:empty(),checkedIn:empty(),exitVotes:empty(),responded:empty(),
    connected:false,ready:false,connectionLost:false,busy:false,finished:false,
    status:'Checking group connections',error:'',backupError:'',...(lan ? {lan:true} : {introduction:copy(intro)}),
    state:null,terms:null,room:null,evidence:null,stateHash:null,lastAction:null,
    payouts:[],settlementBalances:null,deadline:null,
    checkIn,accept,fund,play:input=>play(input),exit,declineExit,dispute,confirmClaim,submit,finalize,claim,cancel,refresh,settle,
    export:exportBundle,close
  }
  let closed=false, queue=Promise.resolve(), work=null, current=null, meta=null, genesis=null
  let keys, session, asset, history=[], poll, polling=false, accepting=false, playing=null
  const challenges=Array(n), confirmed=empty(), seatsByIndex=Array(n).fill(null)
  const stages=new Map(), pings=new Map()
  const clocks=tableControls(s,{emit,send:all,direct:send,fail,connected:live,state:()=>current,closed:()=>closed,
    propose:play,signIntent:(proof,a)=>signMarket(secret.sign,proof,a),
    verifyIntent:(i,proof,a,sig)=>checkMarket(keys[i],proof,a,sig),
    blocked:()=>!!playing || !!s.exitVotes[me]})
  const secret=await newSeat()
  const hello={type:'seat',piece,raw:secret.raw,key:secret.key,commitment:secret.commitment}
  seatsByIndex[me]=hello
  confirmed[me]=true

  function emit(event='status',text) {
    if (closed) return
    if (text) s.status=text
    callbacks.onChange?.(s,event)
  }
  function fail(error) {
    if (closed) return
    s.error=error?.message || String(error)
    emit('error',s.error)
  }
  function enqueue(fn) {
    const next=queue.then(()=>{ if (!closed) return fn() })
    queue=next.catch(fail)
    return next
  }
  function live() { check(!closed && s.ready && s.connected,'Verify every group connection first') }
  function send(to,item) { mesh.send(to,item) }
  function all(item) { for (const i of others) send(i,item) }
  function wake() {
    if (!s.connected || closed) return
    for (const i of others) {
      try { send(i,{type:'ledger'}) } catch { /* Other seats can refresh manually. */ }
    }
  }
  function disconnected(i) {
    if (closed || s.connectionLost) return
    s.connected=s.ready=s.busy=false
    clocks.clearBid()
    clocks.clearDeals()
    s.connectionLost=true
    const message='Connection lost to '+names[i]
    work?.stop(message,false)
    s.social?.stop()
    for (const p of pings.values()) p.reject(Error(message))
    playing?.reject(Error(message))
    emit('status',message)
  }
  function close() {
    clearInterval(pendingPoll)
    if (closed) return
    closed=true
    clocks.clearBid()
    clocks.clearDeals()
    s.connected=s.ready=false
    clearInterval(poll)
    work?.stop('Table closed')
    s.social?.stop()
    for (const p of pings.values()) p.reject(Error('Table closed'))
    playing?.reject(Error('Table closed'))
    mesh.close()
  }

  async function info(id=session||'') {
    const result=await ledger.info(id)
    check(CHAIN_ID && result.network===CHAIN_ID && result.sandbox===TEST_NETWORK &&
      result.user===mesh.names[me] && result.account===mesh.numbers[me],
      'Account or network changed')
    return result
  }
  async function prepare() {
    const roster=seatsByIndex
    const pieces=assignPieces(roster)
    const terms={network,accounts:[...mesh.numbers],token:cfg.tokenId,ante:cfg.anteUnits,
      keys:roster.map(p=>p.key),commitments:roster.map(p=>p.commitment),nonce:mesh.id}
    session=await termsId(terms)
    meta={terms,...tableRules(cfg),publicKeys:roster.map(p=>p.raw),names,pieces,maxRounds:cfg.maxRounds,
      token:cfg.token,ante:cfg.ante}
    if (intro) meta.introduction=intro
    if (cfg.openingRoll || cfg.earn) meta.liveMarket=true
    if (cfg.earn) Object.assign(meta,{earn:true,allSeatBits:cfg.allSeatBits,...(cfg.power===false?{power:false}:{})})
    // Never sign or disclose a local wallet balance with the token metadata.
    if (asset) meta.asset=copy(asset)
    keys=await importKeys(meta.publicKeys,terms)
    bindTableChat(s,terms,session,me)
    genesis=await initial(meta)
    Object.assign(s,{pieces:Object.freeze([...pieces]),sessionId:session,terms:copy(terms)})
    if (cfg.earn) work=rewardSession({
      s,callbacks,rewards,terms,rounds:cfg.maxRounds,seat:me,key:secret.sign,publicKeys:keys,
      send:item=>all({type:'power',item}),onSettle:postCompletion,info,changed:()=>emit('work')
    })
    await Promise.all(others.map(async i=>{
      const pc=mesh.pcs[i]
      const dtls=[certificate(pc.localDescription),certificate(pc.remoteDescription)]
      if (i<me) dtls.reverse()
      const context=await sha(canonical({session,genesis:genesis.proof.hash,dtls}))
      challenges[i]=context
      send(i,{type:'verified',sig:await signPing(secret.sign,context,mesh.id)})
    }))
  }
  async function verify(i,sig) {
    check(!confirmed[i] && challenges[i],'Unexpected connection signature')
    await checkPing(keys[i],challenges[i],mesh.id,sig)
    confirmed[i]=true
    if (!confirmed.every(Boolean) || s.connectionLost || closed) return
    s.connected=s.ready=true
    s.social=callbacks.createSocial?.(mesh.pcs,s,(item,to)=>{
      live()
      check(!s.finished,'Table closed')
      if (to===undefined) all({type:'social',item})
      else {
        check(others.includes(to),'Choose a connected player')
        send(to,{type:'social',item})
      }
    })
    emit('ready','Every WebRTC connection verified')
  }
  async function ping() {
    await Promise.all(others.map(i=>new Promise((resolve,reject)=>{
      const nonce=random()
      const timer=setTimeout(()=>done(Error('No response from '+names[i])),8000)
      function done(error) {
        clearTimeout(timer)
        pings.delete(nonce)
        if (error) reject(error)
        else resolve()
      }
      pings.set(nonce,{i,reject:done,ok:()=>done()})
      try { send(i,{type:'ping',nonce}) } catch(e) { done(e) }
    })))
  }
  function checkIn() {
    live()
    check(!current && !s.checkedIn[me],'Already marked ready')
    all({type:'ready'})
    s.checkedIn[me]=true
    emit()
  }
  async function fund() {
    check(cfg.funded,'This game does not take an ante')
    return join()
  }
  async function accept() {
    check(!cfg.funded,'Use the wallet funding action')
    return join()
  }
  async function join() {
    live()
    check(s.checkedIn.every(Boolean),'Wait for all players to mark ready')
    check(!accepting && !current && !s.accepted[me] && !s.finished,'Seat already accepted or pending')
    accepting=s.busy=true
    try {
      await ping()
      live()
      if (ledger) {
        const {room}=await info()
        if (room) {
          checkRoom(room)
          check(['lobby','active'].includes(room.status),'The lobby closed')
        }
        live()
        if (!bit(room?.joined,me)) {
          if (cfg.earn) await rewards.enroll(copy(meta.terms),cfg.maxRounds+(cfg.power===false?128:0))
          else {
            persist()
            await escrow.join(copy(meta.terms))
          }
        }
        await refresh()
        check(s.accepted[me],'Ledger confirmation pending')
      } else s.accepted[me]=true
      all({type:'accept'})
    } finally {
      accepting=false
      s.busy=!!playing
    }
    if (!current) emit('status','Waiting for all seat signatures')
    await enqueue(progress)
  }

  // A direct signature can overtake another party's proposal or reveal.
  // Keep at most the current successor and one future sequence. The future
  // transition cannot complete until this browser signs the first one.
  const nextSequence=()=>current ? current.proof.sequence+1 : 0
  function stage(sequence=nextSequence()) {
    let x=stages.get(sequence)
    if (!x) {
      x={sequence,signatures:Array(n).fill(null),reveals:Array(n).fill(null),
        votes:empty(),action:null,next:null,proposal:null}
      stages.set(sequence,x)
    }
    return x
  }
  function packet(x,type,body={}) {
    return {type,sequence:x.sequence,parent:current?.proof.hash??null,...body}
  }
  function transition(i,m) {
    const expected=nextSequence()
    if (!Number.isInteger(m.sequence) || m.sequence<expected || m.sequence>expected+1) return
    const x=stage(m.sequence)
    if (m.sequence===expected && m.parent!==(current?.proof.hash??null)) return
    if (m.type==='signature') {
      if (!x.signatures[i]) x.signatures[i]=m
    } else if (m.type==='reveal') {
      if (!x.reveals[i] && (hex32(m.value) || (hex32(m.value?.value) && hex32(m.value?.next)))) x.reveals[i]=m
    } else if (m.type==='proposal') {
      // Check the actor again when the predecessor commits.
      x.proposals??=new Map()
      if (!x.proposals.has(i)) x.proposals.set(i,m)
    } else if (m.type==='exit') {
      x.votes[i]=m
    } else if (m.type==='continue' && !x.next) {
      x.votes=empty()
      if (m.sequence===expected) {
        s.exitVotes=empty()
        emit('status',names[i]+' chose to keep playing')
      }
    }
  }
  async function progress() {
    if (closed || !s.ready || !genesis || s.finished || s.deadline || !s.accepted.every(Boolean)) return
    if (ledger && s.room?.status!=='active') return
    const x=stage(), parent=current?.proof.hash??null
    if (!current) x.next=genesis
    else if (!x.next) {
      const actor=current.data.state.actor
      const proposal=x.proposals?.get(actor)
      if (proposal && !x.action) {
        check(!s.paused,'Resume play first')
        check(proposal.parent===parent && typeof proposal.action?.type==='string' &&
          proposal.action.type!=='exit' && !Object.hasOwn(proposal.action,'dice'),'Invalid group proposal')
        if (actor!==me && (marketMove(proposal.action) || ['raise','closeAuction','settleTrade','accept'].includes(proposal.action.type))) {
          s.busy=true
          try { await clocks.checkProposal(proposal.action,proposal.consent) }
          catch(e) { s.busy=false; throw e }
        }
        s.busy=true
        x.action=proposal.action
        s.exitVotes=empty()
      }
      if (!x.action) {
        const votes=x.votes.map(m=>!!m && m.parent===parent)
        if (votes.some((v,i)=>v!==s.exitVotes[i])) {
          s.exitVotes=votes
          emit('exit-request','Waiting for exit consent')
        }
        if (!votes.every(Boolean)) return
        x.action={type:'exit'}
        s.busy=true
      }
      let reveals=[]
      if (x.action.type==='roll') {
        check(['order','roll'].includes(current.data.state.phase) && Object.keys(x.action).length===1,'Unexpected roll')
        // The actor must expose its own committed link first.
        const first=x.reveals[actor]
        if (!first) return
        check(first.parent===parent,'Stale roll')
        await checkReveal(current.data.heads[actor],first.value,current.data.rolls)
        if (!x.reveals[me]) {
          x.reveals[me]=packet(x,'reveal',{value:await secret.reveal(current.data.rolls)})
          all(x.reveals[me])
        }
        if (x.reveals.includes(null)) return
        check(x.reveals.every(m=>m.parent===parent),'Conflicting dice proposal')
        reveals=x.reveals.map(m=>m.value)
      }
      x.next=await advance(current,x.action,reveals)
    }
    const p=x.next.proof
    if (!x.signatures[me]) {
      const sig=await signProof(secret.sign,p)
      x.signatures[me]=packet(x,'signature',{hash:p.hash,sig})
      all(x.signatures[me])
    }
    if (x.signatures.includes(null)) return
    check(x.signatures.every(m=>m.parent===parent && m.hash===p.hash),'Seats disagree on the next state')
    await Promise.all(others.map(i=>checkSignature(keys[i],p,x.signatures[i].sig)))
    p.signatures=x.signatures.map(m=>m.sig)
    stages.delete(x.sequence)
    commit(x.next)
    if (p.final) {
      if (cfg.funded && me===0) await settle()
      return
    }
    if (stages.has(nextSequence())) await progress()
  }
  async function receive(i,m) {
    check(others.includes(i) && typeof m?.type==='string','Unexpected group message')
    if (m.type==='seat') {
      check(!seatsByIndex[i] && validPiece(m.piece) && hex32(m.commitment),'Invalid seat')
      seatsByIndex[i]=m
      if (seatsByIndex.every(Boolean)) await prepare()
      return
    }
    // Other links can finish setup before we have received our last hello.
    if (m.type==='verified') {
      if (!genesis) {
        check(early.length<64,'Too many messages before connection verification')
        early.push([i,m])
        return
      }
      return verify(i,m.sig)
    }
    if (!confirmed[i] || (!s.ready && m.type==='social')) {
      check(early.length<64,'Too many messages before connection verification')
      early.push([i,m])
      return
    }
    if (m.type==='ping' && hex32(m.nonce)) {
      send(i,{type:'pong',nonce:m.nonce,sig:await signPing(secret.sign,challenges[i],m.nonce)})
      return
    }
    if (m.type==='pong') {
      const outstanding=pings.get(m.nonce)
      if (outstanding?.i===i) {
        await checkPing(keys[i],challenges[i],m.nonce,m.sig)
        outstanding.ok()
      }
      return
    }
    if (m.type==='social') { clocks.receive(i,m); return }
    if (m.type==='power') { work?.receive(i,m.item); return }
    if (m.type==='ledger' && ledger) { await refresh(); return }
    if (s.finished) return
    if (await clocks.receive(i,m)) return
    if (m.type==='ready' && !current) {
      s.checkedIn[i]=true
      emit()
    } else if (m.type==='accept' && !current) {
      check(s.checkedIn[i],'Seat not ready')
      if (ledger) await refresh()
      else s.accepted[i]=true
      emit()
    } else if (m.type==='dispute' && current && !ledger) {
      if (m.parent===current.proof.hash) openDispute(i)
    } else if (['signature','proposal','reveal','exit','continue'].includes(m.type)) transition(i,m)
    await progress()
  }
  const early=[]
  async function dispatch(i,m) {
    await receive(i,m)
    if (genesis && early.length) {
      for (const pair of early.splice(0)) await receive(...pair)
    }
  }

  function movable() {
    live()
    check(current && !s.finished && !s.busy && !s.deadline && !playing,'Wait for all move signatures')
  }
  async function play(action,consent) {
    if(consent===undefined){
      if(marketMove(action))return clocks.orders.legacy(action)
      if(clocks.orders.pendingMove())await clocks.orders.wait()
    }
    movable()
    check(!s.paused,'Resume play first')
    check(current.data.state.actor===me && !s.exitVotes[me],'Wait for your turn')
    const input=copy(action)
    check(typeof input?.type==='string' && input.type!=='exit' && !Object.hasOwn(input,'dice'),
      'The table generates its own dice')
    if (input.type==='roll') check(['order','roll'].includes(current.data.state.phase) &&
      Object.keys(input).length===1,'Cannot roll now')
    // Reserve this stage synchronously for bids and accepted private trades.
    else if (!marketMove(input) && !['raise','closeAuction','settleTrade'].includes(input.type)) await advance(current,input)
    movable()
    check(!s.paused,'Resume play first')
    clocks.checkAction(input)
    const x=stage()
    const proposal=packet(x,'proposal',{action:input,...(consent?{consent}:{})})
    s.busy=true
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>done(Error('Missing a group signature. Preserve the latest signed state.')),20000)
      function done(error) {
        clearTimeout(timer)
        playing=null
        if (error) reject(error)
        else resolve(s.lastAction)
      }
      playing={resolve:()=>done(),reject:done}
      void enqueue(async()=>{
        transition(me,proposal)
        all(proposal)
        if (input.type==='roll') {
          const reveal=packet(x,'reveal',{value:await secret.reveal(current.data.rolls)})
          transition(me,reveal)
          all(reveal)
        }
        await progress()
      }).catch(done)
    })
  }
  async function exit() {
    movable()
    const vote=packet(stage(),'exit')
    await enqueue(async()=>{
      transition(me,vote)
      all(vote)
      await progress()
    })
  }
  async function declineExit() {
    movable()
    check(s.exitVotes.some(Boolean) && !s.exitVotes[me],'No pending exit request')
    const m=packet(stage(),'continue')
    transition(me,m)
    all(m)
  }
  function payout(balances,units) {
    s.settlementBalances=[...balances]
    s.payoutUnits=units ? [...units] : !cfg.earn ? calculatePayouts(meta.terms.ante,balances)
      : s.shortGame || s.work?.status==='ineligible' ? balances.map(()=>'0') : rankedPayouts(balances)
    const scale=cfg.earn?100:asset?10**asset.precision:1
    s.payouts=s.payoutUnits.map(v=>Number(v)/scale)
  }
  function commit(next) {
    const actor=current?.data.state.actor
    const p=next.proof
    current=next
    history.push({action:next.action,reveals:next.reveals,signatures:p.signatures})
    Object.assign(s,{state:copy(next.data.state),lastAction:copy(next.action),stateHash:p.hash,
      evidence:copy(p),finished:p.final,busy:false,error:'',exitVotes:Array(n).fill(p.final)})
    copyPrices(next.data.state,s.state)
    clocks.commit()
    payout(p.balances)
    if (p.final) { s.deadline=null; s.social?.stop() }
    work?.commit(next,actor)
    persist()
    playing?.resolve()
    emit(p.final?'exit':p.sequence===0?'start':'move',p.final?'Exit signed by all players':'All signatures verified')
  }
  function exportBundle() {
    check(meta,'No signed table yet')
    if (!current) return copy({format:'cryptopoly/lobby/v1',meta,history:[],proof:null})
    const completion=work?.certificate()
    return copy({format:'cryptopoly/v1',meta,history,proof:current.proof,...(completion?{completion}:{})})
  }
  function persist() {
    if (!cfg.funded) return
    try {
      const key='cryptopoly/v1/'+session
      const old=JSON.parse(localStorage.getItem(key))
      if ((old?.bundle?.proof?.sequence??-1)>(current?.proof.sequence??-1)) return
      localStorage.setItem(key,JSON.stringify({session,savedAt:Date.now(),bundle:exportBundle()}))
      s.backupError=''
    } catch { s.backupError='Automatic backup unavailable. Save the signed proof.' }
  }

  function checkRoom(room) {
    const t=meta.terms
    check(room.session===session && String(room.ante)===t.ante && room.token===t.token &&
      canonical(room.accounts)===canonical(t.accounts) && (!cfg.earn || (room.rounds===cfg.maxRounds && room.power===(cfg.power!==false))),
      'Ledger terms differ from this match')
    for (const k of ['keys','commitments','nonce']) if (k in room)
      check(canonical(room[k])===canonical(t[k]),'Ledger identities differ from this match')
  }
  let pendingPoll=null
  async function refresh(quiet=false) {
    check(ledger && session,'No ledger selected')
    const {room,now,stakeConfirmations}=await info()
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
    if (cfg.funded && (room.status!==s.room?.status || room.deadline!==s.room?.deadline))
      s.deadline=['disputed','lobby'].includes(room.status) ? Date.now()+1000*(room.deadline-now) : null
    s.room=room
    s.accepted=seats.map(i=>bit(room.joined,i))
    s.responded=seats.map(i=>bit(room.responded,i))
    if (finished(room) || room.status==='disputed') {
      clocks.clearPause()
      clocks.clearDeals()
      s.social?.stop()
    }
    if (finished(room)) {
      clearInterval(poll)
      s.finished=true
      payout(room.balances,room.payouts)
      if (cfg.earn) {
        Object.assign(s.work,{status:'settled',error:''})
        emit('work')
      }
    } else {
      if (!current || (room.status==='disputed' && room.sequence>=current.proof.sequence)) payout(room.balances)
      if (!poll && typeof window!=='undefined') poll=setInterval(async()=>{
        if (closed || polling || s.busy) return
        polling=true
        try { await refresh(true) } catch(e) { fail(e) } finally { polling=false }
      },cfg.funded ? 5000 : 20000)
    }
    if (!current && room.status==='active') void enqueue(progress)
    emit(room.status==='disputed'?'dispute':'status',(cfg.earn?'Free game ':'Escrow ')+room.status)
    return room
  }
  async function postCompletion() {
    const c=work.certificate()
    check(c,'Collect all completion signatures')
    const room=await refresh()
    if (room?.status!=='settled') {
      check(room?.status==='active','The free room is not active')
      await rewards.attest(c)
      await refresh()
    }
    check(s.room?.status==='settled','Waiting for ledger confirmation')
    wake()
  }
  async function settle() {
    if (cfg.earn && work) return work.settle()
    check(cfg.funded && current?.proof.final,'Collect every exit signature first')
    const room=await refresh()
    if (room?.status!=='settled') {
      check(['active','disputed'].includes(room?.status),'Escrow is not active')
      await escrow.submit(copy(current.proof))
      await refresh()
    }
    wake()
  }
  function openDispute(i,newer=false) {
    clocks.clearPause()
    clocks.clearDeals()
    check(!s.deadline || Date.now()<s.deadline,'Response window closed')
    if (!s.deadline || newer) s.deadline=Date.now()+timeout
    if (newer) s.responded.fill(false)
    s.responded[i]=true
    emit('dispute','Five-minute response window')
  }
  async function confirmClaim(id,sequence,hash) {
    check(!closed && !s.finished && cfg.funded && id===session,'Select the current paid table')
    const room=await refresh()
    check(room?.status==='disputed' && room.sequence===sequence && room.hash===hash,
      'The claim changed. Review the current balances and confirm again.')
    check(!s.responded[me],'You already confirmed this claim.')
    // Use the checkpoint the player actually reviewed. The action checks
    // it again atomically in case another proof arrived after refresh.
    try { await escrow.confirm(id,sequence,hash) }
    finally { await refresh() }
    wake()
  }
  async function dispute() {
    check(!closed && !s.finished && !cfg.earn,'Only completed matches can earn OPLY')
    if (cfg.funded) {
      const room=await refresh()
      check(['active','disputed'].includes(room?.status),'Escrow is not active')
      if (current && (room.status==='active' || current.proof.sequence>room.sequence))
        await escrow.submit(copy(current.proof))
      else if (room.status==='active') await escrow.respond(session)
      else throw Error('Review the current claim before confirming it.')
      await refresh()
      wake()
      return
    }
    check(current,'Wait for a signed round')
    openDispute(me)
    if (s.connected) all({type:'dispute',parent:current.proof.hash})
  }
  async function submit(bundle) {
    check(session && !cfg.earn && !closed && !s.finished,'No open match')
    const candidate=copy(bundle)
    const next=await replay(candidate,session)
    check(canonical(candidate.meta)===canonical(meta),'The table terms differ')
    check(!current || next.proof.sequence>=current.proof.sequence,'Stale evidence')
    check(next.proof.sequence!==current?.proof.sequence || next.proof.hash===current.proof.hash,
      'Conflicting evidence')
    if (cfg.funded) {
      const room=await refresh()
      check(['active','disputed'].includes(room?.status),'Escrow is not active')
      check(next.proof.sequence>room.sequence || room.status==='active','Submit a newer checkpoint')
      await escrow.submit(copy(next.proof))
    } else {
      check(!current || next.proof.sequence>current.proof.sequence,'Submit a newer checkpoint')
      check(!s.deadline || Date.now()<s.deadline,'The response window has ended')
      if (!next.proof.final) openDispute(me,true)
    }
    history=candidate.history.slice(0,-1)
    commit(next)
    if (cfg.funded) { await refresh(); wake() }
  }
  async function finalize() {
    check(!cfg.earn,'A timed-out game does not earn OPLY')
    if (cfg.funded) {
      check((await refresh())?.status==='disputed','No open dispute')
      await escrow.finalize(session)
      await refresh()
      wake()
    } else {
      check(s.deadline && Date.now()>=s.deadline,'Five minutes have not elapsed')
      payout(current.proof.balances,calculatePayouts(meta.terms.ante,current.proof.balances,s.responded))
      s.finished=true
      s.deadline=null
      emit('exit','Response period closed')
    }
  }
  async function claim() {
    check(!cfg.earn,'OPLY payouts are delivered directly to OPLY inboxes')
    const room=await refresh()
    check(finished(room) && !bit(room.claimed,me) && Number(room.payouts[me])>0,'No unclaimed payout')
    await ledger.claim(session)
    await refresh()
  }
  async function cancel() {
    check(cfg.funded && (await refresh())?.status==='lobby','No unfilled wallet lobby')
    await escrow.cancel(session)
    await refresh()
    wake()
  }

  if (ledger) await info('')
  if (cfg.funded) {
    const t=await escrow.token(cfg.tokenId)
    check(t?.eligible && t.id===cfg.tokenId,t?.reason || 'Wallet token unavailable')
    asset={id:t.id,precision:Number(t.precision),symbol:String(t.symbol||''),issuer:String(t.issuer||'')}
    s.asset=copy(asset)
  }
  mesh.onDisconnect(disconnected)
  mesh.listen((i,m)=>{ void enqueue(()=>dispatch(i,m)) })
  all(hello)
  return s
}
