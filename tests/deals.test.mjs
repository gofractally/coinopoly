import assert from 'node:assert/strict'
import test from 'node:test'
import {peer,tableOptions,tableControls,verifyProof} from '../src/protocol.js'
import {table} from '../src/table.js'
import {createGame,applyAction} from '../src/engine.js'
import {advance,replay} from '../src/receipts.js'
import {lastPrice,fills} from '../src/share-prices.js'

const trade=to=>({type:'trade',to,give:[],take:[],giveCash:21,takeCash:1})
const delay=()=>new Promise(resolve=>setTimeout(resolve,2))
async function until(f) {
  for (let i=0;i<500;i++) { if (f()) return; await delay() }
  assert.fail('Expected the signed peers to converge')
}
const description=i=>({sdp:'a=candidate:local\r\na=fingerprint:sha-256 '+Array(32).fill('0'+i).join(':')})

// Real duel protocol and signatures. Only the ordered transport is in memory.
async function duel(t) {
  const pcs=[],wire=[]
  function channel(i) {
    return {label:'cryptopoly/v1',ordered:true,readyState:'connecting',
      send(data) {
        wire.push({i,...JSON.parse(data)})
        queueMicrotask(()=>pcs[1-i].dc.onmessage({data}))
      },
      close(){ this.readyState='closed' }}
  }
  const saved=globalThis.RTCPeerConnection
  globalThis.RTCPeerConnection=class {
    constructor(){ this.iceGatheringState='complete'; pcs.push(this) }
    createDataChannel(){ return this.dc=channel(0) }
    async createOffer(){ return {type:'offer',...description(0)} }
    async createAnswer(){ return {type:'answer',...description(1)} }
    async setLocalDescription(d) {
      this.localDescription={...d,toJSON:()=>d}
      this.signalingState=d.type==='offer'?'have-local-offer':'stable'
    }
    async setRemoteDescription(d) {
      this.remoteDescription=d
      if (d.type==='offer') this.ondatachannel({channel:this.dc=channel(1)})
      else for (const {dc} of pcs) {
        dc.readyState='open'
        queueMicrotask(()=>dc.onopen())
      }
    }
    close(){}
  }
  const host=peer({maxRounds:0,openingRoll:false}), guest=peer()
  t.after(()=>{
    host.close(); guest.close()
    if (saved) globalThis.RTCPeerConnection=saved
    else delete globalThis.RTCPeerConnection
  })
  await host.connect(await guest.join(await host.invite()))
  await until(()=>host.ready && guest.ready)
  await Promise.all([host.accept(),guest.accept()])
  await until(()=>host.state && guest.state)
  return {host,guest,wire,inject:(to,m)=>pcs[to].dc.onmessage({data:JSON.stringify(m)})}
}

// Real three-seat unanimous signing protocol, with a disposable practice roster.
async function mesh(t) {
  const names=['alice','bob','carol'], handlers=[], early=names.map(()=>[]), wire=[]
  const config=tableOptions({maxRounds:0})
  const seats=await Promise.all(names.map((_,me)=>table({
    me,config,names,id:'ab'.repeat(32),numbers:['1','2','3'],
    pcs:names.map((_,i)=>({localDescription:description(me),remoteDescription:description(i)})),
    listen(fn){ handlers[me]=fn; for (const pair of early[me]) fn(...pair) },
    send(to,m) {
      const item=structuredClone(m)
      wire.push({from:me,to,item})
      queueMicrotask(()=>handlers[to]?handlers[to](me,item):early[to].push([me,item]))
    },
    onDisconnect(){},close(){}
  },{lan:true})))
  t.after(()=>seats.forEach(p=>p.close()))
  const wait=f=>until(()=>seats.every(p=>{assert.equal(p.error,''); return f(p)}))
  await wait(p=>p.ready)
  seats.forEach(p=>p.checkIn())
  await wait(p=>p.checkedIn.every(Boolean))
  await Promise.all(seats.map(p=>p.accept()))
  await wait(p=>p.state)
  async function play(a) {
    const seq=seats[0].evidence.sequence
    await seats[seats[0].state.actor].play(a)
    await wait(p=>p.evidence.sequence===seq+1)
  }
  return {seats,wire,wait,play,inject:(from,to,m)=>handlers[to](from,m)}
}

