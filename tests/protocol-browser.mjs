// Node 22+, playwright-core and a local Chrome. Optional arguments exercise
// actual local PsiDE WebAssembly and test-wallet transactions in one shared VM.
// No website, production wallet, signaling provider or STUN service is used.
import assert from 'node:assert/strict'
import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {createSandbox} from '../tools/lab.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [sdk,release]=process.argv.slice(2)
const actualNow=Date.now
let offset=0
Date.now=()=>actualNow()+offset*1000
const lab=sdk&&release ? await createSandbox(sdk,release) : null
const server=http.createServer(async(req,res)=>{
  const allowed=['/protocol.js','/chat-guard.js','/chat-safety.js','/chat-review.js','/chat-blocks.js','/chat-moderation.js','/invitations.js','/invitation-codec.js','/receipts.js','/engine.js','/bot-history.js','/share-prices.js','/events.js','/network.js','/market.js']
  const fixture=req.url.match(/^\/other-(board|exchange|pool|circuit|sets)\//)?.[1]
  const file=fixture ? req.url.slice(('/other-'+fixture).length) : req.url
  if (!allowed.includes(file)) return res.end('<!doctype html><title>WebRTC test</title>')
  res.setHeader('content-type','application/javascript')
  // Each mismatch changes just one component of the signed opening.
  if ((fixture==='circuit' || fixture==='sets') && file==='/engine.js') return res.end(`
    import * as local from '/engine.js'
    export * from '/engine.js'
    export function createGame(...args) {
      const state=local.createGame(...args)
      if (${fixture==='circuit'} && state.route) state.route=[...state.route].reverse()
      return state
    }
    export function setsFor(state) {
      const sets=local.setsFor(state)
      return ${fixture==='sets'} ? [...sets].reverse() : sets
    }
  `)
  if (fixture && file==='/engine.js') return res.end(`
    import { HISTORICAL_BOARD as local } from '/engine.js'
    export * from '/engine.js'
    const fixture = ${JSON.stringify(fixture)}
    const slot = fixture === 'board' ? 1 : local.findIndex(t=>t.kind===fixture)
    export const HISTORICAL_BOARD = local.map(t => t.id !== slot ? t :
      fixture === 'board' ? {...t,price:t.price+20} : {...t,fees:[...t.fees.slice(0,-1),999]})
  `)
  res.end(await readFile(new URL((['/network.js','/invitation-codec.js'].includes(file)?'../src':'../src')+file,import.meta.url)))
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const browser=await chromium.launch({channel:'chrome',headless:true})
const pages=[await browser.newPage(),await browser.newPage()]
const [a,b]=pages
const wait=async condition=>Promise.all(pages.map(p=>p.waitForFunction(condition,null,{timeout:10000})))
const errors=[]
let paid=0

async function wallet(actor,method,data) {
  if (method==='info') {
    const [user,account,json]=await lab.call(actor,'inspect',{session:data})
    return {...JSON.parse(json),user,account}
  }
  if (method==='join') return lab.call(actor,method,data,row=>{
    assert.equal(row.user,actor)
    assert.equal(row.token,1)
    assert.equal(row.units,'10000')
    assert.equal(row.to.beneficiary,'oply')
    paid++
    return true
  })
  if (method==='confirm') return lab.call(actor,method,data)
  if (method==='submit') {
    const {final,...proof}=data
    return lab.call(actor,method,{...proof,closing:final})
  }
  assert.ok(['claim','cancel','respond','finalize'].includes(method))
  return lab.call(actor,method,{session:data})
}

async function start(mismatch=false,choices=[4,4],circuit=false) {
  for (const [i,p] of pages.entries()) {
    await p.evaluate(async ({i,funded,mismatch,piece,circuit})=>{
      window.s?.close()
      const other=mismatch && mismatch!=='piece' && i===1
      const protocol=window.protocol=await import(other?'/other-'+mismatch+'/protocol.js':'/protocol.js')
      window.bot=(await import('/engine.js')).botAction
      window.escrow=funded ? Object.fromEntries(
        ['info','join','submit','claim','cancel','respond','finalize'].map(k=>[k,data=>window.wallet(k,data)])
      ) : null
      if (funded) {
        const source = other ? '/other-'+mismatch+'/network.js' : '/network.js'
        const {bindNetwork}=await import(source)
        bindNetwork((await window.escrow.info('')).network)
      }
      if (funded) window.escrow.confirm=(session,sequence,hash)=>window.wallet('confirm',{session,sequence,hash})
      const rules=circuit||mismatch==='circuit'||mismatch==='sets' ? {openingRoll:true} : {}
      window.s=protocol.peer({name:['Alice','Bob'][i],piece,maxRounds:2,ante:1,escrow:window.escrow,...rules},
        {onChange(s,event){ if(event==='error' && !mismatch) console.error(s.status) }})
    },{i,funded:!!lab,mismatch,piece:choices[i],circuit})
    await assert.rejects(p.evaluate(()=>s.funded?s.fund():s.accept()),/Connect/)
  }
  const before=paid
  const offer=await a.evaluate(()=>s.invite())
  if (!mismatch) {
    const altered=JSON.parse(Buffer.from(offer.slice(4),'base64').toString())
    altered.cfg.preset='ipo'
    const forced='CP1.'+Buffer.from(JSON.stringify(altered)).toString('base64')
    await assert.rejects(b.evaluate(o=>s.join(o),forced),/settings|practice/)
    assert.equal(paid,before)
  }
  let answer=await b.evaluate(o=>s.join(o),offer)
  if (mismatch==='piece') {
    const altered=JSON.parse(Buffer.from(answer.slice(4),'base64').toString())
    const encode=()=> 'CP1.'+Buffer.from(JSON.stringify(altered)).toString('base64')
    altered.seat.piece=7
    await assert.rejects(a.evaluate(o=>s.connect(o),encode()),/piece/)
    altered.seat.piece=1
    answer=encode()
  }
  await a.evaluate(o=>s.connect(o),answer)
  if (mismatch) {
    await wait(()=>s.error.includes('different terms'))
    for (const page of pages) {
      assert.ok(await page.evaluate(()=>!s.ready && !s.connected && !s.state))
      await assert.rejects(page.evaluate(()=>s.funded?s.fund():s.accept()),/Connect/)
    }
    assert.equal(paid,before)
    console.log('Changing the '+mismatch+' terms blocked both WebRTC peers before any payment.')
    return
  }
  await wait(()=>s.ready && s.connected && !s.state)
  assert.equal(paid,before)
  const expected=choices[0]===choices[1]?[choices[0],choices[0]===0?1:0]:choices
  for (const page of pages) {
    const ids=await page.evaluate(()=>[s.pieces,s.export().meta.pieces])
    assert.deepEqual(ids,[expected,expected])
  }
  await a.evaluate(()=>s.funded?s.fund():s.accept())
  assert.ok(!await a.evaluate(()=>s.state))
  await b.evaluate(()=>s.funded?s.fund():s.accept())
  await wait(()=>s.state)
  for (const page of pages) assert.deepEqual(await page.evaluate(()=>s.export().meta.pieces),expected)
  if (lab) assert.equal(paid,before+2)
}

async function step() {
  const actor=await a.evaluate(()=>s.state.actor)
  const other=1-actor
  await assert.rejects(pages[other].evaluate(()=>s.play({type:'roll'})))
  await pages[actor].evaluate(()=>s.play(bot(s.state)))
  const proofs=await Promise.all(pages.map(p=>p.evaluate(()=>s.evidence)))
  assert.deepEqual(proofs[0],proofs[1])
}

try {
  for (const [i,p] of pages.entries()) {
    p.on('console',msg=>{ if (msg.type()==='error') {errors.push(msg.text()); console.error(i,msg.text())} })
    p.on('pageerror',err=>errors.push(err.message))
    if (lab) await p.exposeFunction('wallet',(method,data)=>wallet(['alice','bob'][i],method,data))
    await p.goto('http://127.0.0.1:'+server.address().port+'/')
  }
  const variants=['board','exchange','pool']
  for (const key of [...variants,'circuit','sets']) await start(key)
  await start('piece')
  await start()
  await a.evaluate(()=>s.exit())
  await b.waitForFunction(()=>s.exitVotes[0])
  await b.evaluate(()=>s.declineExit())
  await wait(()=>!s.finished && !s.exitVotes.some(Boolean) && !s.evidence.final)
  for (let n=0; n<100 && !await a.evaluate(()=>s.state.phase==='over'); n++) await step()
  await wait(()=>s.state.phase==='over')
  await a.evaluate(()=>s.exit())
  await b.waitForFunction(()=>s.exitVotes[0])
  await b.evaluate(()=>s.exit())
  await wait(()=>s.finished)
  const proofs=await Promise.all(pages.map(p=>p.evaluate(()=>protocol.verifyProof(s.export(),s.sessionId))))
  assert.deepEqual(proofs[0],proofs[1])
  assert.equal(proofs[0].final,true)
  await assert.rejects(b.evaluate(async()=>{
    const file=s.export()
    file.meta.pieces.reverse()
    await protocol.verifyProof(file,s.sessionId)
  }),/signature/)
  for (const key of variants) await assert.rejects(b.evaluate(async key=>{
    const other=await import('/other-'+key+'/protocol.js')
    await other.verifyProof(s.export(),s.sessionId)
  },key),/signature|board/i)
  console.log('Both browsers verified the full game, all '+proofs[0].sequence+' updates and the same final proof.')
  if (lab) {
    await wait(()=>s.room?.status==='settled')
    for (const p of pages) await p.evaluate(()=>s.claim())
    const balances=lab.snapshot().balances
    assert.equal(balances.alice+balances.bob,2000000)
    console.log('Both test wallets claimed their on-chain payouts. No units lost.')
    await start(false,[2,4],true)
    const genesis=await a.evaluate(()=>s.export())
    for (const key of ['circuit','sets']) await assert.rejects(b.evaluate(async key=>{
      const other=await import('/other-'+key+'/protocol.js')
      await other.verifyProof(s.export(),s.sessionId)
    },key),/signature|board/i)
    // Interrupt just the return signature. The other seat has the
    // completed proof, the proposer still holds its previous checkpoint.
    assert.equal(await a.evaluate(()=>s.state.actor),0)
    await b.evaluate(()=>{
      const original=RTCDataChannel.prototype.send
      RTCDataChannel.prototype.send=function(data){
        if(typeof data==='string' && JSON.parse(data).type==='ack'){
          RTCDataChannel.prototype.send=original
          return
        }
        return original.call(this,data)
      }
    })
    await a.evaluate(()=>{ window.pendingRoll=s.play(bot(s.state)).catch(()=>{}) })
    await b.waitForFunction(()=>s.evidence.sequence===1)
    const latest=await b.evaluate(()=>s.export())
    assert.equal(await a.evaluate(()=>s.evidence.sequence),0)
    assert.equal(latest.proof.signatures.length,2)
    await b.evaluate(()=>protocol.verifyProof(s.export(),s.sessionId))
    console.log('Dropped return signature. Proposer at #0, second browser holds both valid signatures for #1.')
    const id=genesis.proof.session
    await Promise.all(pages.map(p=>p.evaluate(()=>s.close())))
    await a.evaluate(async bundle=>{
      window.s=await protocol.recover(bundle,escrow)
      await s.dispute()
    },genesis)
    const deadline=await a.evaluate(()=>s.room.deadline)
    await assert.rejects(a.evaluate(()=>s.finalize()))
    offset+=60
    await b.evaluate(async id=>{
      const bundle=protocol.backups().find(item=>item.session===id).bundle
      window.s=await protocol.recover(bundle,escrow)
      await s.dispute()
    },id)
    const room=await b.evaluate(()=>s.room)
    for (const page of pages) assert.deepEqual(await page.evaluate(()=>s.pieces),[2,4])
    assert.equal(room.sequence,latest.proof.sequence)
    assert.equal(room.responded,2)
    await assert.rejects(a.evaluate(p=>s.confirmClaim(p.session,p.sequence,p.hash),genesis.proof),/claim changed/i)
    await a.evaluate(p=>s.confirmClaim(p.session,p.sequence,p.hash),latest.proof)
    assert.equal(await a.evaluate(()=>s.room.responded),3)
    assert.equal(await a.evaluate(()=>s.room.deadline),room.deadline)
    assert.ok(room.deadline>deadline)
    const state=await a.evaluate(async()=>{
      await s.refresh()
      return {cash:s.settlementBalances,local:s.evidence.sequence}
    })
    assert.deepEqual(state.cash,latest.proof.balances)
    assert.equal(state.local,genesis.proof.sequence)
    await assert.rejects(a.evaluate(bundle=>s.submit(bundle),genesis))
    offset+=301
    await b.evaluate(()=>s.finalize())
    for (const p of pages) await p.evaluate(()=>s.claim())
    const after=lab.snapshot().balances
    assert.equal(after.alice+after.bob,2000000)
    console.log('Recovered both seats after disconnect. Newer evidence extended the VM deadline and both seats claimed.')
  }
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  lab?.close()
  Date.now=actualNow
  server.close()
}
