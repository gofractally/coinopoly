// Use only the loopback sandbox from tools/sandbox.mjs and a disposable ledger.
// The only automatic approvals below are the test ante per browser.
import assert from 'node:assert/strict'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const [port,dir,count='2']=process.argv.slice(2)
assert(/^\d+$/.test(port) && ['2','3','4'].includes(count))
const browser=await chromium.launch({channel:'chrome',args:['--disable-webgl','--disable-features=WebRtcHideLocalIpsWithMdns']})
const names=['alice','bob','carol','door'].slice(0,Number(count))
const pages=[],errors=[],paid=[]
const snap=(p,name)=>dir?p.screenshot({path:dir+'/'+name+'.png'}):null
const act=(p,action)=>p.locator('[data-ante="'+action+'"]').first().click()
const move=(p,id)=>p.locator('[data-do="'+id+'"]').first().click()
const wait=(p,selector)=>p.locator(selector).first().waitFor()
async function open(name,small=false){
  const p=await browser.newPage({viewport:small?{width:390,height:844}:{width:1410,height:940},reducedMotion:'reduce'})
  pages.push(p)
  p.setDefaultTimeout(21000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='warning')console.log(name,m.text().slice(0,119))})
  p.on('dialog',async d=>{
    const s=d.message()
    if(!s.startsWith('PsiDE test wallet • no real funds') || !s.includes('Cryptopoly seat ') ||
       !s.includes('of test token #1') || !s.includes('to @cryptopoly') || paid.includes(name)){
      errors.push('Unexpected dialog for '+name+': '+s.slice(0,90))
      await d.dismiss()
    }else{
      paid.push(name)
      await d.accept()
    }
  })
  await p.goto('http://127.0.0.1:'+port+'/'+name)
  await p.locator('#hall-open').click()
  await wait(p,'[data-ante=create]')
  return p
}
try{
  const host=await open('alice')
  await act(host,'create')
  await host.locator('#ante-seats').selectOption(count)
  await host.locator('#ante-amount').fill('2')
  await wait(host,'[data-ante=post]:enabled')
  await snap(host,'post')
  await act(host,'post')
  await wait(host,'[data-ante=refund]')
  const id=await host.locator('[data-ante=refund]').getAttribute('data-id')
  assert.match(id,/^[a-f0-9]{64}$/)
  await snap(host,'listed')
  for(const user of names.slice(1)){
    const guest=await open(user,user==='bob')
    await guest.locator('[data-ante=view][data-id="'+id+'"]').click()
    await wait(guest,'[data-ante=join]:enabled')
    await snap(guest,'join-'+user)
    await act(guest,'join')
    await guest.locator('.ante-roster').filter({hasText:'@'+user}).waitFor()
    await wait(guest,'#ante-content:not([inert])')
  }
  await wait(host,'[data-ante=connect]:enabled')
  await snap(host,'filled')
  await act(host,'connect')
  for(const p of pages.slice(1)){
    await p.getByRole('heading',{name:'Your paid table is ready'}).waitFor()
    await move(p,'joinInvite')
  }
  for(const p of pages)await move(p,'ready')
  await wait(host,'[data-do=ante]')
  await snap(host,'confirmed')
  for(const p of pages){
    const b=p.locator('[data-do=ante]')
    await b.waitFor()
    assert.equal(await b.innerText(),'Confirm paid seat')
    await b.click()
  }
  for(const p of pages)await p.locator('dialog[open]').waitFor({state:'hidden'})
  assert.deepEqual(paid,names)
  await snap(host,'started')
  for(const p of pages) {
    if(!await p.locator('[data-do=agree]').count()){
      await p.locator('#receipt [data-do=exit]').click()
    }
    await move(p,'agree')
  }
  for(const p of pages){
    if(!await p.locator('dialog[open]').count())await p.locator('#receipt [data-do=exit]').click()
    await wait(p,'[data-do=claim]')
    if(p===host)await snap(p,'claim')
    await move(p,'claim')
    await p.locator('dialog').filter({hasText:'payout has been claimed'}).waitFor()
  }
  assert.deepEqual(paid,names)
  assert.deepEqual(errors,[])
  console.log(names.length+' players each paid 2 test PSI once, confirmed the ordered roster, signed exit and claimed the entire pot.')
}catch(e){
  console.log('Approvals',paid,'Errors',errors)
  for(const [i,p] of pages.entries()){
    await snap(p,'error-'+i)
    console.log(i,(await p.locator('body').innerText()).slice(-574))
  }
  throw e
}finally{await browser.close()}