test('private duel offers support either direction, cancellation, counter and signed replay',async t=>{
  const {host,guest,wire,inject}=await duel(t)
  const id=guest.sendDeal(trade(0))
  await until(()=>host.deals.length===1)
  assert.throws(()=>guest.answerDeal(id,true),/recipient/)
  assert.throws(()=>guest.sendDeal(trade(0)),/pending/)
  assert.throws(()=>host.sendDeal({...trade(1),from:1}),/your own seat/)
  await assert.rejects(host.play(host.deals[0]),/consent/)
  const offer=wire.find(m=>m.type==='deal-offer')
  guest.answerDeal(id,false)
  await until(()=>!host.deals.length)
  inject(0,offer)
  await delay()
  assert.equal(host.deals.length,0)
  const next=guest.sendDeal(trade(0))
  await until(()=>host.deals[0]?.id===next)
  const counter=host.sendDeal({...trade(1),giveCash:11})
  await until(()=>guest.deals[0]?.id===counter)
  assert.throws(()=>guest.answerDeal(next,true),/withdrawn/)
  assert.equal(host.export().history.length,1)
  guest.answerDeal(counter,true)
  await until(()=>host.evidence.sequence===1 && guest.stateHash===host.stateHash)
  assert.equal(host.state.actor,0)
  assert.equal(host.state.players[0].balance,990)
  assert.equal(host.state.phase,'roll')
  assert.equal(host.lastAction.type,'settleTrade')
  const stale=host.lastAction
  const other=guest.sendDeal(trade(0))
  await until(()=>host.deals[0]?.id===other)
  host.answerDeal(other,true)
  await until(()=>host.evidence.sequence===2 && guest.stateHash===host.stateHash)
  assert.equal(host.state.players[0].balance,1010)
  assert.equal(host.state.managed,0)
  assert.equal(host.deals.length,0)
  assert.deepEqual(await verifyProof(guest.export()),host.evidence)
  const signed=await replay(host.export())
  await assert.rejects(advance(signed,stale),/Stale trade/)
  const tampered=host.export()
  tampered.history[1].action.giveCash++
  await assert.rejects(replay(tampered))
  assert.ok(!JSON.stringify(host.export()).includes('deal-offer'))
})

test('the third seat sequences a private agreement without losing its turn',async t=>{
  let now=0
  t.mock.method(performance,'now',()=>now)
  const {seats,wire,wait,play,inject}=await mesh(t)
  const early=seats[2].sendDeal(trade(0))
  await until(()=>seats[0].deals.length===1)
  assert.throws(()=>seats[0].answerDeal(early,true),/opening rolls/)
  while(seats[0].state.phase==='order') await play({type:'roll'})
  assert.equal(seats[0].deals[0].id,early)
  assert.throws(()=>seats[0].answerDeal(early,true),/roll/i)
  seats[0].answerDeal(early,false)
  await wait(p=>!p.deals.length)
  const actor=seats[seats[0].state.actor]
  const [sender,recipient]=seats.filter(p=>p!==actor)
  await play({type:'roll'})
  const {phase}=actor.state
  assert.ok(['buy','end'].includes(phase))
  const balances=actor.state.players.map(p=>p.balance)
  const seq=actor.evidence.sequence
  const id=sender.sendDeal(trade(recipient.me))
  await until(()=>recipient.deals[0]?.id===id)
  const a=sender.deals[0]
  assert.equal(actor.deals.length,0)
  assert.equal(wire.filter(m=>m.item.type==='deal-offer' && m.item.action.id===id).length,1)
  inject(actor.me,recipient.me,{type:'deal-offer',action:{...a,id:'cc'.repeat(32)}})
  inject(actor.me,sender.me,{type:'deal-yes',action:a})
  inject(recipient.me,sender.me,{type:'deal-yes',action:{...a,takeCash:10}})
  await delay()
  assert.equal(sender.deals.length,1)
  assert.equal(recipient.deals.length,1)
  await assert.rejects(actor.play(a),/Both players/)
  now+=9000
  const idle=actor.idleRemaining()
  recipient.answerDeal(id,true)
  await wait(p=>p.evidence.sequence===seq+1)
  assert.equal(actor.state.turn,actor.me)
  assert.equal(actor.state.actor,actor.me)
  assert.equal(actor.state.phase,phase)
  assert.equal(actor.idleRemaining(),idle)
  assert.equal(actor.state.players[sender.me].balance,balances[sender.me]-20)
  assert.equal(actor.state.players[recipient.me].balance,balances[recipient.me]+20)
  assert.equal(actor.state.players[actor.me].balance,balances[actor.me])
  for (const p of seats) {
    assert.equal(p.deals.length,0)
    assert.deepEqual(await verifyProof(p.export()),actor.evidence)
  }
  for (const m of [...wire].filter(m=>m.item.type==='deal-ready')) inject(m.from,m.to,m.item)
  await delay()
  assert.equal(actor.evidence.sequence,seq+1)
  if(phase==='buy') await play({type:'buy'})
  await play({type:'end'})
})

