// Psibase PoWer Play. The official miner and license are in power-wasm.js.
// Reference ABI: packages/user/PowerPlay/ui/src/miner/{engine,spin,search}.ts.
// The only game-specific inputs to native work are the chosen nonce range
// and a separate local acceptance target. The 41-byte PWP ticket is unchanged.
import { POWER_WASM } from './power-wasm.js'

// A static, self-contained worker also works in offline bundles and the
// opaque PsiDE preview. It loads no scripts, peers, tickets or network data.
const SOURCE = String.raw`
'use strict'
const clock = () => performance.now()
const bytes = hex => Uint8Array.from(hex.match(/../g), pair => parseInt(pair,16))
const hex = a => Array.from(a, b => b.toString(16).padStart(2,'0')).join('')
const utf8 = s => new TextEncoder().encode(s)
// In an opaque PsiDE iframe the document can have WebCrypto while
// its blob worker has no SubtleCrypto. The document handles only these
// fixed one-shot digests, never the worker's search loop.
let digestRequest
async function sha(b) {
  if (crypto.subtle) return new Uint8Array(await crypto.subtle.digest('SHA-256', b))
  return new Promise((resolve,reject)=>{
    digestRequest={resolve,reject}
    postMessage({kind:'sha',bytes:b})
  })
}
const u64 = n => {
  const a = new Uint8Array(8)
  new DataView(a.buffer).setBigUint64(0,n,true)
  return a
}
function bits(digest) {
  let n = 0
  for (const byte of digest) {
    if (byte) return n + Math.clz32(byte) - 24
    n += 8
  }
  return n
}
function check(test) {
  if (!test) throw Error('PoWer Play WASM integrity check failed')
}

// Always fetch memory after obtaining the address. A call can grow it.
function view(m, at, length) {
  return new Uint8Array(m.memory.buffer,at,length)
}
async function build(module,seed) {
  const stub = () => { throw Error('Round not installed') }
  const maker = (await WebAssembly.instantiate(module,{ round:{ run:stub,output_hi:stub } })).exports
  view(maker,maker.seed(),32).set(seed)
  const length = maker.make()
  check(length > 8192 && length <= 33*1024)
  const data = view(maker,maker.program(),length).slice()
  const program = hex(await sha(data))
  const compiled = await WebAssembly.compile(data)
  const imports = WebAssembly.Module.imports(compiled)
  check(imports.length === 1 && imports[0].module === 'env' &&
        imports[0].name === 'setRetval' && imports[0].kind === 'function')
  const round = (await WebAssembly.instantiate(compiled,{ env:{ setRetval(){} } })).exports
  const m = (await WebAssembly.instantiate(module,{round})).exports
  function search(ticket,first,count) {
    view(m,m.ticket(),41).set(ticket)
    const tried = m.search(first,count)
    const found = m.found()
    check(tried > 0 && tried <= count && found <= 16)
    const rows = view(m,m.results(),40*(1+found))
    const row = i => {
      const at = i*40, digest = rows.subarray(at+8,at+40)
      const nonce = new DataView(rows.buffer,rows.byteOffset+at,8).getBigUint64(0,true)
      check(nonce >= first && nonce < first + BigInt(tried))
      return { nonce:String(nonce),digest:hex(digest),bits:bits(digest) }
    }
    return { tried,best:row(0),wins:Array.from({length:found},(_,i)=>row(i+1)) }
  }
  // A verifier evaluates exactly one supplied nonce using the native
  // program and WebCrypto, independently of the miner's search function.
  async function evaluate(ticket,nonce) {
    const payload = [...ticket,...u64(nonce)]
    const a = await sha(Uint8Array.of(...utf8('powerplay/share-input/v1\0'),...payload))
    const low = round.run(new DataView(a.buffer).getBigInt64(24,true))
    const high = round.output_hi()
    return sha(Uint8Array.of(...utf8('powerplay/share-final/v1\0'),...payload,...u64(low),...u64(high)))
  }
  return { program,search,evaluate }
}

async function init(b64) {
  const binary = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
  check(hex(await sha(binary)) === 'bbbe855e3c3907face06041b14f0646836d63c608134fb88dd91a5c53c1fb77c')
  const module = await WebAssembly.compile(binary)
  check(WebAssembly.Module.imports(module).map(i=>i.module+'.'+i.name+':'+i.kind).sort().join(',') ===
        'round.output_hi:function,round.run:function')
  // Known answer from the first synthetic sample in the upstream
  // ui/src/miner/engine.test.ts (difficulty 3, nonce 5). No live ticket.
  const ticket = bytes('c3e689ac577a1dc0eb8eb1547f22c5e893b6597c27caed90bb5e0124cff295b803efcdab8967452301')
  const kat = await build(module,ticket.subarray(0,32))
  check(kat.program === '804239daa9c9304c2e4bcdd68d46767343466bbbaed8c2ca2b5cc5eb941ef9b3')
  const answer = '9917c2f400048a86c283d7d6b67a11041c1627ae532918deab72a8c65663ef34'
  check(hex(await kat.evaluate(ticket,5n)) === answer && kat.search(ticket,5n,1).best.digest === answer)
  return module
}

let moduleReady, cached, due = 0, timer, busy = false
const pending = [], checks = []
function post(j,kind,extra={}) {
  postMessage({ id:j.id,kind,...extra })
}
function status(j,phase) {
  return {phase,index:j.index,attempts:j.attempts,cpuMs:Math.round(j.cpu),
          elapsedMs:Math.round(clock()-j.started),target:j.round.target,bits:0,...j.best}
}
async function prepare(j) {
  const module = await moduleReady
  const msg = ['cryptopoly/power/v1',j.session,j.hash,j.index,j.account].join('|')
  const tag = new DataView((await sha(utf8(msg))).buffer).getUint32(0,false)
  j.first = (BigInt(j.index)<<56n) | (BigInt(tag)<<24n)
  if (j.checking && BigInt(j.nonce)>>24n !== j.first>>24n) return false
  const seed = bytes(j.round.seed)
  if (cached?.seed !== j.round.seed) cached = {seed:j.round.seed,...await build(module,seed)}
  if (j.round.program && cached.program !== j.round.program) throw Error('PoWer Play round program mismatch')
  j.engine = cached
  // The separate application ticket belongs to the reusable PWP adapter.
  // A native solo ticket and local fixture both omit ticketSeed.
  const ticketSeed = j.round.ticketSeed ? bytes(j.round.ticketSeed) : seed
  j.ticket = Uint8Array.of(...ticketSeed,j.round.difficulty,...u64(BigInt(j.account)))
  return true
}

// A ranked worker receives one finite reservation at a time. There is no
// autonomous loop in this mode. Keep the two most recent round contexts
// so interleaving two rolls doesn't rebuild the WASM program every slice.
const contexts = new Map()
async function slice(m) {
  try {
    let j = contexts.get(m.id)
    if (!j) {
      j = m
      await prepare(j)
      if (contexts.size >= 2) contexts.delete(contexts.keys().next().value)
      contexts.set(j.id,j)
    }
    check(Number.isInteger(m.offset) && m.offset >= 0 && Number.isInteger(m.count) &&
      m.count > 0 && m.count <= 512 && m.offset+m.count <= (j.index===255?0xffffff:0x1000000))
    const start = clock()
    const r = j.engine.search(j.ticket,j.first+BigInt(m.offset),m.count)
    const spent = Math.max(0.1,clock()-start)
    if (r.best.bits >= j.round.target) {
      const verified = await j.engine.evaluate(j.ticket,BigInt(r.best.nonce))
      check(hex(verified) === r.best.digest)
    }
    post(j,'slice',{...r,spent})
  } catch(e) {
    post(m,'error',{error:e.message || 'PoWer Play not available'})
  }
}

// One queue, one worker, one WASM call at a time. Proof checks take
// priority even while the user's local roll queue is paused.
function schedule() {
  if (busy) return
  clearTimeout(timer)
  if (checks.length) timer = setTimeout(step,0)
  else if (pending.some(j=>!j.paused)) timer = setTimeout(step,Math.max(0,Math.ceil(due-clock())))
}
async function step() {
  if (busy) return
  const j = checks.shift() || pending.find(j=>!j.paused)
  if (!j) return
  busy = true
  try {
    if (j.checking) {
      const ok = await prepare(j) && bits(await j.engine.evaluate(j.ticket,BigInt(j.nonce))) >= j.round.target
      post(j,'verified',{value:ok})
      return
    }
    if (!j.engine) {
      await prepare(j)
      if (j.cancelled || j.paused) return
    }
    if (j.cpu >= 19988 || j.attempts >= j.limit) throw Error('No qualifying roll proof within the work limit')
    const start = clock()
    const r = j.engine.search(j.ticket,j.first+BigInt(j.attempts),Math.min(j.chunk,j.limit-j.attempts))
    const end = clock()
    const spent = Math.max(1,end-start)
    // One slice near 7 ms, then at least 3.5 times its measured cost
    // idle. Never catch up after a stall or when resuming from pause.
    due = end + Math.ceil(3.5*spent)
    j.cpu += spent
    j.attempts += r.tried
    j.chunk = Math.max(1, Math.min(512, 2*j.chunk, Math.floor(7*r.tried/spent)))
    if (!j.best || r.best.digest < j.best.digest) j.best = r.best
    if (j.cpu > 20000) throw Error('Roll exceeded the 20-second work limit')
    for (const win of r.wins) post(j,'share',{value:{
      window:j.round.window,account:j.account,index:j.index,...win
    }})
    if (r.best.bits >= j.round.target) {
      const verify = await j.engine.evaluate(j.ticket,BigInt(r.best.nonce))
      check(hex(verify) === r.best.digest)
      j.done = true
      post(j,'done',{value:status(j,'done')})
    } else if (end-j.last >= 150) {
      j.last = end
      post(j,'update',{value:status(j,'working')})
    }
  } catch (e) {
    j.done = true
    post(j,'error',{error:e.message || 'PoWer Play not available'})
  } finally {
    if (j.done || j.cancelled) {
      const at = pending.indexOf(j)
      if (at >= 0) pending.splice(at,1)
    }
    busy = false
    schedule()
  }
}
onmessage = ({data:m}) => {
  if (m.kind === 'sha') {
    const d = digestRequest
    digestRequest = undefined
    if (m.value) d.resolve(m.value)
    else d.reject(Error('WebCrypto unavailable'))
    return
  }
  if (m.kind === 'init') {
    moduleReady = init(m.binary)
    moduleReady.catch(()=>{})
    return
  }
  if (m.kind === 'slice') return void slice(m)
  if (m.kind === 'queue' || m.kind === 'verify') {
    const j = { ...m,checking:m.kind==='verify',started:clock(),cpu:0,attempts:0,
                chunk:1,last:-Infinity,limit:m.index===255?0xffffff:0x1000000 }
    ;(j.checking ? checks : pending).push(j)
  } else {
    for (let i=pending.length-1;i>=0;--i) {
      const j = pending[i]
      if (j.id !== m.id) continue
      if (m.kind==='stop') {
        j.cancelled=true
        pending.splice(i,1)
      } else j.paused=m.kind==='pause'
    }
  }
  schedule()
}
`

