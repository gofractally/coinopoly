// Node 22+, Chrome, playwright-core and the PsiDE kit. Only loopback,
// anonymous audio transceivers and the disposable Home peer router.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import http from 'node:http'
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const sdk=process.argv[2]
const files=new Map()
for (const f of ['table','mesh','invitations','invitation-codec','protocol','receipts','engine','bot-history','share-prices','events','market','network',
  'chat-guard','chat-safety','chat-review','chat-blocks','chat-moderation'])
  files.set('/'+f+'.js',await readFile(new URL((['network','invitation-codec'].includes(f)?'../src/':'../src/')+f+'.js',import.meta.url)))
for (const name of ['peer-preview.mjs','peer-codec.mjs']) files.set('/'+name,await readFile(join(sdk,name)))
files.set('/schema',await readFile(new URL('../ui/message-schema',import.meta.url)))
// Exercise synthetic work inside the in-memory browser fixture only.
files.set('/network.js',files.get('/network.js').toString().replace('const TEST_NETWORK = false','const TEST_NETWORK = true'))
const server=http.createServer((req,res)=>{
  if (!files.has(req.url)) return res.end('<!doctype html><title>Group test</title>')
  res.setHeader('Content-Type',req.url==='/schema'?'application/octet-stream':'application/javascript')
  res.end(files.get(req.url))
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>console.log(m.text()))
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.evaluate(async()=>{
    const {groupInvites}=await import('/mesh.js')
    const {invitations}=await import('/invitations.js')
    const {decodeEnvelope}=await import('/invitation-codec.js')
    const {createPeerRouter,createPreviewPeer}=await import('/peer-preview.mjs')
    const {tableOptions,peer,recover,verifyProof,calculatePayouts,rankedPayouts,termsId}=await import('/protocol.js')
    const {table}=await import('/table.js')
    const {legalActions}=await import('/engine.js')
    const {bindNetwork,TEST_NETWORK}=await import('/network.js')
    const CHAIN_ID=bindNetwork('ab'.repeat(32))
    const schema=new Uint8Array(await (await fetch('/schema')).arrayBuffer())
    const router=createPeerRouter('oply',schema)
    const check=(ok,message)=>{ if (!ok) throw Error(message) }
    const accounts=['alice','bob','carol','dave']
    const guests=[], handlers=[], duel=[], links=[], faults=[], declined=[], seen=[], wallets=[]
    let tamper=false,signals=0
    const fail=e=>faults.push(e.message)
    const wait=async(f,allow=false)=>{
      for (let i=0;i<500;i++) {
        if (faults.length && !allow) throw Error(faults.join(', '))
        if (f()) return
        await new Promise(r=>setTimeout(r,25))
      }
      throw Error('Timed out '+JSON.stringify({faults,declined,guests,links:links.map(l=>!!l),signals}))
    }
    for (const [i,user] of accounts.entries()) {
      let receive
      const controller=router.attach(user,item=>receive(item))
      const port=createPreviewPeer(controller.request,fn=>{receive=fn})
      const send=port.send
      port.send=(name,bytes,id)=>{
        const frame=decodeEnvelope(bytes)
        if (frame.type==='signal') {
          signals++
          check(!new TextDecoder().decode(frame.body).includes('a=fingerprint:'),'plaintext SDP')
          if (tamper) bytes[bytes.length-1]^=1
        }
        return send(name,bytes,id)
      }
      const dock={account:user,ready:controller.request('hello'),peer:port}
      const resolve=async user=>({user,account:String(500+accounts.indexOf(user))})
      const wallet={resolve,info:()=>resolve(user)}
      wallets.push(wallet)
      duel.push(await invitations({onInvite:offer=>{guests[i]=offer},onError:fail},dock,wallet))
      handlers.push(await groupInvites({
        onError:fail,onDecline:(_,s)=>declined.push(s),onInvite:offer=>{guests[i]=offer},
        onMesh(mesh) {
          links[i]=mesh
          mesh.listen((from,item)=>seen.push([i,from,item]))
        }
      },dock,wallet))
    }
    const propose=async(n,cfg)=>{
      guests.length=links.length=declined.length=seen.length=0
      await handlers[0].send(accounts.slice(1,n),cfg)
      await wait(()=>guests.filter(Boolean).length===n-1)
      for (const invite of guests.slice(1)) {
        check(invite.group && invite.accounts.join()===accounts.slice(0,n).join(),'wrong invite roster')
        check(invite.from===accounts[0] && invite.tokenId===cfg.tokenId && invite.earn===cfg.earn,'wrong terms')
      }
    }
    await propose(3,tableOptions({}))
    await handlers[1].decline(guests[1])
    await wait(()=>declined.length===2)
    for (const [n,cfg] of [[3,tableOptions({})],[4,tableOptions({earn:true,maxRounds:1})]]) {
      await propose(n,cfg)
      await Promise.all(guests.slice(1).map((offer,j)=>handlers[j+1].accept(offer)))
      await wait(()=>links.filter(Boolean).length===n)
      for (const [i,mesh] of links.entries()) {
        check(mesh.me===i && mesh.id===links[0].id && mesh.instances.join()===links[0].instances.join(),'wrong mesh')
        check(mesh.numbers.join()===accounts.slice(0,n).map((_,j)=>cfg.earn?500+j:j+1).join(),'wrong numbers')
        for (const [j,pc] of mesh.pcs.entries()) if (j!==i) {
          check(pc.getTransceivers().some(t=>t.currentDirection==='sendrecv'),'missing audio')
          mesh.send(j,{sender:i,to:j})
        }
      }
      await wait(()=>seen.length===n*(n-1))
      check(seen.every(([i,j,item])=>item.sender===j && item.to===i),'crossed channels')
      check(signals>=n*(n-1),'missing signaling')
      let lost=null
      links[0].onDisconnect(i=>{lost=i})
      links[1].close()
      await wait(()=>lost===1)
      links.forEach(m=>m.close())
      console.log(n+' seats verified roster, all ordered channels, audio and disconnect')
    }
    check(TEST_NETWORK,'Use the disposable fixture only')
    // Test doubles bind each submitted nonce to one committed roll. No
    // worker, live ledger, wallet or proof search runs in this test.
    async function game(n,mode) {
      const paid=['wallet','dispute'].includes(mode), earn=!paid && mode!=='practice'
      const power=earn && !['sponsored','short'].includes(mode)
      const rounds=mode==='earn' && n===4 ? 3 : ['earn','sponsored','short'].includes(mode)?10:1
      const count=n*rounds, proofCount=power?count*n:0, short=mode==='short' || rounds<10
      const cfg=tableOptions(earn ? {maxRounds:rounds,earn:true,power} :
        paid ? {maxRounds:1,escrow:{},token:'1',tokenId:1,ante:123} : {maxRounds:1})
      let room=null, enrolled=0, posted=0, confirmed=0, queued=0, delayed=[], now=860
      const players=[],jobs=[]
      for (let i=0;i<n;i++) {
        const wallet=wallets[i]
        const enroll=async(terms,encoded)=>{
          check(encoded===rounds+(earn&&!power?128:0),'incorrect authenticated rounds')
          const session=await termsId(terms)
          check(terms.accounts[i]===String(500+i) && terms.token===(paid?1:0),'wrong seat')
          room??={...terms,session,rounds,power,status:'lobby',joined:0,claimed:0,responded:0,
            started:840,deadline:1100,sequence:0,balances:Array(n).fill(1000)}
          check(room.session===session && room.rounds===rounds,'conflicting enrollments')
          room.joined|=1<<i
          enrolled++
          if (enrolled===n) room.status='active'
        }
        const post=c=>{
          check(c.session===room.session && c.signatures.length===n,'invalid certificate')
          if (earn) check(c.rolls.length===count && c.windows.length===proofCount && c.nonces.length===proofCount && c.nonces.every((nonce,k)=>
            jobs[k]?.hash===c.rolls[Math.floor(k/n)] && jobs[k].account===String(500+k%n) &&
            jobs[k].round.window===c.windows[k] && nonce===String(100+k)),'missing seat proof')
          posted++
          const payouts=earn ? rankedPayouts(c.balances) : calculatePayouts(room.ante,c.balances)
          const claimed=earn ? payouts.reduce((m,v,i)=>v!=='0'?m|1<<i:m,0) : 0
          if (earn) check(short===c.balances.every(b=>b===0),'wrong short-game certificate')
          Object.assign(room,{status:'settled',eligible:!short,hash:c.hash,balances:c.balances,payouts,claimed})
        }
        Object.assign(wallet,{
          info:async id=>({...await wallet.resolve(accounts[i]),network:CHAIN_ID,sandbox:TEST_NETWORK,now,
            room:id && room ? structuredClone(room) : null}),
          enroll:async(...args)=>{check(earn,'unexpected enroll');await enroll(...args)},
          token:async()=>({id:1,precision:4,symbol:'PSI',issuer:'tokens',eligible:true}),
          join:async t=>{check(paid,'unexpected payment');await enroll(t,1)},
          submit:async c=>{
            check(paid,'unexpected escrow')
            if (c.final) return post(c)
            check(mode==='dispute' && c.sequence>room.sequence,'unexpected dispute')
            Object.assign(room,{status:'disputed',sequence:c.sequence,hash:c.hash,balances:c.balances,
              responded:1<<i,deadline:now+300})
          },
          confirm:async(id,sequence,hash)=>{
            check(id===room.session && room.sequence===sequence && room.hash===hash,'stale confirmation')
            room.responded|=1<<i
          },
          finalize:async()=>{
            check(room.status==='disputed' && now>=room.deadline,'window still open')
            room.status='settled'
            room.payouts=calculatePayouts(room.ante,room.balances,room.accounts.map((_,j)=>!!(room.responded&(1<<j))))
          },
          attest:async c=>{check(earn,'unexpected award');post(c)},
          acceptOply:async()=>{confirmed++},
          claim:async()=>{check(paid,'ranked payout tried Wallet claim');room.claimed|=1<<i}
        })
      }
      const options=i=>({piece:i<2?6:5,rewards:wallets[i],escrow:paid?wallets[i]:null,
        callbacks:{
          onChange(s,event){if(event==='error') faults.push(s.status)},
          createPower:!power ? ()=>{throw Error('unexpected proof worker')} : ()=>({
            queue(job) {
              check(job.round.target===13 && job.account===String(500+i) &&
                job.round.window>=2 && job.round.window<=Math.floor(now/420),'wrong job')
              const k=job.index*n+i
              check(!jobs[k],"duplicate seat job")
              jobs[k]=job
              queued++
              if (mode==='fail') throw Error('worker failed')
              return new Promise(resolve=>delayed.push(()=>resolve(String(100+k))))
            },
            stop(){}
          }),
          verifyPower:async job=>{
            const k=job.index*n+Number(job.account)-500
            return mode!=='invalid' && job.nonce===String(100+k) &&
              jobs[k].hash===job.hash && jobs[k].account===job.account
          }
        }})
      if (n===2) {
        guests.length=0
        for (let i=0;i<n;i++) {
          const {piece,callbacks,rewards}=options(i)
          players.push(peer({...cfg,name:'@'+accounts[i],piece,rewards},callbacks))
        }
        await duel[0].send(accounts[1],players[0])
        await wait(()=>guests[1])
        await duel[1].accept(guests[1],players[1])
      } else {
        await propose(n,cfg)
        await Promise.all(guests.slice(1).map((offer,j)=>handlers[j+1].accept(offer)))
        await wait(()=>links.filter(Boolean).length===n)
        players.push(...await Promise.all(links.map((link,i)=>table(link,options(i)))))
      }
      await wait(()=>players.every(s=>s.ready))
      check(players.every(s=>s.pieces[0]===6 && s.pieces[1]===0 && s.pieces[2]===(n>2?5:undefined)),'wrong pieces')
      await players[0].accept().then(()=>{throw Error('ready gate missing')},()=>{})
      players.forEach(s=>s.checkIn())
      await wait(()=>players.every(s=>s.checkedIn.every(Boolean)))
      check(!enrolled && !queued,'work before consent')
      for (const s of players) await (paid?s.fund():s.accept())
      await wait(()=>players.every(s=>s.state))
      check(enrolled===((earn||paid)?n:0),'incorrect enrollment count')
      const signed=()=>players.every(s=>s.stateHash===players[0].stateHash)
      check(signed(),'different initial states')
      if (earn) {
        check(players.every(s=>(s.power!==false)===power && s.rewardRemaining()>0),'wrong mode or missing duration')
        await players[0].dispute().then(()=>{throw Error('free dispute allowed')},()=>{})
        await players[0].finalize().then(()=>{throw Error('free timed settlement allowed')},()=>{})
      }
      if (mode==='dispute') {
        await players[0].play({type:'roll'})
        await wait(signed)
        const file=players[0].export()
        players.forEach(s=>s.close())
        const [a,b]=await Promise.all(wallets.slice(0,2).map(w=>recover(file,w)))
        await a.dispute()
        await b.confirmClaim(room.session,room.sequence,room.hash)
        check(room.status==='disputed' && room.responded===3,'missing dispute responses')
        await a.finalize().then(()=>{throw Error('premature finalization')},()=>{})
        now+=301
        await b.finalize()
        await a.claim()
        await b.claim()
        check(room.payouts[2]==='0' && room.claimed===3,'wrong forfeiture')
        a.close()
        b.close()
        console.log('Recovered a signed group checkpoint, disputed and finalized with one forfeiture')
        return
      }
      if (mode==='stop') players[1].power.stop()
      if (mode!=='early') {
        if (n>2) {
          await players[1].exit()
          await wait(()=>players.every(s=>s.exitVotes[1]))
          await players[0].declineExit()
          await wait(()=>players.every(s=>!s.exitVotes.some(Boolean)))
        }
        let rolls=0
        for (let step=0;players[0].state.phase!=='over' && step<count*8+40;step++) {
          const s=players[players[0].state.actor], actions=legalActions(s.state)
          // Liquidate purchases immediately to keep this signing test
          // independent of auction time. Advance only the isolated browser
          // test clock if a cash-poor player still needs the bank auction.
          if (s.state.phase==='auction' && s.state.auction?.live) {
            timeOffset+=12000
            performance.now=()=>realClock()+timeOffset
            await s.closeAuction()
            await wait(signed)
            continue
          }
          const action=['roll','buy','sell','auction','pass','end'].map(type=>actions.find(m=>m.type===type)).find(Boolean)
          check(action,'missing action during '+s.state.phase)
          await s.play(action)
          await wait(signed)
          if (action.type==='roll') {
            ++rolls
            if (mode==='earn' || mode==='sponsored') now+=420
            // Jobs queue asynchronously. Stop on the signed last roll
            // before issuing an end-turn action, even on a fast machine.
            if (mode==='last' && rolls===count) break
          }
        }
        if (mode==='last') {
          await wait(()=>queued===count*n)
          delayed.forEach(fn=>fn())
          await wait(()=>players.every(s=>s.work.verified===count*n))
          check(players.every(s=>s.state.phase!=='over'),'mistook rolls for a completed game')
        } else check(players.every(s=>s.state.phase==='over'),'match did not finish')
      }
      if (mode==='short') {
        await wait(()=>players.every(s=>s.shortGame))
        now+=1000 // Leaving an early result open cannot turn it into a paid one.
      }
      await Promise.all(players.map(s=>s.exit()))
      await wait(()=>players.every(s=>s.finished))
      check(signed(),'different final states')
      if (mode==='earn' || mode==='invalid') {
        check(queued===count*n && !posted && players.every(s=>s.work.status==='finishing'),'work blocked moves')
        delayed.reverse().forEach(fn=>fn())
      }
      if (['earn','sponsored','short'].includes(mode) || paid) {
        await wait(()=>players.every(s=>s.room.status==='settled'))
        check(posted===1,'posted more than once')
        if (earn) {
          await wait(()=>players.every(s=>s.export().completion))
          check(players.every(s=>s.work.status==='settled' && s.work.verified===proofCount && s.work.mine===(power?count:0)),'bad proof count')
          const altered=players[0].export()
          altered.completion.nonces[0]='1234'
          await verifyProof(altered).then(()=>{throw Error('modified completion accepted')},()=>{})
          const switched=players[0].export()
          if (power) {switched.meta.power=false; switched.meta.allSeatBits=0}
          else {delete switched.meta.power; switched.meta.allSeatBits=13}
          await verifyProof(switched).then(()=>{throw Error('altered mode accepted')},()=>{})
          check(queued===proofCount,'wrong worker count')
          const winners=room.balances.map(v=>v>0)
          for (const s of players) {
            check(s.payoutUnits.join()===room.payouts.join() &&
              s.payoutUnits.every((v,j)=>(Number(v)>0)===winners[j]) &&
              s.payoutUnits.reduce((total,v)=>total+Number(v),0)===(short?0:n*100000),'wrong OPLY delivery')
            await s.claim().then(()=>{throw Error('manual ranked claim allowed')},e=>check(/inbox/.test(e.message),'unexpected claim rejection'))
          }
          check(!confirmed,'unexpected Wallet acceptance')
          const valid=room.claimed
          room.claimed^=1
          await players[0].refresh().then(()=>{throw Error('missing delivery accepted')},()=>{})
          room.claimed=valid
          check(players[0].room.claimed===valid,'invalid ledger reply replaced a confirmed delivery')
        } else for (const s of players) if (Number(s.payoutUnits[s.me])) await s.claim()
      } else if (earn) {
        await wait(()=>players.every(s=>s.work.status==='ineligible'))
        check(!posted && players.every(s=>s.payoutUnits.every(v=>v==='0')),'ineligible match paid')
      }
      for (const s of players) {
        await verifyProof(s.export(),s.sessionId)
        s.close()
      }
      console.log(n+' seats signed '+mode+' table with '+queued+' mock tickets')
    }
    const realClock=performance.now.bind(performance)
    let timeOffset=0
    for (const [n,mode] of [[2,'sponsored'],[3,'short'],[2,'earn'],[3,'practice'],[4,'earn'],[3,'wallet'],[3,'dispute'],
      [2,'early'],[3,'last'],[3,'stop'],[2,'fail'],[3,'invalid']])
      await game(n,mode)
    tamper=true
    await propose(3,tableOptions({}))
    await Promise.all(guests.slice(1).map((offer,j)=>handlers[j+1].accept(offer)))
    await wait(()=>faults.length,true)
    check(!links.some(Boolean),'tampered SDP connected')
    handlers.forEach(h=>h.close())
    duel.forEach(h=>h.close())
    router.close()
    console.log('Rejected modified ciphertext')
  })
  assert.deepEqual(errors,[])
} finally { await browser.close();server.close() }
