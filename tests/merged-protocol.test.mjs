import assert from 'node:assert/strict'
import test from 'node:test'
import {table} from '../src/table.js'
import {auctionAsk} from '../src/engine.js'
import {botHistory} from '../src/bot-history.js'
import {initial, replay} from '../src/receipts.js'
import { practice, peer, verifyProof, tableOptions, restorePractice } from '../src/protocol.js'

function clock(t) {
  let now=0
  t.mock.method(performance,'now',()=>now)
  return seconds=>{ now+=seconds*1000 }
}

const cashTrade=(type,to)=>({type,to,give:[],take:[],giveCash:2,takeCash:1})

test('practice clocks run from real activity and stop during pause',async t=>{
  const tick=clock(t)
  const events=[]
  const s=await practice({names:['One','Two'],idleSeconds:75},{
    onChange:(_session,event)=>events.push(event)
  })
  t.after(()=>s.close())
  assert.equal(s.export().meta.idleSeconds,75)
  assert.equal(s.idleRemaining(),75)
  tick(15)
  assert.equal(s.idleRemaining(),60)
  s.chat('  Thinking  ')
  assert.deepEqual(s.messages,[{seat:0,text:'Thinking'}])
  assert.equal(s.idleRemaining(),75)
  assert.ok(events.includes('chat') && events.includes('clock'))

  tick(5)
  s.requestPause()
  tick(120)
  assert.equal(s.paused,true)
  assert.equal(s.idleRemaining(),70)
  await assert.rejects(s.play({type:'roll'}),/Resume/)
  assert.equal(await s.expireTurn(),false)
  s.resume()
  tick(69)
  assert.equal(await s.expireTurn(),false)
  tick(1)
  assert.equal(await s.expireTurn(),true)
  assert.equal(s.lastAction.type,'roll')
  assert.equal(s.idleRemaining(),75)

  if (s.state.phase==='buy') {
    tick(75)
    assert.equal(await s.expireTurn(),true)
    assert.equal(s.lastAction.type,'auction')
    if (s.state.phase==='auction') {
      tick(75)
      assert.equal(await s.expireTurn(),false)
      await s.play({type:'pass'})
    }
  }
  if (s.state.actor===0 && s.state.phase==='end') {
    s.requestPause()
    await s.exit()
    assert.equal(s.finished,true)
  }
  assert.deepEqual(await verifyProof(s.export()),s.evidence)
})

test('offer clocks ignore chat and use a fresh window for counters with idle off',async t=>{
  const tick=clock(t)
  const s=await practice({names:['One','Two'],maxRounds:0,openingRoll:false,idleSeconds:0})
  t.after(()=>s.close())
  await s.play(cashTrade('trade',1))
  tick(20)
  assert.equal(s.offerRemaining(),10)
  await s.play(cashTrade('counter',0))
  assert.equal(s.offerRemaining(),30)
  assert.equal(s.idleRemaining(),0)
  tick(20)
  s.chat('About this offer…')
  assert.equal(s.offerRemaining(),10)
  s.requestPause()
  tick(45)
  assert.equal(s.offerRemaining(),10)
  assert.equal(await s.expireOffer(),false)
  s.resume()
  tick(10)
  await assert.rejects(s.play({type:'accept'}),/expired/)
  await assert.rejects(s.play(cashTrade('counter',1)),/expired/)
  assert.equal(await s.expireTurn(),false)
  assert.equal(await s.expireOffer(),true)
  assert.equal(s.lastAction.type,'decline')
  assert.deepEqual(s.state.players.map(p=>p.balance),[1000,1000])
  assert.equal(s.offerRemaining(),0)
  await s.play(cashTrade('trade',1))
  assert.equal(s.state.actor,1)
  tick(30)
  assert.equal(await s.expireOffer(),true)
  assert.equal(s.lastAction.type,'decline')
  assert.deepEqual(s.state.players.map(p=>p.balance),[1000,1000])
})