const HEX = /^[0-9a-f]{64}$/
const U64 = (1n << 64n) - 1n
const hex32 = value => typeof value === 'string' && HEX.test(value)
const uint = (value, max) => Number.isInteger(value) && value >= 0 && value <= max
const u64 = value => typeof value === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(value) && BigInt(value) <= U64

function input({session,hash,index,account,round} = {}) {
  if (!hex32(session) || !hex32(hash) || !uint(index,255) || !u64(account) || account === '0' ||
      !round || !hex32(round.seed) || !uint(round.window,0xffffffff) ||
      !uint(round.difficulty,64) || round.difficulty < 4 ||
      !uint(round.target,24) || !round.target || (round.program != null && !hex32(round.program)) ||
      (round.ticketSeed != null && !hex32(round.ticketSeed))) {
    throw Error('Invalid PoWer Play roll or round')
  }
  const { seed, difficulty, window, target, program, ticketSeed } = round
  return {session,hash,index,account,round:{seed,difficulty,window,target,program,ticketSeed}}
}

let worker, idle, counter = 0
const jobs = new Map()
function digest(m,send) {
  if (!(m.bytes instanceof Uint8Array) || m.bytes.length > 122755 || !crypto.subtle) send()
  else crypto.subtle.digest('SHA-256',m.bytes).then(v=>send(new Uint8Array(v)),()=>send())
}
function close() {
  clearTimeout(idle)
  worker?.terminate()
  worker = undefined
}
function release(id) {
  jobs.delete(id)
  if (!jobs.size) {
    idle = setTimeout(close,3000)
    idle.unref?.()
  }
}
function open() {
  clearTimeout(idle)
  if (worker) return worker
  const url = URL.createObjectURL(new Blob([SOURCE],{type:'text/javascript'}))
  let w
  try {
    w = new Worker(url,{name:'Coinopoly • PoWer Play'})
  } finally {
    URL.revokeObjectURL(url)
  }
  w.onmessage = ({data:m}) => {
    if (m.kind === 'sha') {
      const send = value => { if (worker === w) w.postMessage({kind:'sha',value}) }
      digest(m,send)
      return
    }
    const j = jobs.get(m.id)
    if (!j) return
    if (m.kind === 'update') return j.update(m.value)
    if (m.kind === 'share') return j.share(m.value)
    release(m.id)
    if (m.kind === 'verified') j.resolve(m.value)
    else if (m.kind === 'done') {
      j.resolve(m.value.nonce)
      j.update(m.value)
    } else {
      j.reject(Error(m.error))
      j.update?.({phase:'error',index:j.index,error:m.error})
    }
  }
  w.onerror = w.onmessageerror = () => {
    if (worker !== w) return
    close()
    for (const j of jobs.values()) j.reject(Error('PoWer Play worker unavailable'))
    jobs.clear()
  }
  w.postMessage({kind:'init',binary:POWER_WASM})
  return worker = w
}

