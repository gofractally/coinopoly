import assert from 'node:assert/strict'
import test from 'node:test'
import { practice, peer, verifyProof } from '../src/protocol.js'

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
  const s=await practice({names:['One','Two'],idleSeconds:0})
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
  for (let i=0;i<102;i++) s.chat(String(i))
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
    async createOffer() { return {type:'offer',sdp:'a=candidate:mock'} }
    async createAnswer() { return {type:'answer',sdp:'a=candidate:mock'} }
    async setLocalDescription(d) {
      this.localDescription={...d,toJSON:()=>d}
      this.signalingState=d.type==='offer'?'have-local-offer':'stable'
    }
    async setRemoteDescription(d) {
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
  guest.chat('Off turn')
  await until(()=>host.messages.length===1)
  assert.equal(host.idleRemaining(),63)
  host.chat('My turn')
  await until(()=>guest.messages.length===2)
  assert.equal(host.idleRemaining(),75)
  assert.equal(guest.idleRemaining(),75)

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
  guest.chat('Still considering')
  await until(()=>host.messages.length===3)
  assert.equal(guest.offerRemaining(),20)
  tick(20)
  assert.equal(await host.expireOffer(),false)
  await assert.rejects(guest.play({type:'accept'}),/expired/)
  assert.equal(await guest.expireOffer(),true)
  await until(()=>host.stateHash===guest.stateHash)
  assert.equal(host.lastAction.type,'decline')
  assert.deepEqual(host.state.players.map(p=>p.balance),[1000,1000])

  const prior=wire.sent.find(({m})=>m.type==='chat').m
  wire.inject(0,prior)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(host.messages.length,3)
  assert.equal(host.error,'')
  wire.inject(0,{...prior,seat:0,parent:host.stateHash})
  await until(()=>/sender/.test(host.error))
  assert.equal(host.messages.length,3)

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