test('turn options validate and chat history is bounded',async t=>{
  for (const idleSeconds of [74,3601,75.5,'120']) {
    await assert.rejects(practice({idleSeconds}),/Turn timer/)
  }
  const s=await practice()
  t.after(()=>s.close())
  assert.equal(s.idleSeconds,120)
  for (const text of ['', '\n', 'too\nmany lines','x'.repeat(241)]) {
    assert.throws(()=>s.chat(text),/message/)
  }
  const tick=clock(t)
  for (let i=0;i<102;i++) {
    s.chat(String(i))
    tick(3)
  }
  assert.equal(s.messages.length,100)
  assert.deepEqual(s.messages[0],{seat:0,text:'2'})
})

// Model ordered asynchronous data channels without a browser or network.
// The actual protocol still performs its peer checks and receipt signatures.
function mockWebRTC(t) {
  const previous=globalThis.RTCPeerConnection
  const connections=[]
  const sent=[]
  function channel(seat) {
    return {
      label:'cryptopoly/v1', ordered:true, readyState:'connecting',
      send(data) {
        const m=JSON.parse(data)
        sent.push({seat,m})
        queueMicrotask(()=>this.peer.onmessage({data}))
      },
      close() { this.readyState='closed' }
    }
  }
  globalThis.RTCPeerConnection=class {
    constructor() {
      this.seat=connections.push(this)-1
      this.iceGatheringState='complete'
    }
    createDataChannel() {
      this.channel=channel(0)
      return this.channel
    }
    async createOffer() { return {type:'offer',sdp:'a=candidate:mock\r\na=fingerprint:sha-256 '+'AA:'.repeat(31)+'AA'} }
    async createAnswer() { return {type:'answer',sdp:'a=candidate:mock\r\na=fingerprint:sha-256 '+'AA:'.repeat(31)+'AA'} }
    async setLocalDescription(d) {
      this.localDescription={...d,toJSON:()=>d}
      this.signalingState=d.type==='offer'?'have-local-offer':'stable'
    }
    async setRemoteDescription(d) {
      this.remoteDescription=d
      if (d.type==='offer') {
        this.channel=channel(1)
        this.ondatachannel({channel:this.channel})
        return
      }
      const first=this.channel, second=connections[1].channel
      first.peer=second
      second.peer=first
      for (const c of [first,second]) c.readyState='open'
      for (const c of [first,second]) queueMicrotask(()=>c.onopen())
    }
    close() {}
  }
  t.after(()=>{
    if (previous===undefined) delete globalThis.RTCPeerConnection
    else globalThis.RTCPeerConnection=previous
  })
  return {
    sent,
    inject: (recipient,data)=>connections[recipient].channel.onmessage({data:JSON.stringify(data)})
  }
}

async function until(done) {
  for (let attempt=0;attempt<500;attempt++) {
    if (done()) return
    await new Promise(resolve=>setTimeout(resolve,1))
  }
  assert.fail('Expected both peers to process the message')
}

