// All tests use synthetic, offline rounds. No wallet or network is involved.
import { Worker as NodeWorker } from 'node:worker_threads'
import { resolveObjectURL } from 'node:buffer'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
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
}
