// Run with Chrome and PLAYWRIGHT_MODULE pointing at playwright-core/index.mjs.
// Only loopback static modules and local WebRTC. No signaling service or wallet.
import { readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import assert from 'node:assert/strict'
import { verifyProof } from '../src/receipts.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const server=http.createServer(async (req,res)=>{
  if (!/^\/(lan|table|protocol|receipts|engine|auction|agent-bid|relay|events|network|market|invitations|invitation-codec|solo-save)\.js$/.test(req.url))
    return res.end('<!doctype html><title>Local auction test</title>')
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
    const {peer,verifyProof}=await import('/protocol.js')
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
    const refused=async promise=>promise.then(()=>{throw Error('Unexpected acceptance')},()=>{})
    const original=RTCDataChannel.prototype.send
    let deferAmount=0, deferred=0
    RTCDataChannel.prototype.send=function(data) {
      const frame=JSON.parse(data),item=frame.item||frame
      // The proposal overtakes its author's final bid. The other seats must
      // keep the proposal unsigned until the missing bid actually arrives.
      if (item.type==='auctionBid' && item.final && item.amount===deferAmount) {
        deferred++
        setTimeout(()=>original.call(this,data),160)
        return
      }
      return original.call(this,data)
    }
    for (const n of [4,2]) {
      const players=[],marketMode=n===4
      const callbacks={liveAuction:true,onChange(s,event) {
        if (event==='error') problems.push(s.error)
      },onError:e=>problems.push(e.message)}
      if (marketMode) {
        const links=Array.from({length:n},(_,i)=>lan({
          name:'Player'+i,count:n,maxRounds:8,marketMode:i===0
        },{...callbacks,onTable:s=>{players[i]=s}}))
        const invites=await links[0].host()
        const answers=await Promise.all(links.slice(1).map((l,j)=>l.join(invites[j])))
        for (const answer of answers.reverse()) await links[0].connect(answer)
      } else {
        const a=peer({name:'Alice',maxRounds:8},callbacks)
        const b=peer({name:'Bob'},callbacks)
        players.push(a,b)
        await a.connect(await b.join(await a.invite()))
      }
      await wait(()=>players.filter(s=>s.ready).length===n)
      if (marketMode) {
        players.forEach(s=>s.checkIn())
        await wait(()=>players.every(s=>s.checkedIn.every(Boolean)))
      }
      await Promise.all(players.map(s=>s.accept()))
      await wait(()=>players.every(s=>s.state && s.liveAuction))
      const host=players[0]
      const move=async action=>{
        const seq=host.evidence.sequence
        await players[host.state.actor].play(action)
        await wait(()=>players.every(s=>s.evidence.sequence===seq+1 && s.stateHash===host.stateHash))
      }
      while (host.state.phase!=='buy') {
        const options=legalActions(host.state)
        const choice=['roll','end'].map(type=>options.find(x=>x.type===type)).find(Boolean)
        check(choice,'No property offered')
        await move(choice)
      }
      await move({type:'auction'})
      const opening=host.stateHash, actor=players[host.state.actor],id=host.auction.id
      check(players.every(s=>s.auction.hash===opening),'Unbound opening')
      const bids=players.map((_,i)=>220+10*i)
      await refused(actor.play({type:'bid',amount:222}))
      await refused(actor.play({type:'pass'}))
      await refused(actor.play({type:'award',bids}))
      players.forEach((s,i)=>s.bid(bids[i]))
      await wait(()=>players.every(s=>s.auction.bids.join()===bids.join()))
      check(players.every(s=>s.stateHash===opening && s.auction.high===n-1),'Bids modified the ledger')
      if (marketMode) {
        const buyer=players[1]
        await refused(buyer.submitOrder({seat:1,id:1,quantity:1,limit:950}))
        const trade=await buyer.submitOrder({seat:1,id:1,quantity:1,limit:20})
        check(trade.filled,'Market trade blocked by live auction')
        await wait(()=>players.every(s=>s.stateHash===host.stateHash && s.stateHash!==opening))
        check(players.every(s=>s.auction.hash===opening && s.auction.bids.join()===bids.join()),
          'A crossing trade erased the opening or the bids')
      }
      const before=deferred
      deferAmount=bids[actor.me]
      players.forEach(s=>s.bid(0))
      await wait(()=>players.every(s=>s.lastAction?.type==='award' && !s.auction))
      check(deferred>=before+n-1,'Did not exercise delayed bids')
      check(players.every(s=>s.lastAction.bids.join()===bids.join() && s.state.tiles[id].owner===n-1),
        'The wrong seat won the auction')
      await Promise.all(players.map(s=>s.exit()))
      await wait(()=>players.every(s=>s.finished))
      const file=host.export()
      check(players.every(s=>JSON.stringify(s.export())===JSON.stringify(file)),'Different proofs')
      check(file.meta.liveAuction && file.proof.final,'Missing signed live-auction rules')
      await verifyProof(file)
      files.push(file)
      players.forEach(p=>p.close())
      console.log(n+' seats confirmed the award, including off-turn bids and delayed delivery')
    }
    return files
  })
  for (const file of files) {
    assert.equal((await verifyProof(file)).final,true)
    const changed=structuredClone(file)
    changed.history.find(x=>x.action?.type==='award').action.bids[0]++
    await assert.rejects(verifyProof(changed))
    const downgrade=structuredClone(file)
    delete downgrade.meta.liveAuction
    await assert.rejects(verifyProof(downgrade))
  }
  if (process.argv[2]) await writeFile(process.argv[2],JSON.stringify(files[0],null,2)+'\n')
} finally {
  await browser.close()
  server.close()
}