// Simulate selected authoritative checkpoints for phase, expiry and fraud
// boundaries which would otherwise depend on random dice and auction prices.
function fixture(t,me=1) {
  const game=createGame(['A','B','C'],0)
  const packets=[],events=[]
  let blocked=false
  const s={me,state:game,connected:true,ready:true,exitVotes:[false,false,false],idleSeconds:120}
  const current={proof:{hash:'aa'.repeat(32)},data:{state:game}}
  const controls=tableControls(s,{state:()=>current,connected(){},closed:()=>false,blocked:()=>blocked,
    direct:(to,m)=>packets.push({to,m}),send(){},emit:e=>events.push(e),fail:assert.fail})
  controls.commit()
  t.after(()=>controls.clearDeals())
  function commit() {
    current.proof.hash=current.proof.hash==='ab'.repeat(32)?'cd'.repeat(32):'ab'.repeat(32)
    controls.commit()
  }
  return {s,controls,game,events,packets,commit,block(){blocked=true}}
}

test('quote expiry, authentication and private authorization never rely on mutable UI data',async t=>{
  let now=0
  t.mock.method(performance,'now',()=>now)
  const {s,controls,packets,events,game,block}=fixture(t)
  const id=s.sendDeal(trade(2))
  const a=packets.at(-1).m.action
  assert.equal(s.dealRemaining(id),30)
  assert.equal(events.at(-1),'deals')
  s.deals[0].giveCash=900
  const changed={...a,giveCash:900}
  controls.receive(2,{type:'deal-yes',action:changed})
  await assert.rejects(controls.checkProposal(changed),/consent/)
  await assert.rejects(controls.checkProposal(a),/consent/)
  controls.receive(0,{type:'deal-cancel',id})
  assert.equal(s.deals.length,1)
  now+=30001
  assert.equal(s.dealRemaining(id),0)
  controls.receive(2,{type:'deal-yes',action:a})
  await assert.rejects(controls.checkProposal(a),/consent/)
  assert.throws(()=>s.answerDeal(id,true),/expired/)
  assert.throws(()=>s.sendDeal({...trade(0),giveCash:9999}),/available credits/)
  s.paused=true
  assert.throws(()=>s.sendDeal(trade(0)),/Resume/)
  s.paused=false
  s.connected=false
  assert.throws(()=>s.sendDeal(trade(0)),/Connect/)
  s.connected=true
  game.players[0].out=true
  assert.throws(()=>s.sendDeal(trade(0)),/active player/)
  block()
  assert.throws(()=>s.sendDeal(trade(2)),/pending/)
})

test('only unchanged, affordable quotes survive a move, and a Yes never carries over',async t=>{
  const from=fixture(t,1), to=fixture(t,2)
  const {s,controls,game,commit}=to
  const lot={owner:1,basis:100,level:0,mortgaged:false,shares:[0,80,20]}
  function send() {
    from.game.tiles[1]={...lot}
    game.tiles[1]={...lot}
    const id=from.s.sendDeal({...trade(2),giveCash:0,giveShares:[{id:1,shares:8}],takeCash:16})
    controls.receive(1,from.packets.at(-1).m)
    assert.equal(s.deals[0]?.id,id)
    return id
  }
  for (const change of [
    ()=>game.tiles[1].level++,
    ()=>{game.tiles[1].mortgaged=true},
    ()=>{game.tiles[1].shares=[0,50,50]},
    ()=>{game.tiles[1].owner=2},
    ()=>{game.players[2].balance=1},
  ]) {
    const id=send()
    change()
    commit()
    assert.equal(s.deals.length,0)
    from.s.answerDeal(id,false)
    game.players[2].balance=1000
    from.commit()
  }
  game.phase='auction'
  const id=send()
  assert.throws(()=>s.answerDeal(id,true),/auction/)
  game.phase='offer'
  commit()
  assert.throws(()=>s.answerDeal(id,true),/pending offer/)
  game.phase='buy'
  commit()
  s.answerDeal(id,true)
  const action=to.packets.find(x=>x.m.type==='deal-yes').m.action
  await controls.checkProposal(action)
  const result=applyAction(game,action)
  assert.deepEqual(result.tiles[1].shares,[0,72,28])
  assert.equal(lastPrice(result,1),2)
  assert.deepEqual(fills(result),[{id:1,shares:8,buyer:2,seller:1,price:2,initiator:1}])
  commit()
  await assert.rejects(controls.checkProposal(action),/different move/)
  assert.equal(s.deals.length,0)
})

test('rate-limited proposals, pause and exit never authorize an unsolicited transfer',async t=>{
  const {s,controls}=fixture(t)
  for (let i=0;i<8;i++) s.answerDeal(s.sendDeal(trade(2)),false)
  assert.throws(()=>s.sendDeal(trade(2)),/wait/)
  s.exitVotes[0]=true
  assert.throws(()=>s.sendDeal(trade(2)),/exit vote/)
  const forged={...trade(2),type:'settleTrade',parent:'aa'.repeat(32),id:'ab'.repeat(32),issuedAt:Date.now(),from:1}
  await assert.rejects(controls.checkProposal(forged),/exit vote/)
  s.exitVotes[0]=false
  assert.throws(()=>controls.checkAction(forged),/consent/)
})
