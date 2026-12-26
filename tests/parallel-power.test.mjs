// Synthetic tickets only. Trace the pool's reservations while executing the
// unmodified browser worker (including the real WASM and WebCrypto checks).
import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { createPower, verifyPower } from '../src/power.js'
import { installNodeWorker } from './power.test.mjs'

installNodeWorker()
const base={
  session:'01'.repeat(32), hash:'02'.repeat(32), account:'123', index:2,
  round:{seed:'33'.repeat(32),difficulty:14,target:13,window:11}
}
const pendingRoll=index=>({...base,index,round:{...base.round,target:24}})
const aborted={name:'AbortError'}
async function until(predicate) {
  const end=performance.now()+5000
  while (!predicate()) {
    assert.ok(performance.now()<end,'Expected worker activity')
    await delay(5)
  }
}
function observe(t,cores=12) {
  const native=globalThis.Worker
  const prior=Object.getOwnPropertyDescriptor(navigator,'hardwareConcurrency')
  Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,value:cores})
  const live=new Set(), slices=[], progress=[], shares=[]
  let peak=0
  globalThis.Worker=class Trace extends native {
    constructor(url,opts) {
      super(url,opts)
      this.ranked=opts.name.endsWith('Ranked roll')
      if (this.ranked) {
        live.add(this)
        peak=Math.max(peak,live.size)
      }
    }
    postMessage(m) {
      if (m.kind==='slice') slices.push({...m,lane:this})
      super.postMessage(m)
    }
    terminate() {
      live.delete(this)
      super.terminate()
    }
  }
  const pool=createPower({ranked:true,onUpdate:m=>progress.push(m),onShare:m=>shares.push(m)})
  t.after(()=>{
    pool.stop()
    globalThis.Worker=native
    if (prior) Object.defineProperty(navigator,'hardwareConcurrency',prior)
    else delete navigator.hardwareConcurrency
  })
  return {pool,live,slices,progress,shares,get peak(){return peak}}
}
function checkRanges(slices) {
  const next=new Map()
  for (const {id,index,offset,count} of slices) {
    assert.ok(Number.isInteger(offset) && offset>=(next.get(id)??0),'nonce reservation overlap')
    assert.ok(count>0 && count<=512)
    assert.ok(offset+count<=(index===255?0xffffff:0x1000000))
    next.set(id,offset+count)
  }
}

test('ranked controller is opt-in and passive until unpaused with a valid job',async t=>{
  const trace=observe(t)
  const {pool}=trace
  await assert.rejects(pool.queue({...base,round:{...base.round,target:12}}),/13 bits/)
  await assert.rejects(pool.queue({...base,account:'1.0'}))
  pool.pause()
  const job=pool.queue(base)
  await delay(25)
  assert.equal(trace.peak,0)
  assert.equal(trace.slices.length,0)
  pool.stop()
  await assert.rejects(job,aborted)
  await assert.rejects(pool.queue(base),aborted)
})

test('parallel 13-bit search partitions the suffix and returns one independently verified proof',async t=>{
  const trace=observe(t,32)
  const {pool,slices,progress,shares}=trace
  const nonce=await pool.queue(base)
  assert.ok(trace.peak>=2 && trace.peak<=6)
  assert.ok(new Set(slices.map(m=>m.lane)).size>=2)
  assert.ok(slices.every(m=>m.index===base.index && m.account===base.account))
  checkRanges(slices)
  assert.equal(progress.filter(p=>p.phase==='done').length,1)
  const last=progress.at(-1)
  assert.equal(last.nonce,nonce)
  assert.equal(last.account,base.account)
  assert.equal(last.index,base.index)
  assert.equal(last.target,13)
  assert.ok(last.bits>=13)
  assert.ok(last.cpuMs>0 && last.cpuMs<=120000)
  assert.ok(last.elapsedMs>0 && last.attempts>0)
  assert.ok(progress.every(p=>p.workers>=1 && p.workers<=6 && [50,72].includes(p.dutyPercent)))
  if (last.bits>=base.round.difficulty) assert.ok(shares.some(m=>m.nonce===nonce))
  const reserved=slices.length
  const count=progress.length
  assert.equal(await verifyPower({...base,nonce}),true)
  assert.equal(await verifyPower({...base,account:'124',nonce}),false)
  assert.equal(slices.length,reserved)
  assert.equal(progress.length,count)
  pool.stop()
  assert.equal(trace.live.size,0)
})

