// Run against tools/sandbox.mjs with disposable accounts, no Wallet.
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { replay } from '../src/receipts.js'
import { boardFor, createGame } from '../src/engine.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [port, out, num = '2'] = process.argv.slice(2)
assert.match(port, /^\d{1,5}$/)
assert.ok(['2','3','4'].includes(num))
const users = ['alice','bob','carol','door'].slice(0,Number(num))
const circuit = boardFor(createGame(['One','Two'],0,{openingRoll:true}))
if(out) await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--disable-webgl','--disable-features=WebRtcHideLocalIpsWithMdns']})
const errors=[]
const pages=[]
const press=(p,action,root='dialog[open]')=>p.locator(root+' [data-do="'+action+'"]:visible').first().click()
const shot=(p,key)=>out && p.screenshot({path:join(out,key+'.png')})
const close=p=>press(p,'close','.modal-head')
const seq=async p=>Number((await p.locator('#receipt code').innerText()).slice(1))
const sync=n=>Promise.all(pages.map(p=>p.locator('#receipt code').filter({hasText:'#'+String(n).padStart(3,'0')}).waitFor()))
async function editor(p,id,selling=false) {
  await press(p,'markets','.tools')
  await p.locator('dialog [data-do=tile][data-id="'+id+'"]').first().click()
  await press(p,selling?'cashoutLot':'marketLot')
  await p.locator('#quantity').fill('4')
}
async function evidence(p) {
  if (await p.locator('dialog[open]').count()) await close(p)
  await press(p,'proof','#receipt')
  const [file]=await Promise.all([p.waitForEvent('download'),press(p,'download')])
  return JSON.parse(await readFile(await file.path(),'utf8'))
}
try{
  for(const user of users){
    const p=await browser.newPage({viewport:{width:1440,height:930},reducedMotion:'reduce'})
    p.setDefaultTimeout(13000)
    pages.push(p)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('dialog',async d=>{errors.push('Unexpected payment request');await d.dismiss()})
    await p.goto('http://127.0.0.1:'+port+'/'+user)
    await p.locator('#peerHome button').waitFor()
  }
  const a=pages[0]
  await press(a,'mode-account','header')
  await a.fill('#opponent',users.slice(1).join(','))
  assert.equal(await a.inputValue('#payment'),'practice')
  await press(a,'start')
  for(const p of pages.slice(1)) await press(p,'joinInvite')
  for(const p of pages) await press(p,'ready')
  for(const p of pages) await press(p,'ante')
  for (const p of pages) {
    await p.locator('.conversation:visible').waitFor()
    await p.locator('dialog[open]').waitFor({state:'hidden'})
  }
  await sync(0)
  let owner, id
  for(let i=0;i<55 && !owner;i++){
    const p=await Promise.any(pages.map(async page=>{
      await page.locator('#decision button:is([data-do=roll],[data-do=buy],[data-do=end]):enabled').first().waitFor()
      return page
    }))
    if(await p.locator('dialog[open]').count())await close(p)
    const action=await p.locator('#decision button:is([data-do=roll],[data-do=buy],[data-do=end]):enabled').first().getAttribute('data-do')
    if(action==='buy' && await p.locator('.ipo-split').count()){
      const name=await p.locator('#decision .lot-head h3').innerText()
      id=circuit.find(t=>t.name===name).id
      owner=p
    }
    const before=await seq(p)
    const again=await p.getByRole('button',{name:'Roll again',exact:true}).count()
    await press(p,action,'#decision')
    await sync(before+(again?2:1))
  }
  assert.ok(owner,'No network landed on')
  const other=pages.find(p=>p!==owner)
  let n=await seq(owner)
  console.log(users[pages.indexOf(owner)],'has the turn and bought',circuit[id].name)
  await Promise.all([editor(owner,id),editor(other,id)])
  const firstQuote=await owner.locator('#lotOutput').innerText()
  await press(other,'buyMarket')
  await sync(++n)
  await owner.locator('#poolUpdate:visible').waitFor()
  assert.notEqual(await owner.locator('#lotOutput').innerText(),firstQuote)
  await shot(owner,'changed')
  await press(owner,'buyMarket')
  assert.equal(await seq(owner),n,'Changed price cannot fill without a second confirmation')
  await press(owner,'buyMarket')
  await sync(++n)
  await press(owner,'proof','#receipt')
  await editor(other,id,true)
  const send=other.locator('dialog [data-do=sellMarket]')
  assert.ok(await send.isDisabled())
  assert.match(await send.innerText(),/Trade in/)
  await shot(other,'cooldown')
  await send.click()
  await sync(++n)
  assert.equal(await owner.locator('#decision').getAttribute('data-phase'),'end')
  const transcripts=await Promise.all(pages.map(evidence))
  const [bundle]=transcripts
  assert.equal(bundle.meta.liveMarket,true)
  await Promise.all(transcripts.map(async b=>assert.equal((await replay(b)).proof.hash,bundle.proof.hash)))
  const actions=bundle.history.slice(-3).map(e=>e.action)
  assert.deepEqual(actions.map(a=>a.type),['buyMarket','buyMarket','sellMarket'])
  assert.deepEqual(actions.map(a=>a.seat),[other,owner,other].map(p=>pages.indexOf(p)))
  assert.ok(actions[2].at-actions[0].at>=5000)
  assert.deepEqual(errors,[])
  console.log(pages.length,'seats verified the same hash. Off-turn buy, changed-price review, independent buy and off-turn sale after',actions[2].at-actions[0].at,'ms.')
}catch(e){
  for (const [i,p] of pages.entries()){
    console.log(users[i],(await p.locator('body').innerText()).slice(-280))
    await shot(p,'failure-'+i)
  }
  throw e
}finally{await browser.close()}