test('peer sessions synchronize mutual pause and time out offers without timing signatures',async t=>{
  const tick=clock(t)
  const wire=mockWebRTC(t)
  const host=peer({maxRounds:0,openingRoll:false,idleSeconds:75})
  const guest=peer()
  t.after(()=>{host.close();guest.close()})
  await host.connect(await guest.join(await host.invite()))
  await until(()=>host.ready && guest.ready)
  await Promise.all([host.accept(),guest.accept()])
  await until(()=>host.state && guest.state)
  assert.equal(guest.idleSeconds,75)
  assert.equal(host.state.maxRounds,0)

  tick(12)
  // A manual guest session has no authenticated roster. A rejected
  // message must neither enter a peer connection nor reset an idle clock.
  assert.throws(()=>guest.chat('Off turn'),/Home account invitation/)
  assert.throws(()=>host.chat('My turn'),/Home account invitation/)
  assert.equal(host.idleRemaining(),63)
  assert.equal(guest.idleRemaining(),63)
  assert.ok(!wire.sent.some(({m})=>m.type==='chat'))

  host.requestPause()
  await until(()=>guest.pauseVotes[0])
  assert.equal(host.paused,false)
  assert.equal(guest.paused,false)
  guest.declinePause()
  await until(()=>!host.pauseVotes[0])
  await host.play(cashTrade('trade',1))
  assert.equal(host.offerRemaining(),30)
  assert.equal(await host.expireOffer(),false)

  tick(10)
  guest.requestPause()
  await until(()=>host.pauseVotes[1])
  host.requestPause()
  await until(()=>guest.paused)
  tick(40)
  assert.equal(host.offerRemaining(),20)
  assert.equal(guest.offerRemaining(),20)
  await assert.rejects(guest.play({type:'accept'}),/Resume/)
  host.resume()
  await until(()=>!guest.paused)
  assert.throws(()=>guest.chat('Still considering'),/Home account invitation/)
  assert.equal(host.messages.length,0)
  assert.equal(guest.offerRemaining(),20)
  tick(20)
  assert.equal(await host.expireOffer(),false)
  await assert.rejects(guest.play({type:'accept'}),/expired/)
  assert.equal(await guest.expireOffer(),true)
  await until(()=>host.stateHash===guest.stateHash)
  assert.equal(host.lastAction.type,'decline')
  assert.deepEqual(host.state.players.map(p=>p.balance),[1000,1000])

  const prior={type:'chat',table:wire.sent.find(({m})=>m.table).m.table,seat:1,parent:host.stateHash,text:'Unsigned',seal:Array(84).fill(1)}
  wire.inject(0,prior)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(host.messages.length,0)
  assert.equal(host.error,'')
  wire.inject(0,{...prior,seat:0,parent:host.stateHash})
  await until(()=>/sender/.test(host.error))
  assert.equal(host.messages.length,0)

  tick(76)
  assert.equal(await host.expireTurn(),true)
  await until(()=>host.stateHash===guest.stateHash)
  assert.equal(host.lastAction.type,'roll')
  assert.equal(host.deadline,null)
  host.requestPause()
  await until(()=>guest.pauseVotes[0])
  guest.requestPause()
  await until(()=>host.paused)
  await host.exit()
  await until(()=>guest.exitVotes[0])
  await guest.exit()
  await until(()=>host.finished && guest.finished)
  assert.equal(host.paused,false)
  assert.equal(host.stateHash,guest.stateHash)
  assert.deepEqual(await verifyProof(host.export()),host.evidence)
})

test('signed rules preserve legacy openings, restrict OPLY and bind the order and clock',async t=>{
  const legacy=await practice({maxRounds:2})
  t.after(()=>legacy.close())
  assert.equal(legacy.state.phase,'roll')
  assert.equal(legacy.export().meta.idleSeconds,undefined)
  assert.equal(legacy.export().meta.openingRoll,undefined)
  const s=await practice({piece:6,maxRounds:0,idleSeconds:90,preset:'ipo'})
  t.after(()=>s.close())
  assert.equal(s.state.phase,'order')
  assert.equal(s.pieces[0],6)
  s.botReply(1,'Hello',true)
  assert.deepEqual(s.messages,[{seat:1,text:'Hello',online:true}])
  while(s.state.phase==='order') await s.play({type:'roll'})
  assert.equal(s.state.actor,s.state.order[0])
  const bundle=s.export()
  assert.deepEqual(await verifyProof(bundle),s.evidence)
  for(const patch of [{openingRoll:false},{idleSeconds:0},{idleSeconds:3601},{openingRoll:'no'}])
    await assert.rejects(verifyProof({...bundle,meta:{...bundle.meta,...patch}}))
  assert.throws(()=>tableOptions({earn:true,maxRounds:0}))
  assert.throws(()=>tableOptions({earn:true,maxRounds:2,openingRoll:true}))
  const fixed=await initial({...bundle.meta,maxRounds:2})
  assert.equal(fixed.data.state.phase,'order')
})