test('one available lane starts the latest roll promptly, rotates the backlog and stops all work',async t=>{
  const trace=observe(t,2)
  const {pool,slices,progress}=trace
  const pending=[pool.queue(pendingRoll(2)),pool.queue(pendingRoll(3))]
  await until(()=>slices.length>=5)
  const boundary=slices.length
  pending.push(pool.queue(pendingRoll(4)))
  await until(()=>slices.length>=boundary+6)
  assert.equal(slices[boundary].index,4)
  assert.deepEqual(new Set(slices.slice(boundary,boundary+6).map(m=>m.index)),new Set([2,3,4]))
  assert.equal(trace.peak,1)
  pool.pause()
  const paused=[slices.length,progress.length]
  await delay(60)
  assert.equal(trace.live.size,0)
  assert.deepEqual([slices.length,progress.length],paused)
  pool.resume()
  await until(()=>slices.length>=paused[0]+3)
  checkRanges(slices)
  pool.stop()
  await Promise.all(pending.map(job=>assert.rejects(job,aborted)))
  assert.equal(trace.live.size,0)
  const end=slices.length
  await delay(30)
  assert.equal(slices.length,end)
})

test('controllers share the hardware cap while cancellation stays isolated',async t=>{
  const trace=observe(t,4)
  const peer=createPower({ranked:true})
  t.after(()=>peer.stop())
  const one=trace.pool.queue(pendingRoll(2))
  const two=peer.queue(pendingRoll(4))
  await until(()=>trace.slices.some(m=>m.index===4))
  trace.pool.stop()
  await assert.rejects(one,aborted)
  const at=trace.slices.length
  await until(()=>trace.slices.length>at)
  assert.ok(trace.slices.slice(at).every(m=>m.index===4))
  assert.ok(trace.peak<=2)
  peer.stop()
  await assert.rejects(two,aborted)
  assert.equal(trace.live.size,0)
})

test('ranked workers reject an unauthenticated round program and emit no share',async t=>{
  const {pool,shares,progress}=observe(t)
  await assert.rejects(pool.queue({...base,round:{...base.round,program:'00'.repeat(32)}}),/mismatch/)
  assert.deepEqual(shares,[])
  assert.equal(progress.at(-1).phase,'error')
})

test('a late host event reduces search duty, and a long pause consumes no search budget',async t=>{
  const {pool,slices,progress}=observe(t)
  const now=performance.now.bind(performance)
  let extra=0
  t.mock.method(performance,'now',()=>now()+extra)
  const job=pool.queue(pendingRoll(2))
  await until(()=>slices.length>=12)
  // Model a delayed event loop without actually blocking the test machine.
  extra+=150
  await until(()=>progress.some(m=>m.dutyPercent===50))
  pool.pause()
  const at=progress.length
  extra+=91000
  pool.resume()
  await until(()=>progress.length>at)
  assert.equal(progress.at(-1).phase,'working')
  assert.ok(progress.at(-1).elapsedMs<90000)
  pool.stop()
  await assert.rejects(job,aborted)
})

test('a stalled active search reaches the wall cap and cancels its reservations',async t=>{
  const trace=observe(t)
  const now=performance.now.bind(performance)
  let extra=0
  t.mock.method(performance,'now',()=>now()+extra)
  const job=trace.pool.queue(pendingRoll(2))
  extra=91000
  await assert.rejects(job,/work limit/)
  assert.equal(trace.live.size,0)
})
