// Run with Chrome and PLAYWRIGHT_MODULE pointing at playwright-core/index.mjs.
// Only loopback static modules and local WebRTC. No signaling service or wallet.
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import assert from 'node:assert/strict'
import { verifyProof } from '../src/receipts.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const server=http.createServer(async (req,res)=>{
  if (!/^\/(lan|table|protocol|receipts|engine|auction|agent-bid|relay|events|network|market|invitations|invitation-codec|solo-save)\.js$/.test(req.url))
    return res.end('<!doctype html><title>Local market test</title>')
  res.setHeader('content-type','application/javascript')
  res.end(await readFile(new URL('../src'+req.url,import.meta.url)))
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
  const page=await browser.newPage()
  page.on('pageerror',e=>console.error(e.message))
  page.on('console',msg=>console.log(msg.text()))
  await page.goto('http://127.0.0.1:'+server.address().port)
  const files=await page.evaluate(async()=>{
    const {practice,restorePractice,peer,verifyProof}=await import('/protocol.js')
    const {lan}=await import('/lan.js')
    const {legalActions}=await import('/engine.js')
    const check=(x,reason)=>{ if (!x) throw Error(reason) }
    const files=[],problems=[]
    const wait=async test=>{
      for (let i=0;i<1200;i++) {
        check(!problems.length,problems.join(' / '))
        if (test()) return
        await new Promise(done=>setTimeout(done,15))
      }
      throw Error('Timeout at '+test)
    }
    const move=s=>['roll','buy','auction','pass','end'].map(type=>
      legalActions(s.state).find(x=>x.type===type)).find(Boolean)
    const order=i=>({seat:i,id:1,quantity:1,limit:40.03})
    const first=await practice({marketMode:true,maxRounds:2,names:['Solo','Bot'],autoSave:true})
    await first.submitOrder(order(0))
    while (first.state.turn===0) await first.play(move(first))
    const saved=first.export()
    first.close()
    const restored=await restorePractice()
    check(restored.marketMode && !restored.queuedOrder && restored.stateHash===saved.proof.hash,
      'Only signed market batches should resume')
    check(restored.tradeRemaining()>0 && restored.tradeRemaining()<=5000,'A reload reset the trade clock')
    await restored.submitOrder({...order(0),id:3}).then(()=>{throw Error('Trade too early after reload')},()=>{})
    await restored.play(move(restored))
    await restored.exit()
    await verifyProof(restored.export())
    check(!(await restorePractice()),'Saved market table survived signed exit')
    restored.close()
    const send=RTCDataChannel.prototype.send
    const sent=new Map()
    let corrupt=false,corruptions=0,onOpening,onRoll,actorReveals=0
    RTCDataChannel.prototype.send=function(data) {
      const frame=JSON.parse(data),item=frame.item || frame
      if (onRoll && item.type==='reveal' && actorReveals--===0) {
        // Trigger a trade after a remote roll starts, before the outstanding
        // dice contribution arrives. A reveal can overtake neither the trade
        // nor the existing order commitments.
        onRoll()
        onRoll=null
        setTimeout(()=>send.call(this,data),140)
        return
      }
      if (item.type?.startsWith('order')) {
        const key=item.parent
        const stage=sent.get(key) || {commit:0,agree:0,open:0}
        if (item.type==='orderCommit') stage.commit++
        if (item.type==='orderAgree') stage.agree++
        if (item.type==='orderOpen') {
          if (onOpening) { onOpening(); onOpening=null }
          check(stage.commit>0 && stage.agree>0,'Opening sent before approval')
          stage.open++
          if (corrupt) {
            corrupt=false
            corruptions++
            item.salt='a'.repeat(64)
            return send.call(this,JSON.stringify(frame))
          }
        }
        sent.set(key,stage)
      }
      return send.call(this,data)
    }
    for (const [code,n] of [[true,2],[false,2],[false,3],[false,4]]) {
      const players=[],events=[]
      const callbacks={
        onChange(s,event) {
          if (event==='error') { problems.push(s.error); console.log(s.me,s.error) }
          if (event==='market-forfeit') problems.push('Unattributed alteration caused forfeit')
          events.push(event)
        },
        onError(e) { problems.push(e.message) }
      }
      if (code) {
        const a=peer({name:'Alice',marketMode:true,maxRounds:1},callbacks)
        const b=peer({name:'Bob'},callbacks)
        players.push(a,b)
        await a.connect(await b.join(await a.invite()))
        corrupt=true
      } else {
        const links=Array.from({length:n},(_,i)=>lan({
          name:'Player'+i,count:n,maxRounds:1,marketMode:i===0
        },{...callbacks,onTable:s=>{players[i]=s}}))
        const invites=await links[0].host()
        const answers=await Promise.all(links.slice(1).map((l,j)=>l.join(invites[j])))
        check(links.every(l=>l.marketMode),'LAN did not adopt host market')
        for (const answer of answers.reverse()) await links[0].connect(answer)
        if (n===3) corrupt=true
      }
      await wait(()=>players.filter(s=>s.ready).length===n)
      if (!code) {
        players.forEach(s=>s.checkIn())
        await wait(()=>players.every(s=>s.checkedIn.every(Boolean)))
      }
      await Promise.all(players.map(s=>s.accept()))
      await wait(()=>players.every(s=>s.state?.marketMode))
      const timeout=async promise=>{
        let timer
        try {
          return await Promise.race([promise,new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error('Stalled: '+JSON.stringify(players.map(s=>[s.error,s.missingReveals])))),14000)
          })])
        } finally { clearTimeout(timer) }
      }
      const submitted=await timeout(Promise.all(players.map((s,i)=>s.submitOrder(order(i)))))
      check(submitted.every((o,i)=>o?.seat===i && o.filled),'Order not executed')
      await wait(()=>players.every(s=>s.evidence.sequence===1 && !s.orderPending))
      check(players.every(s=>s.marketVersion===2 && s.tradeRemaining()>0),'Missing per-seat trade clock')
      await players[1].submitOrder({...order(1),id:3}).then(
        ()=>{throw Error('Cross-property cooldown missing')},()=>{})
      await wait(()=>players.every(s=>!s.tradeRemaining()))
      let late
      onOpening=()=>{late=players[0].submitOrder({...order(0),id:2})}
      const off=await timeout(players[1].submitOrder({...order(1),quantity:-1,limit:.01}))
      check(off?.seat===1 && off?.filled,'Off-turn sale did not clear')
      check((await timeout(late))?.filled,'Trade during a sealed pass was lost')
      await wait(()=>players.every(s=>s.evidence.sequence===3 && s.state.phase==='roll'))
      check(players.every(s=>s.tradeRemaining(1)>0 && (n===2 || !s.tradeRemaining(2))),'Cooldown charged unaffected seat')
      await wait(()=>!players[1].tradeRemaining())
      let during
      actorReveals=code?0:n-1
      onRoll=()=>{during=players[1].submitOrder(order(1))}
      await timeout(players[0].play({type:'roll'}))
      check((await timeout(during))?.filled,'Trade during roll was lost')
      await wait(()=>players.every(s=>s.evidence.sequence===5 && !s.orderPending))

      const host=players[0]
      for (let k=0;k<120 && host.state.phase!=='over';k++) {
        const s=players[host.state.actor],action=move(s)
        await timeout(s.play(action))
        await wait(()=>players.every(p=>p.evidence.sequence===k+6 && p.stateHash===host.stateHash))
        check(players.every(p=>!p.orderPending && !p.queuedOrder),'Stale submission')
      }
      check(host.state.phase==='over','Table did not finish')
      await Promise.all(players.map(s=>s.exit()))
      await wait(()=>players.every(s=>s.finished))
      const file=host.export()
      check(players.every(s=>JSON.stringify(s.export())===JSON.stringify(file)),'Different signed files')
      check(file.meta.marketMode && file.meta.terms.marketMode && file.proof.final,'Missing market metadata')
      check(file.meta.marketVersion===2 && file.history[2].tradeWitness.previous[0].sequence===1,
        'Missing link to previous fill')
      const ends=file.history.filter(e=>e.action?.type==='market')
      check(ends.length===4 && ends[0].action.orders.every((o,i)=>o?.seat===i),'Missing off-turn order')
      check([1,0,1].every((seat,k)=>ends[k+1].action.orders.every((o,i)=>i===seat?o?.seat===seat:o===null)),
        'Outstanding trade changed an already sealed pass')
      check(ends[2].action.orders[0].id===2 && file.history[4].action.type==='roll','Trade or roll was reordered')
      check(ends.every(e=>e.batch.signatures.length===n),'Missing signed list')
      files.push(file)
      players.forEach(p=>p.close())
      console.log((code?'Duel':'LAN')+' '+n+' seats, '+ends.length+' signed batches, retry '+events.includes('reveal-wait'))
    }
    check(corruptions===2,'Retry simulation did not run')
    return files
  })
  for (const file of files) assert.equal((await verifyProof(file)).final,true)
} finally {
  await browser.close()
  server.close()
}