// Keep IndexedDB's copy semantics (including nonextractable CryptoKeys).
// This fixture uses one installation path. Compound keys sort by numeric
// sequence, and range reads clone the stored rows only when restoring.
function mockSlot(t) {
  const slot='/game/'
  const tables={practice:new Map(),practiceKeys:new Map(),practiceMoves:new Map()}
  const stats={keyReads:0,keyWrites:0,moveReads:0,moveWrites:0,renewals:0}
  const db={
    close(){},
    transaction(){
      const tx={abort(){tx.cancelled=true}}
      tx.objectStore=name=>{
        const table=tables[name]
        const index=key=>{
          if (name==='practice' && key===slot) return key
          if (key[0]!==slot || !Number.isInteger(key[1])) throw Error('Invalid row')
          return key[1]
        }
        const rows=range=>[...table.keys()].filter(i=>i>=index(range.lower) && i<=index(range.upper)).sort((a,b)=>a-b)
        return {
          get(key){
            const r={result:structuredClone(table.get(index(key)))}
            queueMicrotask(()=>{r.onsuccess?.(); if(tx.cancelled)tx.onabort(); else tx.oncomplete()})
            return r
          },
          getAll(range){
            if(name==='practiceKeys') stats.keyReads++
            if(name==='practiceMoves') stats.moveReads++
            return {result:structuredClone(rows(range).map(i=>table.get(i)))}
          },
          add(value,key){
            const i=index(key)
            if(table.has(i)) throw Error('Duplicate row')
            if(name==='practiceKeys') i===0 ? stats.keyWrites++ : stats.renewals++
            if(name==='practiceMoves') stats.moveWrites++
            table.set(i,structuredClone(value))
          },
          put(value,key){table.set(index(key),structuredClone(value))},
          delete(key){
            if(key?.lower) for(const i of rows(key)) table.delete(i)
            else table.delete(index(key))
          }
        }
      }
      return tx
    }
  }
  const win={IDBKeyRange:{bound:(lower,upper)=>({lower,upper})}}
  win.parent=win
  const env={window:win,location:new URL('https://example.org/game/index.html'),indexedDB:{
    open(){const req={result:db};queueMicrotask(()=>req.onsuccess());return req}
  }}
  for(const [k,v] of Object.entries(env)){
    const old=Object.getOwnPropertyDescriptor(globalThis,k)
    Object.defineProperty(globalThis,k,{value:v,configurable:true})
    t.after(()=>old ? Object.defineProperty(globalThis,k,old) : delete globalThis[k])
  }
  return {head:()=>tables.practice.get(slot),keys:tables.practiceKeys,moves:tables.practiceMoves,stats}
}

test('practice appends one row per signed move without rereading keys or previous moves',async t=>{
  const saved=mockSlot(t)
  const s=await practice({names:['A','B'],autoSave:true,preset:'ipo'})
  t.after(()=>s.close())
  const {openSolo}=await import('../src/solo-save.js')
  const slot=await openSolo()
  t.after(()=>slot.close())
  assert.equal((await slot.preview()).players,2)
  const opening=saved.keys.get(0)
  assert.ok(opening.seats.every(seat=>seat.sign.extractable===false))
  await s.play({type:'ipo',id:1,shares:25,price:24})
  await s.play({type:'bid',amount:35})
  await s.play({type:'roll'})
  const bundle=s.export()
  assert.equal(saved.keys.get(0),opening)
  assert.equal(saved.keys.size,1)
  assert.deepEqual(saved.stats,{keyReads:0,keyWrites:1,moveReads:0,moveWrites:4,renewals:0})
  assert.deepEqual([...saved.moves.values()],bundle.history)
  assert.deepEqual(saved.head().proof,bundle.proof)
  assert.equal(Object.hasOwn(saved.head(),'seats'),false)
  assert.equal(Object.hasOwn(saved.head(),'history'),false)
  assert.deepEqual((await slot.read()).bundle,bundle)
  assert.equal(saved.stats.keyReads,1)
  assert.equal(saved.stats.moveReads,1)
  const missing=saved.moves.get(1)
  saved.moves.delete(1)
  await assert.rejects(restorePractice(),/Invalid solo practice save/)
  saved.moves.set(1,missing)
  await s.exit()
  assert.equal(saved.moves.size,0)
  assert.equal(saved.keys.size,0)
  assert.equal(await slot.preview(),undefined)
})

