// Loopback only. Peer and LAN use their actual offer/answer flows. The named
// group case injects ephemeral account labels into a real, direct RTC mesh.
// There is no Home login, wallet, STUN, relay, balance or work search.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser=await chromium.launch({channel:'chrome'})
try {
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',e=>console.log(e.text()))
 await page.route('http://localhost/**',async route=>{
   const path=new URL(route.request().url()).pathname
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Market test</title>'})
   if(!/^\/[a-z-]+\.js$/.test(path))return route.abort()
   return route.fulfill({contentType:'application/javascript',body:await readFile(new URL('../src'+path,import.meta.url))})
 })
 await page.goto('http://localhost/')
 await page.evaluate(async ()=>{
   const {peer,tableOptions,gather,verifyProof}=await import('/protocol.js')
   const {table}=await import('/table.js')
   const {lan}=await import('/lan.js')
   const {random}=await import('/receipts.js')
   const {marketQuote}=await import('/engine.js')
   const ck=(ok,msg)=>{if(!ok)throw Error(msg)}
   const names=['alice','bob','carol','dave']
   const options={maxRounds:12,openingRoll:true,idleSeconds:120}
   const now=performance.now.bind(performance)
   let offset=0
   performance.now=()=>now()+offset
   for(const [kind,n] of [['duel',2],['lan',3],['named',4]]){
     const p=[],failures=[],direct=[],captured=[]
     function onChange(s,event){if(event==='error') failures.push(s.error)}
     const wait=async f=>{
       for(let i=0;i<900;i++){
         if(failures.length)throw Error(failures.join(', '))
         if(f())return
         await new Promise(r=>setTimeout(r,8))
       }
       throw Error('Peers stalled at '+JSON.stringify(p.map(x=>[x.state?.phase,x.evidence?.sequence,x.status,x.error])))
     }
     if(kind==='duel'){
       p.push(peer({...options,name:names[0]},{onChange}),peer({name:names[1]},{onChange}))
       await p[0].connect(await p[1].join(await p[0].invite()))
     }else if(kind==='lan'){
       const code=names.slice(0,n).map((name,i)=>lan({...options,name,count:n},{onChange,onError:e=>failures.push(e.message),onTable:s=>{p[i]=s}}))
       const invites=await code[0].host()
       for(let i=1;i<n;i++)await code[0].connect(await code[i].join(invites[i-1]))
     }else{
       const id=random(),cfg=tableOptions(options)
       const links=Array.from({length:n},(_,i)=>Array(n)),pcs=links.map(()=>Array(n))
       for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
         const a=pcs[i][j]=new RTCPeerConnection({iceServers:[]})
         const b=pcs[j][i]=new RTCPeerConnection({iceServers:[]})
         b.ondatachannel=e=>links[j][i]=e.channel
         links[i][j]=a.createDataChannel('test',{ordered:true})
         await a.setLocalDescription(await a.createOffer())
         await b.setRemoteDescription(await gather(a))
         await b.setLocalDescription(await b.createAnswer())
         await a.setRemoteDescription(await gather(b))
       }
       await wait(()=>names.every((_,i)=>names.every((_,j)=>i===j||links[i][j]?.readyState==='open')))
       const listeners=[],early=links.map(()=>[])
       function send(me,to,m){links[me][to].send(JSON.stringify(m))}
       for(const [me,row] of links.entries())row.forEach((c,j)=>c.onmessage=({data})=>{
         const msg=[j,JSON.parse(data)]
         if(listeners[me])listeners[me](...msg)
         else early[me].push(msg)
       })
       p.push(...await Promise.all(names.map((_,me)=>{
         direct[me]=(to,m)=>send(me,to,m)
         return table({me,id,names,pcs:pcs[me],config:cfg,numbers:names.map((_,i)=>String(i+1)),
           instances:names.map((_,i)=>String(i).repeat(16)),close(){pcs[me].forEach(pc=>pc.close())},
           listen(fn){listeners[me]=fn;early[me].forEach(msg=>fn(...msg))},onDisconnect(){},
           send(to,m){if(m.type==='market-intent')captured.push({me,to,m});send(me,to,m)}
         },{callbacks:{onChange}})
       })))
     }
     try {
       const host=p[0],all=f=>p.filter(Boolean).length===n&&p.every(f)
       await wait(()=>all(s=>s.ready))
       if(kind!=='duel'){
         p.forEach(s=>s.checkIn())
         await wait(()=>all(s=>s.checkedIn.every(Boolean)))
       }
       await Promise.all(p.map(s=>s.accept()))
       await wait(()=>all(s=>s.state))
       const root=p[0]
       const sync=async()=>wait(()=>all(s=>s.stateHash===root.stateHash&&!s.busy))
       const play=async type=>{
         await p[root.state.actor].play({type})
         await sync()
       }
       for(let i=0;i<140;i++){
         const s=root.state
         if(s.phase==='roll' && s.tiles.some(t=>t.pool)) break
         await play(({order:'roll',roll:'roll',end:'end',buy:'buy'})[s.phase])
       }
       ck(root.state.phase==='roll' && root.export().meta.liveMarket,'No live market')
       const id=root.state.tiles.findIndex(t=>t.pool)
       const actor=p[root.state.actor],trader=p[(actor.me+1)%n]
       const quote=marketQuote(root.state,trader.me,'buyMarket',id,1)
       ck(quote,'No one-share quote')
       const before=root.evidence.sequence
       const [roll,fill]=await Promise.all([actor.play({type:'roll'}),trader.tradeMarket(quote)])
       await sync()
       ck(roll.type==='roll' && fill.seat===trader.me && fill.amount===quote.amount,'Lost the overlapping trade')
       ck(root.evidence.sequence===before+2,'Unexpected successor')
       ck(all(s=>s.marketRemaining(trader.me)>0 && !s.marketRemaining(actor.me) && !s.marketPending),'Bad cooldown')
       const another=marketQuote(root.state,trader.me,'buyMarket',id,1)
       await trader.tradeMarket(another).then(()=>{throw Error('Second trade was accepted')},()=>{})
       const action=marketQuote(root.state,actor.me,'buyMarket',id,1)
       await actor.tradeMarket(action)
       await sync()
       ck(all(s=>s.marketRemaining(actor.me)>0),'Missing actor cooldown')
       if(kind==='named'){
         const cap=captured[0],stamp=root.evidence.sequence
         ck(cap,'Missing detached consent')
         offset+=5100
         direct[cap.me](cap.to,cap.m)
         direct[cap.me](cap.to,{...cap.m,parent:root.stateHash,action:{...another,seat:cap.me,at:Date.now()+5500}})
         await new Promise(r=>setTimeout(r,85))
         ck(all(s=>s.evidence.sequence===stamp),'Accepted stale or forged consent')
         const free=p.filter(s=>s!==actor && s!==trader)
         const settlements=await Promise.allSettled(free.map(s=>s.tradeMarket(marketQuote(root.state,s.me,'buyMarket',id,5))))
         await sync()
         ck(settlements.filter(x=>x.status==='fulfilled').length===1,'A changed price must be rejected')
         ck(settlements.some(x=>x.status==='rejected' && /quote/i.test(x.reason.message)),'Did not report stale quote')
       }
       ck(!failures.length,failures.join(','))
       for(const s of p)ck((await verifyProof(s.export())).hash===root.stateHash,'Proof mismatch')
       console.log(kind,n,'seats · trade during roll, cooldown, agreement, signed replay passed')
     } finally {p.forEach(s=>s.close())}
   }
 })
 assert.deepEqual(errors,[])
} finally {await browser.close()}
