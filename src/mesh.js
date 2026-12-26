// Named 3–4 player invitations. Home authenticates each account and instance.
// The host introduces the roster but never relays another pair's game data.
import { encodeEnvelope, decodeEnvelope } from './invitation-codec.js'
import {
  validAccount, validInstance, validKey, exact, cfgOf, validTerms, json,
  exchange, sessionKeys, confirmation, verified, protection, fragment
} from './invitations.js'
import { certificate, gather } from './protocol.js'
import { canonical, check, hex, hex32, random } from './receipts.js'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const raw = value => Uint8Array.from(value.match(/../g), p => parseInt(p,16))
const lifetime = 90000
const many = (n,fn) => Array.from({length:n},(_,i)=>fn(i))
const peers = (g,fn) => Promise.all(g.names.map((_,i)=>i===g.me ? undefined : fn(i)))

export async function groupInvites(
  callbacks={}, dock=globalThis.cryptopolyDock, wallet=globalThis.cryptopolyEscrow
) {
  const port=dock?.peer
  if (!port) return null
  const hello=(await dock.ready) ?? (await dock.hello?.())
  const account=hello?.account
  if (!validAccount(account) || !hello?.carries?.includes('peer')) return null
  let active=null, closed=false, queue=Promise.resolve()
  const seen=new Map()
  function here(g) {
    check(!closed && g===active && dock.account===account && g.until>Date.now(),
      'The group invitation expired or the account changed.')
  }
  async function unchanged(g) {
    here(g)
    check(await port.instance()===g.instances[g.me],'Home connection changed. Invite the group again.')
    here(g)
  }
  function arm(g,until) {
    active=g
    clearTimeout(g.timer)
    g.until=until
    g.timer=setTimeout(()=>finish(g,'Group connection timed out. Invite the group again.'),until-Date.now())
  }
  function create(invite,me) {
    const names=[...invite.accounts], n=names.length
    const g={invite,names,me,id:invite.id,n,instances:Array(n).fill(null),keys:Array(n).fill(null),
      links:new Map(),ready:new Set(),pcs:Array(n).fill(null),channels:Array(n).fill(null),
      pending:[],opened:false,closed:false}
    g.keys[0]=invite.key
    arm(g,invite.expires)
    return g
  }
  function direct(g,i,type,value={}) {
    return port.send(g.names[i], json(type,{group:true,id:g.id,...value}), g.instances[i]??undefined)
  }
  function release(g) {
    g.closed=true
    clearTimeout(g.timer)
    for (const link of g.links.values()) link.call?.close()
    g.links.clear()
    g.exchange=null
    for (const pc of g.pcs) pc?.close()
    g.pending.length=0
  }
  function finish(g,reason,notify=true) {
    if (!g || active!==g) return
    active=null
    if (notify) {
      if (g.me===0) void peers(g,i=>direct(g,i,'cancel').catch(()=>{}))
      else void direct(g,0,'cancel').catch(()=>{})
    }
    release(g)
    if (reason) callbacks.onDecline?.(g.names[0],reason)
  }
  function fail(g,error) {
    if (g!==active) return
    finish(g)
    callbacks.onError?.(error)
  }
  function cancel() { finish(active) }
  function pending(offer) {
    const g=active
    check(g && g.offer===offer && !g.exchange,'The group invitation is no longer pending.')
    here(g)
    return g
  }
  async function send(accounts,config,stakeId) {
    const names=[account,...accounts]
    check(!active && !closed,'Close the current invitation first.')
    check(names.length>=3 && names.length<=4 && names.every(validAccount) &&
      new Set(names).size===names.length,'Invite two or three distinct Home accounts.')
    const cfg=cfgOf(config)
    check(validTerms(cfg),'Invalid group table terms.')
    const local=await port.instance(), pair=await exchange()
    check(!closed && !active && validInstance(local) && dock.account===account,'Home connection changed.')
    const invite={group:true,id:random(),accounts:names,cfg,key:pair.pub,expires:Date.now()+lifetime,...(stakeId?{stakeId}:{})}
    const g=create(invite,0)
    g.instances[0]=local
    g.exchange=pair
    try {
      const bytes=json('invite',invite)
      await peers(g,i=>port.send(names[i],bytes))
      if (g===active) callbacks.onStatus?.('Waiting for everyone to accept.')
    } catch(e) { finish(g); throw e }
  }
  async function accept(offer) {
    const g=pending(offer)
    try {
      g.exchange=await exchange()
      g.instances[g.me]=await port.instance()
      here(g)
      check(validInstance(g.instances[g.me]),'Missing Home instance.')
      g.keys[g.me]=g.exchange.pub
      await direct(g,0,'accept',{step:'join',key:g.exchange.pub})
      callbacks.onStatus?.('Waiting for all invited accounts.')
    } catch(e) { finish(g); throw e }
  }
  async function decline(offer) {
    const g=pending(offer)
    finish(g,null,false)
    await direct(g,0,'decline')
  }
  async function incoming(from,instance,msg) {
    const now=Date.now()
    for (const [id,until] of seen) if (until<=now) seen.delete(id)
    if (active || seen.size>=256 || seen.has(msg.id) ||
      !exact(msg,'group','id','accounts','cfg','key','expires',...(msg.stakeId!==undefined?['stakeId']:[])) ||
      (msg.stakeId!==undefined && (!hex32(msg.stakeId) || !msg.cfg?.funded)) ||
      !validTerms(msg.cfg) || !validKey(msg.key) || !Number.isSafeInteger(msg.expires) ||
      msg.expires<=now || msg.expires>now+lifetime+5000 || !Array.isArray(msg.accounts) ||
      ![3,4].includes(msg.accounts.length) || msg.accounts[0]!==from ||
      !msg.accounts.every(validAccount) || !msg.accounts.includes(account) ||
      new Set(msg.accounts).size!==msg.accounts.length) return
    seen.set(msg.id,now+2*lifetime)
    const g=create(msg,msg.accounts.indexOf(account))
    g.instances[0]=instance
    g.offer=Object.freeze({group:true,from,instance,expires:msg.expires,
      accounts:Object.freeze([...g.names]),...msg.cfg,...(msg.stakeId?{stakeId:msg.stakeId}:{})})
    if (!callbacks.onInvite || callbacks.onInvite(g.offer)===false) finish(g,null,false)
  }

  // Confirm all wallet mappings independently. Include them in every pair's
  // key derivation so even a conflicting roster from the host cannot connect.
  async function prepare(g) {
    await unchanged(g)
    check(!g.prepared && g.exchange && g.keys.every(validKey) &&
      new Set(g.keys).size===g.n && g.instances.every(validInstance),'Invalid group roster.')
    g.prepared=true
    g.numbers=many(g.n,i=>String(i+1))
    if (g.invite.cfg.earn || g.invite.cfg.funded) {
      for (const [i,name] of g.names.entries()) {
        const row=i===g.me ? await wallet.info('') : await wallet.resolve(name)
        check(row.user===name && typeof row.account==='string' && /^[1-9]\d{0,19}$/.test(row.account) &&
          BigInt(row.account)<=0xffffffffffffffffn,'Cannot verify @'+name+' on this ledger.')
        g.numbers[i]=row.account
      }
      check(new Set(g.numbers).size===g.n,'Every seat needs a different account.')
    }
    const ice=await port.iceServers?.()
    g.iceServers=[
      ...(ice?.stun||[]).map(urls=>({urls})),
      ...(ice?.turn||[]).filter(r=>r.expires>Date.now()/1000)
        .map(({urls,username,credential})=>({urls,username,credential}))
    ]
    const address={accounts:g.names,instances:g.instances,id:g.id,numbers:g.numbers,keys:g.keys}
    await peers(g,async i=>{
      const host=g.me<i
      const link={address,host,invite:{...g.invite,key:g.keys[Math.min(g.me,i)]},
        guestKey:g.keys[Math.max(g.me,i)],exchange:g.exchange}
      ;[link.key,link.confirm]=await sessionKeys(link)
      link.exchange=null
      g.links.set(i,link)
    })
    g.exchange=null
    await unchanged(g)
    callbacks.onStatus?.('Verifying the group on Home.')
    if (g.me===0) {
      g.ready.add(0)
      await peers(g,i=>direct(g,i,'accept',{step:'roster',keys:g.keys,instances:g.instances}))
    } else await direct(g,0,'accept',{step:'ready'})
  }
  async function handshake(g,i,link) {
    const id=BigInt('0x'+random().slice(0,16))
    const body=await confirmation(link,'host',random())
    await unchanged(g)
    link.call=port.call(g.names[i],json('verify',body,id),{instance:g.instances[i],
      onReply:()=>link.call?.close()})
    const replies=await link.call.replies
    link.call=null
    await unchanged(g)
    const reply=replies.find(m=>m.from===g.names[i] && m.instance===g.instances[i])
    check(reply,'Missing Home verification from @'+g.names[i]+'.')
    const frame=decodeEnvelope(reply.data), answer=JSON.parse(decoder.decode(frame.body))
    check(frame.type==='verified' && frame.id===id && answer.challenge===body.challenge &&
      await verified(link,'guest',answer),'Invalid group confirmation.')
    link.confirm=null
    link.confirmed=true
    const pc=connection(g,i)
    pc.addTransceiver('audio',{direction:'sendrecv'})
    attach(g,i,pc.createDataChannel('cryptopoly/mesh/v1',{ordered:true}))
    await pc.setLocalDescription(await pc.createOffer())
    await signal(g,i,link,await gather(pc))
  }
  function open(g) {
    if (g.connecting) return
    g.connecting=true
    arm(g,Date.now()+45000)
    callbacks.onStatus?.('Connecting every pair over WebRTC.')
    for (const [i,link] of g.links) if (link.host) void handshake(g,i,link).catch(e=>fail(g,e))
  }
  async function signal(g,i,link,description) {
    certificate(description)
    const bytes=encoder.encode(canonical(description)), total=Math.ceil(bytes.length/fragment)
    check(bytes.length<64000,'Group connection description is too large.')
    const role=link.host?0:1
    for (let index=0;index<total;index++) {
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const ciphertext=await crypto.subtle.encrypt(protection(link,role,index,total,iv),link.key,
        bytes.subarray(index*fragment,(index+1)*fragment))
      const body=new Uint8Array(46+ciphertext.byteLength)
      body.set(raw(g.id))
      body.set([index,total],32)
      body.set(iv,34)
      body.set(new Uint8Array(ciphertext),46)
      await unchanged(g)
      await port.send(g.names[i],encodeEnvelope('signal',body),g.instances[i])
    }
  }
  async function opened(g,i,link,body) {
    const index=body[32], total=body[33]
    if (!link.confirmed || link.received || body.length<=62 || body.length>fragment+62 ||
      !total || index>=total || total>Math.ceil(64000/fragment) ||
      (link.parts && total!==link.parts.length)) return
    const iv=body.subarray(34,46), role=link.host?1:0
    const bytes=await crypto.subtle.decrypt(protection(link,role,index,total,iv),link.key,body.subarray(46))
    link.parts??=Array(total).fill(null)
    if (link.parts[index]!==null) return
    link.parts[index]=decoder.decode(bytes)
    if (link.parts.includes(null)) return
    const description=JSON.parse(link.parts.join(''))
    link.parts=null
    link.received=true
    check(exact(description,'type','sdp') && description.type===(link.host?'answer':'offer') &&
      typeof description.sdp==='string','Unexpected connection description.')
    certificate(description)
    await unchanged(g)
    if (link.host) return g.pcs[i].setRemoteDescription(description)
    const pc=connection(g,i)
    pc.ondatachannel=e=>attach(g,i,e.channel)
    await pc.setRemoteDescription(description)
    const audio=pc.getTransceivers().find(t=>t.receiver.track.kind==='audio')
    check(audio,'Missing audio transceiver.')
    audio.direction='sendrecv'
    await pc.setLocalDescription(await pc.createAnswer())
    await signal(g,i,link,await gather(pc))
  }
  function lost(g,i) {
    if (g.closed || g.lost!==undefined) return
    g.lost=i
    if (g.opened) g.disconnected?.(i)
    else finish(g,'Lost the connection to @'+g.names[i]+'.')
  }
  function connection(g,i) {
    check(!g.pcs[i],'Duplicate connection.')
    const pc=g.pcs[i]=new RTCPeerConnection({iceServers:g.iceServers})
    pc.onconnectionstatechange=()=>{
      if (['failed','closed'].includes(pc.connectionState)) lost(g,i)
    }
    return pc
  }
  function attach(g,i,dc) {
    if (g.closed || g.channels[i] || !dc.ordered || dc.label!=='cryptopoly/mesh/v1') {
      dc.close()
      return
    }
    g.channels[i]=dc
    dc.onclose=dc.onerror=()=>lost(g,i)
    dc.onmessage=({data})=>{
      if (g.closed) return
      try {
        check(typeof data==='string' && data.length<64000,'Invalid group message.')
        const item=JSON.parse(data)
        if (g.receive) g.receive(i,item)
        else if (g.pending.length<128) g.pending.push([i,item])
        else throw Error('Too many initial group messages.')
      } catch { lost(g,i) }
    }
    dc.onopen=()=>{
      if (g.closed || g.opened || g!==active ||
        !g.channels.every((c,j)=>j===g.me || c?.readyState==='open')) return
      g.opened=true
      active=null
      clearTimeout(g.timer)
      g.links.clear()
      const mesh={
        names:[...g.names],instances:[...g.instances],id:g.id,numbers:[...g.numbers],me:g.me,
        config:{...g.invite.cfg},pcs:g.pcs,
        send(to,item) {
          const bytes=JSON.stringify(item), channel=g.channels[to]
          check(!g.closed && channel?.readyState==='open' && bytes.length<64000 &&
            channel.bufferedAmount<1048576,'Group connection is unavailable.')
          channel.send(bytes)
        },
        listen(fn) {
          g.receive=fn
          for (const [from,item] of g.pending.splice(0)) fn(from,item)
          return ()=>{ if (g.receive===fn) g.receive=null }
        },
        onDisconnect(fn) {
          g.disconnected=fn
          if (g.lost!==undefined) fn(g.lost)
          return ()=>{ if (g.disconnected===fn) g.disconnected=null }
        },
        close() { release(g) }
      }
      Promise.resolve().then(()=>callbacks.onMesh(mesh)).catch(e=>{
        release(g)
        callbacks.onError?.(e)
      })
    }
  }
  async function receive({from,instance,data}) {
    if (closed || dock.account!==account || !validAccount(from) || from===account || !validInstance(instance)) return
    let frame,msg,id
    try {
      frame=decodeEnvelope(data)
      if (frame.type==='signal') id=hex(frame.body.subarray(0,32))
      else {
        const text=decoder.decode(frame.body)
        msg=JSON.parse(text)
        if (canonical(msg)!==text || (frame.type!=='verify' && msg.group!==true)) return
        id=msg.id
      }
    } catch { return }
    if (!hex32(id)) return
    const {type}=frame
    if (type==='invite') return incoming(from,instance,msg)
    const g=active
    if (!g || g.id!==id) return
    const i=g.names.indexOf(from)
    if (i<0 || (g.instances[i] && instance!==g.instances[i])) return
    if ((type==='decline' || type==='cancel') && (g.me===0 || i===0)) {
      finish(g,'@'+from+(type==='decline'?' declined the invitation.':' cancelled the group.'),g.me===0)
      return
    }
    if (type==='accept') {
      if (msg.step==='join' && g.me===0 && !g.instances[i] && validKey(msg.key)) {
        g.instances[i]=instance
        g.keys[i]=msg.key
        if (g.instances.every(Boolean)) await prepare(g)
      } else if (msg.step==='roster' && i===0 && !g.prepared && g.exchange) {
        check(Array.isArray(msg.keys) && Array.isArray(msg.instances) &&
          msg.keys.length===g.n && msg.instances.length===g.n &&
          [0,g.me].every(j=>msg.keys[j]===g.keys[j] && msg.instances[j]===g.instances[j]),
          'Host changed the group invitation.')
        g.instances=msg.instances
        g.keys=msg.keys
        await prepare(g)
      } else if (msg.step==='ready' && g.me===0 && g.prepared && !g.connecting) {
        g.ready.add(i)
        if (g.ready.size===g.n) {
          await peers(g,j=>direct(g,j,'accept',{step:'connect'}))
          open(g)
        }
      } else if (msg.step==='connect' && i===0 && g.prepared) open(g)
      return
    }
    const link=g.links.get(i)
    if (!link) return
    if (type==='verify' && !link.host && link.confirm && await verified(link,'host',msg)) {
      const reply=await confirmation(link,'guest',msg.challenge)
      await unchanged(g)
      link.confirm=null
      link.confirmed=true
      await port.send(from,json('verified',reply,frame.id),instance)
    } else if (type==='signal') await opened(g,i,link,frame.body)
  }
  const off=port.onMessage(m=>{
    queue=queue.then(()=>receive(m)).catch(e=>{
      if (active) fail(active,e)
      else callbacks.onError?.(e)
    })
  })
  try { await port.present() } catch(e) { off(); throw e }
  return {account,send,accept,decline,cancel,close(){
    closed=true
    cancel()
    off()
    // The regular invitation handler may still need Home presence.
  }}
}