test('private tournament save continues across signed dice renewal and clears at exit',async t=>{
  const saved=mockSlot(t)
  const tick=clock(t)
  let s=await practice({names:['A','B'],maxRounds:0,autoSave:true,tournament:true,idleSeconds:0})
  t.after(()=>s.close())
  let count=0
  while(count<257){
    if (s.state.phase==='auction') {
      tick(7)
      assert.equal(await s.closeAuction(),true)
      continue
    }
    const type={order:'roll',roll:'roll',buy:'auction',end:'end'}[s.state.phase]
    await s.play({type})
    if(type==='roll'){
      count++
      if([255,256].includes(count)){
        assert.equal(saved.head().tournament,true)
        const hash=s.stateHash
        const moves=botHistory(s.state)
        assert.equal(moves.match(/roll[1-6][1-6]/g)?.length,count)
        s.close()
        if(count===255) {
          const seeds=saved.keys.get(1)
          const original=seeds[0]
          seeds[0]='0'.repeat(64)
          await assert.rejects(restorePractice(),/renewal/)
          seeds[0]=original
        }
        s=await restorePractice()
        assert.equal(s.stateHash,hash)
        assert.equal(botHistory(s.state),moves)
        assert.equal(s.tournament,true)
        assert.equal(s.idleSeconds,0)
      }
    }
  }
  const bundle=s.export()
  assert.equal((await replay(bundle)).data.rolls,257)
  assert.ok(!JSON.stringify(bundle).includes('tournament'))
  assert.equal(saved.stats.keyWrites,1)
  assert.equal(saved.stats.renewals,1)
  assert.equal(saved.stats.moveWrites,bundle.history.length)
  const renewed=bundle.history.filter(x=>x.action?.type==='roll')[254]
  renewed.reveals[0].next='0'.repeat(64)
  await assert.rejects(verifyProof(bundle))
  await s.exit()
  assert.equal(await restorePractice(),null)
})

