// All tests use synthetic, offline rounds. No wallet or network is involved.
import { Worker as NodeWorker } from 'node:worker_threads'
import { resolveObjectURL } from 'node:buffer'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { register } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createPower, verifyPower } from '../src/power.js'
import { POWER_WASM } from '../src/power-wasm.js'

// Node's worker_threads implements the same worker in an isolated thread.
// Only evaluated test code comes from the application's own static Blob.
let launches = 0
export function installNodeWorker() {
  if (typeof globalThis.Worker !== 'undefined') return
  globalThis.Worker = class TestWorker {
    constructor(url) {
      launches++
      this.ready = resolveObjectURL(url).text().then(source => {
        if (this.dead) return
        this.thread = new NodeWorker(`
          const {parentPort}=require('node:worker_threads')
          globalThis.postMessage=msg=>parentPort.postMessage(msg)
          globalThis.onmessage=null
          ;(function(){ ${source} })()
          parentPort.on('message',data=>onmessage({data}))
        `,{eval:true,execArgv:[]})
        this.thread.on('error',e=>{console.error(e);this.onerror?.(e)})
        this.thread.on('message',data=>this.onmessage?.({data}))
      })
    }
    postMessage(m) { this.ready.then(()=>this.thread?.postMessage(m)) }
    terminate() { this.dead=true; this.thread?.terminate() }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  installNodeWorker()
  const base = {
    index:0,session:'11'.repeat(32),hash:'22'.repeat(32),account:'1',
    round:{seed:'33'.repeat(32),difficulty:4,target:4,window:0},
  }
  const delay = ms => new Promise(resolve=>setTimeout(resolve,ms))

  test('passive until requested, fails closed on malformed inputs', async()=>{
    assert.equal(createHash('sha256').update(Buffer.from(POWER_WASM,'base64')).digest('hex'),
      'bbbe855e3c3907face06041b14f0646836d63c608134fb88dd91a5c53c1fb77c')
    const p = createPower()
    for (const patch of [{index:-1},{index:256},{account:'00'},{account:'18446744073709551616'},
      {hash:'abc'},{session:' '},{round:{...base.round,seed:''}},{round:{...base.round,target:0}},
      {round:{...base.round,ticketSeed:'1234'}}]) await assert.rejects(p.queue({...base,...patch}))
    for (const nonce of ['18446744073709551615','-1','01',1,null]) {
      assert.equal(await verifyPower({...base,nonce}),false)
    }
    assert.equal(launches,0)
  })

  test('official fixture with independent PWP evaluation and game nonce prefix', async t=>{
    const shares=[], updates=[]
    const p = createPower({onUpdate:m=>updates.push(m),onShare:s=>shares.push(s)})
    t.after(()=>p.stop())
    const nonce = await p.queue(base)
    const proof = {...base,nonce}
    assert.equal(await verifyPower(proof),true)
    const tag = createHash('sha256').update(['cryptopoly/power/v1',base.session,base.hash,0,1].join('|')).digest().readUInt32BE(0)
    assert.equal(BigInt(nonce)>>24n,BigInt(tag))
    assert.equal(launches,1)
    assert.equal(updates.at(-1).phase,'done')
    assert.ok(updates.at(-1).cpuMs <= 20000)
    assert.equal(updates.at(-1).nonce,nonce)
    assert.ok(shares.some(s=>s.nonce===nonce && s.bits>=4 && s.account==='1' && s.window===0))
    // First nonce in this range has two bits and is below our threshold.
    assert.equal(await verifyPower({...proof,nonce:String(BigInt(tag)<<24n)}),false)
    for (const patch of [{index:2},{hash:'33'.repeat(32)},{session:'ff'.repeat(32)},{account:'9'}]) {
      assert.equal(await verifyPower({...proof,...patch}),false)
    }
    await assert.rejects(p.queue({...base,round:{...base.round,program:'00'.repeat(32)}}), /mismatch/)
  })

  test('app ticket uses original round program but another ticket and unsigned 64-bit nonces', async t=>{
    // This exact fixture is also verified by the native PWP service test.
    const seed = 'c3e689ac577a1dc0eb8eb1547f22c5e893b6597c27caed90bb5e0124cff295b8'
    const app=Buffer.alloc(8)
    app.writeBigUInt64LE(0x0123456789abcdefn)
    const ticketSeed = createHash('sha256').update('powerplay/app-ticket/v1\0')
      .update(Buffer.from(seed,'hex')).update(app).update(Buffer.alloc(32,17))
      .update(Buffer.alloc(32,34)).digest('hex')
    assert.equal(ticketSeed,'19d4416f14aea93bcbe9f2fdc196e48aa2bbc3ee6d43cb865f9bad07175007f5')
    const data = {...base,index:203,account:'18446744073709551614',
      round:{...base.round,seed,ticketSeed,program:'804239daa9c9304c2e4bcdd68d46767343466bbbaed8c2ca2b5cc5eb941ef9b3'}}
    const p=createPower()
    t.after(()=>p.stop())
    const nonce=await p.queue(data)
    assert.equal(BigInt(nonce)>>56n,203n)
    assert.equal(await verifyPower({...data,nonce}),true)
    const known='14656573746526027779'
    assert.equal(await verifyPower({...data,nonce:known}),true)
    assert.equal(await verifyPower({...data,nonce:known,round:{...data.round,ticketSeed:undefined}}),false)
  })

  test('paused work stays paused during peer checks, resumes, and can be cancelled', async t=>{
    const updates=[]
    const p=createPower({onUpdate:m=>updates.push(m)})
    t.after(()=>p.stop())
    p.pause()
    const done=p.queue(base)
    assert.equal(await verifyPower({...base,nonce:'29881383115554841'}),true)
    await delay(30)
    assert.deepEqual(updates,[])
    p.resume()
    assert.ok(await done)
    p.pause()
    const pending=[p.queue(base),p.queue({...base,index:1})]
    p.stop()
    for (const job of pending) await assert.rejects(job,{name:'AbortError'})
    assert.equal(updates.filter(m=>m.phase==='done').length,1)
  })

  // Only these two test imports see synthetic network settings. Exercise the
  // shipped protocol in both build modes without an app switch or a live node.
  const entry=new URL('../src/protocol.js',import.meta.url).href
  const fixture='000000027ef905cd6f42a86d923fb96f89944beca3e6f9d4f1b8019dcded7ecc'
  const native='7c'.repeat(32)
  const moduleURL=source=>'data:text/javascript,'+encodeURIComponent(source)
  const config=network=>moduleURL(`export const CHAIN_ID='${network}',TEST_NETWORK=${network===fixture},NATIVE_POWER=${network===native}`)
  register(moduleURL(`
    export function resolve(id,context,next) {
      if (id==='./network.js') {
        if (context.parentURL===${JSON.stringify(entry+'?native')}) return {shortCircuit:true,url:${JSON.stringify(config(native))}}
        if (context.parentURL===${JSON.stringify(entry+'?fixture')}) return {shortCircuit:true,url:${JSON.stringify(config(fixture))}}
      }
      return next(id,context)
    }
  `))
  const {rewardSession}=await import(entry+'?native')
  const {rewardSession:fixtureSession}=await import(entry+'?fixture')
  const session='ab'.repeat(32), accounts=['18446744073709551614','2']
  const rolls=['cd'.repeat(32),'01'.repeat(32)]
  const round={window:57,app:'1091446160230449152',difficulty:14,target:13,
    seed:'c3e689ac577a1dc0eb8eb1547f22c5e893b6597c27caed90bb5e0124cff295b8',
    program:'804239daa9c9304c2e4bcdd68d46767343466bbbaed8c2ca2b5cc5eb941ef9b3'}
  // Fixed offline vectors. Both the sender and recipient verify the actual
  // WASM result, including the full decimal account above JS integer precision.
  const ticketSeeds=['15b5a17edfe266fd682e89ee9110200a4ffaf7cf8eb703e1637f76804123232f',
    'e5ff69eb35b50c5670f8cb0140fa3b8f76a65cf6db949848d1c3a8cb730b4e04',
    '5179928f4617d6bc3241a059c2e2509b256f4e08166f25a99cf1e12102c79802',
    'c452162d65ee87c4f5be50d979a976b4759b4f8e3f3ee16fed5c6670c0adc8af']
  const nonces=['50999432484753327','13195401649727557','113323407604451033','128452126102785255']
  const proveFor=(i,seat=0)=>({session,index:i,window:57,nonce:nonces[2*i+seat],hash:rolls[i]})
  const proofFor=(i,seat=0)=>({index:i,window:57,hash:rolls[i],nonce:nonces[2*i+seat],account:accounts[seat],difficulty:14,target:13})
  const keys=await Promise.all(accounts.map(()=>crypto.subtle.generateKey(
    {name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])))
  async function until(fn) {
    const deadline=performance.now()+5000
    while (!fn()) {
      assert.ok(performance.now()<deadline,'Timed out waiting for a proof event')
      await delay(5)
    }
  }
  function player(seat,{local=false,send=()=>{},prove=async()=>{},onSettle=async()=>{}}={}) {
    const s={sessionId:session,earn:true,local:false}
    const calls=[],jobs=[]
    const work=(local?fixtureSession:rewardSession)({
      s,seat,rounds:1,send,changed(){},onSettle,
      key:keys[seat].privateKey,publicKeys:keys.map(k=>k.publicKey),
      terms:{network:local?fixture:native,accounts,token:0,ante:'100000'},
      info:async()=>({now:57*420+12,room:{session,accounts,token:0,rounds:1,power:true,status:'active',started:57*420}}),
      callbacks:{verifyPower,createPower:()=>({queue(job){
        jobs.push(job)
        return local?'50999432484783612':nonces[job.index*2+seat]
      }})},
      rewards:{
        workRound(window){ calls.push(['round',window]); return round },
        prove(item){ calls.push(['prove',item]); return prove(item) },
        award(){ calls.push(['unexpected award']) }
      }
    })
    function commit(count,final=false) {
      const index=count-1
      work.commit({proof:{session,sequence:count+Number(final),final,signatures:['a','b'],
        hash:final?'aa'.repeat(32):rolls[index],balances:[500,1500]},
        action:{type:final?'exit':count?'roll':'start'},
        data:{earn:true,rolls:count,state:{phase:final?'over':'roll'}}},index)
    }
    commit(0)
    return {view:s.work,work,commit,calls,jobs}
  }

  test('each miner submits once before settlement, even the losing seat, without a pooled award',async()=>{
    const peers=[]
    let settled=0
    for (const i of [0,1]) peers.push(player(i,{
      send(packet){
        peers[1-i].work.receive(i,packet)
        peers[1-i].work.receive(i,packet) // duplicate packet delivery
      },
      onSettle:async()=>{ settled++ }
    }))
    // Seat 0 proves roll 0 before seat 1 commits it. Delivery is duplicated.
    peers[0].commit(1)
    await until(()=>peers[0].view.verified===1)
    assert.equal(peers[1].jobs.length,0)
    assert.equal(peers[1].view.verified,0)
    peers[1].commit(1)
    await until(()=>peers.every(p=>p.view.verified===2))
    assert.deepEqual(peers[0].view.lastProof,proofFor(0))
    assert.deepEqual(peers[1].view.lastProof,proofFor(0,1))
    assert.deepEqual(peers.map(p=>p.view.submitted),[1,1])
    for (const p of peers) p.commit(2)
    await until(()=>peers.every(p=>p.view.verified===4))
    assert.equal(settled,0)
    for (const p of peers) p.commit(2,true)
    await until(()=>peers[0].view.status==='settled' && peers[1].work.certificate())
    await peers[0].work.settle()
    assert.equal(settled,1)
    for (const [i,p] of peers.entries()) {
      assert.equal(p.view.submitted,2)
      assert.deepEqual(p.view.lastProof,proofFor(1,i))
      assert.equal(p.jobs.length,2)
      assert.deepEqual(p.jobs.map(job=>job.round.ticketSeed),[ticketSeeds[i],ticketSeeds[2+i]])
      assert.deepEqual(p.calls.filter(([type])=>type!=='round'),[['prove',proveFor(0,i)],['prove',proveFor(1,i)]])
      assert.deepEqual(p.work.certificate().nonces,nonces)
      assert.deepEqual(p.work.certificate().balances,[0,0])
    }
  })

  test('a peer cannot reuse another miner’s result for the same roll',async()=>{
    const p=player(0)
    p.commit(1)
    await until(()=>p.view.mine===1)
    p.work.receive(1,{type:'ticket',index:0,window:57,nonce:nonces[0]})
    await until(()=>p.view.status==='ineligible')
    assert.equal(p.view.verified,1)
    assert.equal(p.work.certificate(),null)
  })

  test('late confirmation survives an early exit without resuming play or claiming OPLY',async()=>{
    const tx=Promise.withResolvers(),sent=[]
    const p=player(0,{prove:()=>tx.promise,send:m=>sent.push(m)})
    p.commit(1)
    await until(()=>p.calls.some(([type])=>type==='prove'))
    assert.equal(p.view.lastProof,null)
    p.commit(1,true)
    tx.resolve('confirmed')
    await until(()=>p.view.submitted===1)
    assert.deepEqual(p.view.lastProof,proofFor(0))
    assert.equal(p.view.status,'ineligible')
    assert.equal(p.work.certificate(),null)
    assert.deepEqual(sent,[{type:'stop'}])
  })

  test('a rejected native proof never appears as submitted',async()=>{
    const p=player(0,{prove:async()=>{ throw Error('Round closed') }})
    p.commit(1)
    await until(()=>p.view.status==='ineligible')
    assert.equal(p.view.error,'Round closed')
    assert.equal(p.view.submitted,0)
    assert.equal(p.view.lastProof,null)
  })

  test('the fixture displays a verified proof without calling native services',async()=>{
    const p=player(0,{local:true})
    p.commit(1)
    await until(()=>p.view.mine===1)
    assert.equal(p.view.submitted,0)
    assert.deepEqual(p.view.lastProof,{...proofFor(0),nonce:'50999432484783612'})
    assert.deepEqual(p.calls,[])
  })
}
