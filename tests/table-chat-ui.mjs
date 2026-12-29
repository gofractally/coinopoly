import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
for(const engine of [chromium,webkit]){
  const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{})
  try{
    const page=await browser.newPage({viewport:{width:375,height:760}})
    page.setDefaultTimeout(5000)
    await page.route('**/*',async route=>{
      const file=new URL(route.request().url()).pathname.slice(1)
      if(!file)return route.fulfill({contentType:'text/html',body:'<main></main>'})
      if(!/^[a-z-]+\.js$/.test(file))return route.abort()
      return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('../src/'+file,import.meta.url))})
    })
    await page.goto('http://localhost/')
    await page.evaluate(async()=>{
      const {createSocial}=await import('./social.js')
      const {bindTableChat,signTableChat}=await import('./receipts.js')
      const introduction={accounts:['alice','bob']}
      const terms={accounts:['1','2']}, session='aa'.repeat(32)
      const a={me:0,introduction}, b={me:1,names:['@alice','@bob'],introduction}
      bindTableChat(a,terms,session,0)
      bindTableChat(b,terms,session,1)
      // UI only. A test bridge passes an opaque receipt through the action
      // sheet. The multi-user fixture covers actual Vault and service calls.
      window.cryptopolyDock={account:'alice'}
      window.reports=[]
      const evidence=crypto.getRandomValues(new Uint8Array(150))
      window.cryptopolyEscrow={
        signTableChat:()=>new Uint8Array(68),
        verifyTableChat:({author,text},me)=>{
          if(author!=='alice'||me!=='bob'||text!=='Good game')throw Error('Wrong line')
          return evidence
        },
        reportLiveMessage:(who,text,proof,me)=>reports.push({who,text,same:proof===evidence,me})
      }
      const text='Good game',seal=await signTableChat(a,text)
      window.cryptopolyDock.account='bob'
      const social=createSocial({},b,()=>{},{notice:()=>{},changed:()=>{}})
      social.mount(document.querySelector('main'))
      social.receive({text,seal},0)
    })
    const role = name=>page.getByRole('button',{name,exact:true})
    await role('Message actions for @alice').waitFor()
    assert.equal(await role('Report').count(),0)
    await role('Message actions for @alice').click()
    await role('Report').click()
    await role('Cancel').click()
    assert.deepEqual(await page.evaluate(()=>reports),[])
    await role('Message actions for @alice').click()
    await role('Report').click()
    await role('Review in Civility').click()
    assert.deepEqual(await page.evaluate(()=>reports),[{who:'alice',text:'Good game',same:true,me:'bob'}])
    await page.evaluate(async()=>{
      const {createSocial}=await import('./social.js')
      window.events=[]
      const guest=createSocial({}, {me:1,lan:true,names:['alice','bob']},()=>events.push('sent'),{
        notice:m=>events.push(m),changed:()=>{},
        handleCommand:text=>text==='/help' && events.push('help')
      })
      guest.mount(document.querySelector('main'))
      guest.receive({text:'Unsigned',seal:Array(84).fill(1)},0)
    })
    assert.match(await page.locator('.chat-identity').textContent(),/Home account invitation/)
    const input=page.locator('.writechat input')
    await input.fill('Hello')
    await input.press('Enter')
    await input.fill('/help')
    await input.press('Enter')
    assert.deepEqual(await page.evaluate(()=>events),['Text chat requires a Home account invitation. Game commands still work.','help'])
    assert.equal(await page.locator('.chat-entry').count(),0)
    console.log(engine.name(),'passed RTC receipt confirmation, cancellation and guest text restrictions')
  } finally {await browser.close()}
}