// An ordered in-memory transport exercises the actual all-seat signature and
// commit logic for LAN and named connections, including the opening dice.
async function meshFixture(t,n,lan,cfg) {
  const listeners=[],early=Array.from({length:n},()=>[])
  const names=['alice','bob','carol','dave'].slice(0,n)
  const description=i=>({sdp:'a=fingerprint:sha-256 '+Array(32).fill('0'+i).join(':')})
  const players=await Promise.all(names.map((_,me)=>table({
    me,config:cfg,names,id:'aa'.repeat(32),numbers:names.map((_,i)=>String(i+1)),
    instances:lan?undefined:names.map((_,i)=>String(i).repeat(16)),
    pcs:names.map((_,i)=>({localDescription:description(me),remoteDescription:description(i)})),
    onDisconnect(){},close(){},
    listen(fn){listeners[me]=fn;for(const pair of early[me])fn(...pair)},
    send(to,m){
      const packet=[me,structuredClone(m)]
      queueMicrotask(()=>listeners[to]?listeners[to](...packet):early[to].push(packet))
    }
  },{lan,piece:6})))
  t.after(()=>players.forEach(p=>p.close()))
  const wait=async f=>until(()=>{
    for(const p of players)assert.equal(p.error,'')
    return players.every(f)
  })
  await wait(p=>p.ready)
  players.forEach(p=>p.checkIn())
  await wait(p=>p.checkedIn.every(Boolean))
  await Promise.all(players.map(p=>p.accept()))
  await wait(p=>p.state)
  async function move(a){
    const seq=players[0].evidence.sequence
    await players[players[0].state.actor].play(a)
    await wait(p=>p.evidence.sequence===seq+1)
    assert.equal(new Set(players.map(p=>p.stateHash)).size,1)
  }
  return {players,move,wait}
}
test('legacy three-seat mesh keeps its signed fixed-round opening',async t=>{
  const {players,move}=await meshFixture(t,3,false,tableOptions({maxRounds:1}))
  assert.equal(players[0].state.phase,'roll')
  await move({type:'roll'})
  assert.deepEqual(await verifyProof(players[0].export()),players[2].evidence)
})
for(const [n,lan] of [[3,true],[4,false]]) test('clock, invitation and unanimous pause on '+(lan?'LAN':'named mesh'),async t=>{
  const tick=clock(t)
  const {players,move,wait}=await meshFixture(t,n,lan,tableOptions({maxRounds:0,idleSeconds:75}))
  const host=players[0]
  assert.equal(host.state.phase,'order')
  assert.deepEqual(host.pieces,[6,0,1,2].slice(0,n))
  while(host.state.phase==='order') await move({type:'roll'})
  await assert.rejects(move({type:'openTrade'}),/unavailable/)
  await move({type:'roll'})
  const returnPhase=host.state.phase
  await move({type:'openTrade'})
  const actor=players[host.state.actor]
  assert.throws(()=>actor.chat('A question'),lan ? /Home account invitation/ : /invited account/)
  assert.ok(players.every(p=>!p.messages.length))
  for(const p of players.slice(1))p.requestPause()
  await wait(p=>p.pauseVotes.slice(1).every(Boolean))
  assert.ok(!host.paused)
  host.requestPause()
  await wait(p=>p.paused)
  tick(31)
  assert.equal(actor.offerRemaining(),30)
  await assert.rejects(actor.play({type:'decline'}),/Resume/)
  actor.resume()
  await wait(p=>!p.paused)
  tick(31)
  assert.equal(await actor.expireOffer(),true)
  await wait(p=>p.lastAction.type==='decline')
  assert.equal(host.offerRemaining(),30)
  while(host.state.phase==='offer') await move({type:'decline'})
  assert.equal(host.state.phase,returnPhase)
  while(host.state.phase!=='over') await move({type:'resign'})
  assert.deepEqual(await verifyProof(host.export()),players.at(-1).evidence)
})

async function findAuction(s,move) {
  for(let i=0;i<100 && s.state.phase!=='auction';i++)
    await move({type:{order:'roll',roll:'roll',buy:'auction',end:'end'}[s.state.phase]})
  assert.ok(s.state.auction?.live)
  assert.equal(s.auctionRemaining(),7)
}

test('solo live bidding reserves one ask and freezes the seven-second clock on pause',async t=>{
  const tick=clock(t)
  const s=await practice({names:['One','Two'],maxRounds:0,idleSeconds:0})
  t.after(()=>s.close())
  await findAuction(s,a=>s.play(a))
  const price=auctionAsk(s.state),id=s.state.auction.id
  tick(4)
  assert.equal(await s.raise(1,price+1),false)
  assert.equal(s.auctionRemaining(),3)
  await assert.rejects(s.play({type:'raise',bidder:1,price}),/consent/)
  assert.deepEqual(await Promise.all([s.raise(1,price),s.raise(0,price)]),[true,false])
  assert.equal(s.auctionRemaining(),7)
  const cash=s.state.players[1].balance
  tick(2)
  s.chat('Sold?')
  s.requestPause()
  tick(60)
  assert.equal(s.auctionRemaining(),5)
  assert.equal(await s.closeAuction(),false)
  s.resume()
  tick(4.999)
  await assert.rejects(s.play({type:'closeAuction'}),/still open/)
  tick(0.002)
  assert.equal(await s.raise(0,auctionAsk(s.state)),false)
  assert.deepEqual(await Promise.all([s.closeAuction(),s.closeAuction()]),[true,false])
  assert.equal(s.state.players[1].balance,cash-price)
  assert.equal(s.state.tiles[id].owner,1)
  assert.equal(s.auctionRemaining(),0)
  assert.deepEqual(await verifyProof(s.export()),s.evidence)
})

