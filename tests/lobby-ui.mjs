// Run with tools/sandbox.mjs. The Home peer router and both accounts share
// a disposable browser ledger with the compiled Cryptopoly service/plugin.
import assert from 'node:assert/strict'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [port,dir]=process.argv.slice(2)
const base='http://127.0.0.1:'+port
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns']})
const scene=async (page,name)=>{if(dir)await page.screenshot({path:dir+'/'+name+'.png'})}
const faults=[]
const pages=[]
async function open(user,width,hash=''){
  const p=await browser.newPage({viewport:{width,height:width<600?844:900},reducedMotion:'reduce'})
  p.setDefaultTimeout(16000)
  p.on('pageerror',e=>faults.push(e.message))
  p.on('dialog',async d=>{faults.push('Unexpected payment dialog');await d.dismiss()})
  pages.push(p)
  await p.goto(base+'/'+user+hash)
  await p.locator('#hall-open').waitFor()
  return p
}
const action=(page,id)=>page.locator('[data-hall="'+id+'"]').click()
try {
  const a=await open('alice',1440)
  await a.locator('#hall-open').click()
  await a.locator('#hall-status').filter({hasText:/Live|Connected/}).waitFor()
  await action(a,'create')
  const clock=/^(?:60m 00|59m [0-5][0-9])s$/
  assert.match(await a.locator('#room-expiry').innerText(),/^(?:5m 00|4m [0-5][0-9])s$/)
  const code=await a.locator('#own-room').textContent()
  assert.match(code,/^alice\.[a-f0-9]{12}$/)
  await action(a,'list')
  await a.locator('[data-hall=close]').filter({hasText:'Unlist'}).waitFor()
  assert.match(await a.locator('#room-expiry').innerText(),clock)
  const b=await open('bob',390,'#invite='+code)
  await b.locator('#room-preview code').waitFor()
  assert.equal(await b.locator('#room-preview code').innerText(),code)
  assert.equal(new URL(b.url()).hash,'')
  await b.locator('[data-hall=join]').waitFor()
  assert.match(await b.locator('#open-games time').innerText(),clock)
  assert.equal(await a.locator('#room-guests label').count(),0)
  await scene(b,'phone-invite')
  for(const blocked of ['try play [dot] com','Send me your phone number','Use my promo code for a discount']){
    await b.locator('#hall-message').fill(blocked)
    await b.locator('#hall-message').press('Enter')
    await b.locator('#room-notice').filter({hasText:/links|private|promotions|personal/}).waitFor()
    assert.equal(await b.locator('#hall-message').inputValue(),blocked)
    assert.equal(await a.locator('#hall-feed').filter({hasText:blocked}).count(),0)
  }
  const line='<b>Hello everyone</b> /roll'
  await b.locator('#hall-message').fill(line)
  await b.locator('#hall-message').press('Enter')
  await action(a,'refresh')
  await a.locator('#hall-feed').filter({hasText:line}).waitFor()
  assert.equal(await a.locator('#hall-feed bdi b').count(),0)
  await scene(a,'lobby-before')
  await action(b,'request')
  const seat=a.locator('#room-guests label').filter({hasText:'@bob'})
  await seat.waitFor()
  await seat.locator('input').check()
  await scene(a,'lobby-host')
  await action(a,'start')
  await b.locator('[data-do=joinInvite]').waitFor()
  assert.equal(await b.locator('[data-do=ante]').count(),0)
  await b.locator('[data-do=joinInvite]').click()
  await Promise.all(pages.map(p=>p.getByRole('heading',{name:'Waiting room',exact:true}).waitFor()))
  for (const p of pages){
    const text=await p.locator('dialog').innerText()
    assert(text.includes('@alice')&&text.includes('@bob'))
  }
  await scene(a,'lobby-connected')
  assert.deepEqual(faults,[])
  console.log('Live accounts, public list and message, inert short invite, request/consent, private table and no payment passed')
} catch (e) {
  for (const [i,p] of pages.entries()){
    await scene(p,'error-'+i)
    console.log((await p.locator('body').innerText()).slice(-500))
  }
  console.log(faults)
  throw e
} finally { await browser.close() }
