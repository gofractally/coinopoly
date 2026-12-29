// Isolated Home fixture for the paid seat screens. No external host or real Wallet.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser = await chromium.launch({ channel:'chrome' })
const page = await browser.newPage({ viewport:{width:1360,height:800} })
page.setDefaultTimeout(4000)
const faults=[]
page.on('pageerror', error=>faults.push(error.message))
const find = selector=>page.locator(selector)
const click = action=>find('[data-ante="'+action+'"]').first().click()
const snap = async name=> {
  if(process.argv[2])await page.screenshot({path:process.argv[2]+'/'+name+'.png'})
}
const state = () => page.evaluate(()=>window.test.calls)
const update = patch => page.evaluate(patch=>window.test.update(patch),patch)
const shown = text=>find('#ante-content').filter({hasText:text}).waitFor()
try {
  await page.route('**/*',async route=>{
    const file=new URL(route.request().url()).pathname.slice(1)
    if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
      ['fonts','style','rooms','public-lobby'].map(name=>'<link rel="stylesheet" href="'+name+'.css">').join('')+'<dialog></dialog>'})
    if(!/^[a-z-]+\.(js|css)$/.test(file))return route.abort()
    return route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body:await readFile(new URL('../src/'+file,import.meta.url))})
  })
  await page.goto('http://localhost/')
  await page.evaluate(async()=>{
    const {publicLobby}=await import('./public-lobby.js')
    const {bindNetwork}=await import('./network.js')
    bindNetwork('1'.repeat(64)) // shared in-memory chain for both test accounts
    const seen=[]
    const cash={id:1,symbol:'PSI',label:'psi',issuer:'tokens',precision:4,eligible:true,balance:null}
    const other={...cash,id:3,symbol:'PLAY',label:'game.play',issuer:'game',precision:2}
    let active='alice',hall,listener,visible=true,row
    const snapshot=()=>({games:[],stakes:visible && row?[row]:[],myStakes:[]})
    const wallet=window.cryptopolyEscrow={
      tokens:async()=>[other,cash],
      token:async id=>({1:cash,3:other})[id],
      lobby:async()=>snapshot(),
      watchLobby(f){listener=f;return ()=>listener=undefined},
      stake:async id=>row?.id===id?row:null,
      async stakeSeat(id,seats,token,ante,create){
        if (!hall.stakeBusy()) throw Error('Missing payment guard')
        seen.push(['pay',active,id,seats,token,ante,create])
        if(window.test.decline)throw Error('Wallet declined')
        if(create)row={id,seats,token,ante,status:'open',accounts:[],remaining:3600,session:'',confirmed:0,claimed:0}
        row.accounts=[...row.accounts,active]
        if(row.accounts.length===row.seats){row.status='full';row.remaining=300}
        listener(snapshot(),true)
        return 'transaction'
      },
      async refundSeat(id) {
        seen.push(['refund',active,id])
        row.claimed|=1<<row.accounts.indexOf(active)
        row.status='cancelled'
        listener(snapshot(),true)
      },
    }
    const dialog=document.querySelector('dialog')
    const modal=(id,title,body)=>{
      dialog.innerHTML='<div class="modal-head"><h2>'+title+'</h2></div><div class="modal-body">'+body+'</div>'
      if(!dialog.open)dialog.showModal()
    }
    const open=(who,show=true)=>{
      hall?.dispose()
      active=who
      visible=show
      window.cryptopolyDock={account:who}
      hall=publicLobby({
        inbox:{account:who},wallet,modal,canPlay:()=>true,
        html:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
        accountChanged:()=>{},notify:()=>{},
        connectStake:async (r,t)=>seen.push(['connect',...r.accounts,t.id]),
        recoverStake:async session=>seen.push(['resume',session]),
      })
      hall.open()
    }
    window.test={calls:seen,open,update:patch=>{visible=true;row={...row,...patch};listener(snapshot(),true)}}
    open(active)
  })
  await click('create')
  await shown('1.0000 PSI')
  assert.equal(await find('#ante-token').inputValue(),'1')
  await find('#ante-amount').fill('1.00001')
  assert(await find('[data-ante=post]').isDisabled())
  await find('#ante-seats').selectOption('3')
  await find('#ante-token').selectOption('3')
  await find('#ante-amount').fill('123.45')
  await shown('370.35 PLAY')
  await find('#ante-token').selectOption('1')
  await find('#ante-seats').selectOption('2')
  await find('#ante-amount').fill('1.0123')
  await shown('2.0246 PSI')
  assert.deepEqual(await state(),[])
  await snap('create')
  await page.evaluate(()=>window.test.decline=true)
  await click('post')
  await find('#ante-notice').filter({hasText:'Wallet declined'}).waitFor()
  await page.evaluate(()=>window.test.decline=false)
  await click('post')
  await find('[data-ante=refund]').waitFor()
  const [,payment]=await state(), id=payment[2]
  assert.match(id,/^[a-f0-9]{64}$/)
  assert.deepEqual(payment,['pay','alice',id,2,1,'10123',true])
  await page.evaluate(()=>window.test.open('bob'))
  await snap('browse')
  await click('view')
  await shown('2.0246 PSI')
  assert.equal((await state()).length,2)
  await page.setViewportSize({width:375,height:810})
  await snap('join')
  assert(await find('#public-hall').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await click('join')
  await shown('Stay here to review')
  assert.equal(await find('[data-ante=connect],[data-ante=refund]').count(),0)
  assert.deepEqual((await state()).at(-1),['pay','bob',id,2,1,'10123',false])
  await page.evaluate(()=>window.test.open('alice',false))
  await click('view')
  await shown('Connect players')
  await snap('full')
  await click('connect')
  assert.deepEqual((await state()).at(-1),['connect','alice','bob',1])
  await update({confirmed:1})
  await shown('1 confirmation pending')
  assert.equal(await find('[data-ante=connect]').count(),0)
  const session='f'.repeat(64)
  await update({confirmed:3,session,status:'active'})
  await click('resume')
  assert.deepEqual((await state()).at(-1),['resume',session])
  await update({status:'expired',remaining:0,confirmed:1})
  await find('[data-ante=refund]').waitFor()
  await click('refund')
  assert.deepEqual((await state()).at(-1),['refund','alice',id])
  await page.evaluate(()=>window.test.open('bob',false))
  await click('find')
  await find('#ante-recover').fill(id)
  await click('lookup')
  await shown('Table cancelled')
  await click('refund')
  assert.deepEqual((await state()).at(-1),['refund','bob',id])
  assert.deepEqual(faults,[])
  console.log('Funded lobby passed. Wallet denial, exact amounts, paid order, activation, refresh, cancellation and refund.')
} catch(e) {
  await snap('error')
  console.error((await find('#ante-hall').innerText().catch(()=>'' )).slice(0,680),faults)
  throw e
} finally { await browser.close() }