test('duel signs only an intended bid and closes once on the auctioneer clock',async t=>{
  const tick=clock(t)
  const wire=mockWebRTC(t)
  const host=peer({maxRounds:0}),guest=peer()
  const all=[host,guest]
  t.after(()=>all.forEach(p=>p.close()))
  await host.connect(await guest.join(await host.invite()))
  await until(()=>all.every(p=>p.ready))
  await Promise.all(all.map(p=>p.accept()))
  await until(()=>all.every(p=>p.state))
  await findAuction(host,async a=>{
    await all[host.state.actor].play(a)
    await until(()=>host.stateHash===guest.stateHash)
  })
  const actor=all[host.state.actor],bidder=all[1-host.state.actor]
  const opening=auctionAsk(host.state)
  tick(6.999)
  assert.equal(await actor.closeAuction(),false)
  tick(0.002)
  assert.equal(await actor.closeAuction(),true)
  await until(()=>all.every(p=>auctionAsk(p.state)===Math.floor(opening/2)))
  assert.ok(all.every(p=>p.auctionRemaining()===7))
  assert.equal(await actor.closeAuction(),false)
  assert.equal(await bidder.raise(bidder.me,opening),false)
  const price=auctionAsk(host.state)
  await assert.rejects(actor.raise(bidder.me,price),/own seat/)
  const packet=wire.sent.find(x=>x.m.type==='propose').m
  wire.inject(bidder.me,{...packet,parent:host.stateHash,action:{type:'raise',bidder:bidder.me,price}})
  await until(()=>/consent/.test(bidder.error))
  tick(6)
  assert.equal(await bidder.raise(bidder.me,price),true)
  await until(()=>all.every(p=>p.state.auction?.bid===price))
  assert.ok(all.every(p=>!p.bidPending && !p.error))
  tick(3)
  wire.inject(actor.me,wire.sent.find(x=>x.m.type==='bid-intent').m)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(actor.auctionRemaining(),4)
  tick(4)
  assert.equal(await bidder.closeAuction(),false)
  assert.equal(await actor.closeAuction(),true)
  assert.equal(actor.stateHash,bidder.stateHash)
  assert.deepEqual(await verifyProof(host.export()),guest.evidence)
})

test('competing mesh intents never transfer a losing bid to a new price',async t=>{
  const tick=clock(t)
  const {players,move,wait}=await meshFixture(t,4,true,tableOptions({maxRounds:0}))
  const host=players[0]
  await findAuction(host,move)
  const actor=players[host.state.actor],others=players.filter(p=>p!==actor)
  const price=auctionAsk(host.state),seq=host.evidence.sequence
  const cash=host.state.players.map(p=>p.balance)
  tick(6)
  await Promise.all(others.map(p=>p.raise(p.me,price)))
  await wait(p=>p.evidence.sequence===seq+1)
  assert.ok(players.every(p=>!p.bidPending && p.auctionRemaining()===7))
  assert.equal(host.state.auction.bid,price)
  assert.deepEqual(host.state.players.map(p=>p.balance),cash)
  const next=auctionAsk(host.state)
  assert.equal(await actor.raise(actor.me,next),true)
  await wait(p=>p.evidence.sequence===seq+2)
  tick(3)
  for(const p of players)p.requestPause()
  await wait(p=>p.paused)
  tick(15)
  actor.resume()
  await wait(p=>!p.paused)
  assert.ok(players.every(p=>p.auctionRemaining()===4))
  tick(4)
  assert.equal(await actor.closeAuction(),true)
  await wait(p=>p.evidence.sequence===seq+3)
  cash[actor.me]-=next
  assert.deepEqual(host.state.players.map(p=>p.balance),cash)
  assert.deepEqual(await verifyProof(host.export()),players.at(-1).evidence)
})