function submit(kind, data, context = {}) {
  return new Promise((resolve,reject) => {
    if (jobs.size >= 256) throw Error('PoWer Play queue full')
    const w = open()
    const id = ++counter
    jobs.set(id,{...context,index:data.index,resolve,reject})
    w.postMessage({...data,id,kind,paused:context.paused})
  })
}

// Supply authenticated round parameters independently of the nonce's author.
// window identifies the seed on chain. It is not an extra PWP ticket byte.
export async function verifyPower(proof) {
  let data
  try { data = input(proof) } catch { return false }
  if (!u64(proof.nonce) || BigInt(proof.nonce) === U64) return false
  return submit('verify',{...data,nonce:proof.nonce})
}

// One pool per page, including when two controllers overlap during a table
// change. The host assigns non-overlapping suffixes of the 24-bit range.
// Each lane is idle between messages. Verification uses its own queue above.
const rankedJobs = new Set(), lanes = []
const clock = () => performance.now()
const maxLanes = () => Math.min(6,Math.max(1,(Math.floor(globalThis.navigator?.hardwareConcurrency)||1)-2))
const WALL_LIMIT = 90000
let wake, retire, slowUntil=0, speed=0, previous=0, newest=0, preferNew=true
function capacity() {
  // Aim for 8192 tries in ~1.65s on a typical machine. Measure *search*
  // throughput, not core count or timer delays. Never lower the target.
  const wanted = speed ? Math.ceil(8192/(1650*speed*0.72)) : 2
  const count = Math.min(maxLanes(),Math.max(1,wanted))
  return clock()<slowUntil ? {workers:Math.ceil(count/2),dutyPercent:50} : {workers:count,dutyPercent:72}
}
function elapsed(j,now) {
  return j.activeMs + (j.inFlight ? now-j.since : 0)
}
function reserve(j,now,count) {
  if (j.started===undefined) j.started=now
  if (!j.inFlight++) j.since=now
  const offset=j.offset
  j.offset+=count
  return offset
}
function releaseLane(lane,now) {
  const j=lane.job
  if (j && !--j.inFlight) j.activeMs+=now-j.since
  lane.job=null
  return j
}
function terminate(lane) {
  releaseLane(lane,clock())
  lanes.splice(lanes.indexOf(lane),1)
  lane.worker.terminate()
}
function shutdown() {
  clearTimeout(retire)
  clearTimeout(wake)
  for (const lane of [...lanes]) terminate(lane)
}
function report(j,phase,error) {
  const {index,account,round}=j.data
  j.owner.onUpdate({phase,index,account,window:round.window,target:round.target,
    attempts:j.attempts,cpuMs:Math.round(j.cpu),elapsedMs:j.started===undefined?0:Math.round(clock()-j.started),
    bits:0,...j.best,...j.capacity,...(error?{error}: {})})
}
function rejectJob(j,error) {
  if (!rankedJobs.delete(j)) return
  for (const lane of [...lanes]) if (lane.job===j) terminate(lane)
  if (!rankedJobs.size) shutdown()
  j.reject(error)
  if (error.name!=='AbortError') report(j,'error',error.message)
}
function overBudget(j,now) {
  // At least twelve expected searches at measured throughput, bounded even
  // on slow devices. Sum worker search time across lanes. Queued and paused
  // jobs consume neither active wall time nor CPU budget.
  const expected = 2**j.data.round.target
  const cpuLimit = Math.min(120000,Math.max(20000,12*expected*j.cpu/(j.attempts||1)))
  return elapsed(j,now)>=WALL_LIMIT || j.cpu>=cpuLimit
}
function picked() {
  let latest
  const ready=[]
  for (const j of rankedJobs) {
    if (j.owner.paused || j.offset>=j.limit) continue
    ready.push(j)
    if (!latest || latest.owner!==j.owner || latest.data.index<=j.data.index) latest=j
  }
  if (!latest) return
  if (ready.length===1 || newest!==latest.id || preferNew) {
    newest=latest.id
    preferNew=false
    return latest
  }
  // Every other reservation goes to a rotating older request, even if
  // the latest roll is particularly unlucky. A new roll goes first.
  preferNew=true
  const older=ready.filter(j=>j!==latest)
  const next=older.find(j=>j.id>previous) || older[0]
  previous=next.id
  return next
}
function result(lane,m) {
  if (!lanes.includes(lane)) return
  if (m.kind==='sha') return digest(m,value=>{
    if (lanes.includes(lane)) lane.worker.postMessage({kind:'sha',value})
  })
  if (lane.job?.id!==m.id) return
  const now=clock(), j=releaseLane(lane,now)
  if (m.kind==='error') return rejectJob(j,Error(m.error))
  // Include one idle period after each measured slice, without catching up
  // after a stall. Back off under sustained event-loop or worker delays.
  lane.due=now + m.spent*(100-lane.duty)/lane.duty
  if (lane.warm && (now-lane.sent-m.spent>40 || m.spent>45)) slowUntil=now+2000
  lane.warm=true
  lane.chunk=Math.max(1,Math.min(512,lane.chunk*2,Math.floor(10*m.tried/m.spent)))
  if (!rankedJobs.has(j)) return // another lane already found this proof
  j.cpu+=m.spent
  j.attempts+=m.tried
  if (m.spent>=3) {
    const rate=m.tried/m.spent
    speed=speed ? 0.93*speed+0.07*rate : rate
  }
  if (!j.best || m.best.digest<j.best.digest) j.best=m.best
  if (overBudget(j,now)) return rejectJob(j,Error('Roll exceeded the ranked work limit'))
  const {index,account,round}=j.data
  for (const win of m.wins) {
    j.owner.onShare({window:round.window,account,index,...win})
    if (!rankedJobs.has(j)) return
  }
  if (j.best.bits>=round.target) {
    rankedJobs.delete(j)
    j.resolve(j.best.nonce)
    report(j,'done')
  } else if (now-j.last>=150) {
    j.last=now
    report(j,'working')
  }
}
function newLane() {
  const url=URL.createObjectURL(new Blob([SOURCE],{type:'text/javascript'}))
  let worker
  try { worker=new Worker(url,{name:'Coinopoly • Ranked roll'}) }
  finally { URL.revokeObjectURL(url) }
  const lane={worker,chunk:1,due:0,job:null}
  worker.onmessage=({data})=>{
    if (data.kind==='sha') return result(lane,data)
    try { result(lane,data) } finally { pump() }
  }
  worker.onerror=worker.onmessageerror=()=>{
    if (!lanes.includes(lane)) return
    const j=lane.job
    terminate(lane)
    if (j) rejectJob(j,Error('PoWer Play worker unavailable'))
    pump()
  }
  worker.postMessage({kind:'init',binary:POWER_WASM})
  lanes.push(lane)
  return lane
}
function pump() {
  clearTimeout(wake)
  clearTimeout(retire)
  const now=clock()
  for (const j of rankedJobs) if (overBudget(j,now) || (j.offset>=j.limit && !j.inFlight))
    rejectJob(j,Error('Roll exceeded the ranked work limit'))
  if (![...rankedJobs].some(j=>!j.owner.paused)) {
    if (!lanes.length) return
    retire=setTimeout(shutdown,3000)
    retire.unref?.()
    return
  }
  const plan=capacity()
  let due=Infinity
  for (let i=0;i<plan.workers;i++) {
    let lane=lanes[i]
    if (lane?.job) continue
    if (lane?.due>now) { due=Math.min(due,lane.due); continue }
    const j=picked()
    if (!j) break
    try {
      lane=lane||newLane()
      const count=Math.min(lane.chunk,j.limit-j.offset)
      const offset=reserve(j,now,count)
      lane.job=j
      lane.sent=now
      lane.duty=plan.dutyPercent
      j.capacity=plan
      lane.worker.postMessage({...j.data,kind:'slice',id:j.id,offset,count})
    } catch(e) {
      rejectJob(j,e)
      return pump()
    }
  }
  for (const j of rankedJobs) if (j.inFlight) due=Math.min(due,now+WALL_LIMIT-elapsed(j,now))
  if (due<Infinity) wake=setTimeout(()=>{
    if (clock()-due>30) slowUntil=clock()+2000
    pump()
  },Math.max(0,Math.ceil(due-clock())))
}
function rankedController(onUpdate,onShare) {
  const owner={onUpdate,onShare,paused:false,stopped:false}
  return {
    async queue(request) {
      if (owner.stopped) throw new DOMException('PoWer Play stopped','AbortError')
      const data=input(request)
      if (data.round.target<13) throw Error('Ranked roll target must be at least 13 bits')
      if (rankedJobs.size>=256) throw Error('PoWer Play queue full')
      return new Promise((resolve,reject)=>{
        rankedJobs.add({id:++counter,data,owner,resolve,reject,attempts:0,cpu:0,activeMs:0,
          inFlight:0,offset:0,last:-Infinity,
          limit:Math.min(16*2**data.round.target,data.index===255?0xffffff:0x1000000)})
        pump()
      })
    },
    pause() {
      if (owner.paused || owner.stopped) return
      owner.paused=true
      owner.pauseTime=clock()
      // Never reuse a partially searched range, even if a lane is stopped
      // between finding a candidate and reporting its result.
      for (const lane of [...lanes]) if (lane.job?.owner===owner) terminate(lane)
      if ([...rankedJobs].some(j=>!j.owner.paused)) pump()
      else shutdown()
    },
    resume() {
      if (!owner.paused || owner.stopped) return
      const gap=clock()-owner.pauseTime
      for (const j of rankedJobs) if (j.owner===owner && j.started!==undefined) j.started+=gap
      owner.paused=false
      pump()
    },
    stop() {
      owner.stopped=true
      for (const j of rankedJobs) if (j.owner===owner)
        rejectJob(j,new DOMException('PoWer Play stopped','AbortError'))
      if (rankedJobs.size) pump()
      else shutdown()
    }
  }
}

// No worker exists on import or controller creation. Only an explicit
// queue call authorizes a bounded search. Shares are notifications only.
export function createPower({ranked=false,onUpdate=()=>{},onShare=()=>{}}={}) {
  if (ranked===true) return rankedController(onUpdate,onShare)
  const owner = {}
  let paused = false
  function control(kind) {
    paused = kind === 'pause'
    for (const [id,j] of jobs) {
      if (j.owner !== owner) continue
      worker.postMessage({kind,id})
      if (kind === 'stop') {
        jobs.delete(id)
        j.reject(new DOMException('PoWer Play stopped','AbortError'))
      }
    }
    if (!jobs.size) close()
  }
  return {
    async queue(request) {
      const data = input(request)
      return submit('queue',data,{owner,paused,update:onUpdate,share:onShare})
    },
    stop() { control('stop') },
    pause() { control('pause') },
    resume() { control('resume') },
  }
}
