// Exercise the same static portraits, offline replies and opening rolls as Home.
import { appStyles, startSolo } from './landing.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser = await chromium.launch({channel:'chrome'})
try {
  for(const width of [1410,375]){
    const page=await browser.newPage({viewport:{width,height:910},reducedMotion:'reduce'})
    const faults=[]
    page.on('pageerror',e=>faults.push(String(e)))
    page.setDefaultTimeout(12000)
    const find=s=>page.locator(s), click=id=>find('[data-do="'+id+'"]').first().click()
    const snap=async id=>{
      if(process.argv[2]) await page.screenshot({path:process.argv[2]+'/cast-'+id+'-'+width+'.png'})
    }
    let reads=0,hasPhoto=true
    await page.route('**/*',async route=>{
      const path=new URL(route.request().url()).pathname.slice(1)
      if (path==='proxy/profiles/graphql') {
        reads++
        assert.equal(route.request().postData(),'{ avatar(account: "alice") }')
        return route.fulfill({json:{data:{avatar:hasPhoto?'/avatar/alice':''}}})
      }
      if (path==='proxy/profiles/avatar/alice') {
        reads++
        return route.fulfill({contentType:'image/png',body:await readFile(new URL('../assets/oply.png',import.meta.url))})
      }
      if (!path) return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + await appStyles() + '<div id="root"></div>'})
      if (!/^[a-z-]+\.(?:css|js)$/.test(path)) return route.abort()
      const source=await readFile(new URL('../src/'+path,import.meta.url),'utf8')
      await route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',
        body:path==='main.js'?source.replace(/^import '.+\.css'$/gm,''):source})
    })
    await page.clock.install()
    await page.goto('http://localhost/')
    // The real Home adapter binds the chain before enabling the per-user
    // thumbnail cache. This stand-alone page only loads the game modules.
    await page.evaluate(async () => {
      const {bindNetwork} = await import('./network.js')
      bindNetwork('ab'.repeat(32))
      await import('./main.js')
    })
    await startSolo(page)
    const asUser=(name,online)=>page.evaluate(async ([name,online])=>{
      const {setPlayerIcon}=await import('./player-icon.js')
      await setPlayerIcon(name,online)
    },[name,online])
    const profile=find('#seats .profile-icon')
    const photo=profile.locator('.profile-photo')
    await asUser('alice',true)
    await photo.evaluate(img=>img.decode())
    assert.equal(await photo.evaluate(img=>img.naturalWidth),112)
    assert.equal(await find('.seat').first().locator('.player-piece').getAttribute('alt'),'Lambo')
    assert.equal(reads,2)
    await page.context().setOffline(true)
    await asUser('bob',false)
    assert.equal(await photo.count(),0)
    await asUser('alice',false)
    assert.equal(await photo.count(),1)
    assert.equal(reads,2)
    await page.context().setOffline(false)
    hasPhoto=false
    await asUser('alice',true)
    await asUser('alice',false)
    assert.equal(await photo.count(),0)
    assert.equal(reads,3)
    await asUser('',false)
    await page.context().setOffline(true)
    await page.evaluate(()=>document.fonts.ready)
    // Home sets its theme on the root element. The status dot cannot style it.
    for (const theme of ['dark','light']) {
      await page.evaluate(theme=>{document.documentElement.className=theme},theme)
      assert.equal(await find('html').evaluate(el=>el.offsetWidth),width)
      assert(await find('#board').evaluate(el=>el.offsetWidth>innerWidth/2))
      if (width>940) {
        await find('#deskChat [data-do=chat]').click()
        assert(await find('#chat-text').evaluate(el=>el===document.activeElement))
        await find('#chat-text').blur()
      }
    }
    await snap('board')
    assert.equal(await find('#seats .portrait').count(),3)
    assert.equal(await find('#seats .player-piece').count(),4)
    assert.equal(await find('#seats .profile-icon').count(),1)
    await find('[data-do=profile][data-id="1"]').click()
    assert.match(await find('.founder-card').innerText(),/Daniel Larimer[\s\S]+2009[\s\S]+Steem[\s\S]+Hive/)
    assert.ok(await find('.founder-card a[href^="https:"]').count()>=2)
    await snap('profile')
    await click('close')
    // Keep the opening roll pending while each rival reads the message.
    await click('clock-pause')
    await click('chat')
    for(const [nick,line,pattern] of [['Bytemaster','Tell a joke','Offline'],['Adam','What if I roll doubles?','Double Spend Attack'],['Vitalik','What is the price of Bitcoin?','340']]){
      await find('#chat-text').fill(nick+', '+line)
      await find('#chat-text').press('Enter')
      // Advance through the reading delay and three-second message interval.
      await page.clock.fastForward(3100)
      const response=find('#chat-log .line-offline').last()
      assert.equal(await response.locator('strong').innerText(),nick)
      assert.match(await response.innerText(),new RegExp(pattern))
    }
    assert.equal(await find('#receipt code').innerText(),'#000')
    await snap('chat')
    assert.match(await find('.my-portfolio').innerText(),/1,000/)
    assert.equal(await find('#chat-log .pilot').first().evaluate(el=>el.offsetWidth),20)
    const visible=await find('#chat-log').evaluate(log=>{
      const {top,bottom}=log.getBoundingClientRect()
      return Array.from(log.children,el=>el.getBoundingClientRect()).filter(r=>r.top>=top && r.bottom<=bottom).length
    })
    assert(visible>=4,'At least four recent messages should fit at '+width)
    await find('#chat-text').fill('/buy Chance 100')
    await find('#chat-text').press('Enter')
    await find('#toast').filter({hasText:'special space'}).waitFor()
    assert.equal(await find('#chat-log p').count(),6)
    await find('#chat-text').fill('/help')
    await find('#chat-text').press('Enter')
    await find('.command-list').waitFor()
    await click('close')
    await page.evaluate(()=>document.activeElement.blur())
    await page.keyboard.press('/')
    assert.equal(await find('#chat-text').inputValue(),'/')
    await page.keyboard.type('p')
    await find('#chat-text').press('Enter')
    await find('#heading').filter({hasText:'Portfolio'}).waitFor()
    await click('close')
    await click('new')
    assert.equal(await find('#cast-1 option').count(),17)
    await find('#cast-1').selectOption('1')
    assert.equal(await find('#cast-2').inputValue(),'0')
    const looks=new Set()
    for (let i=0;i<17;++i) {
      await find('#cast-1').selectOption(String(i))
      const art=find('.casting .portrait').first()
      const pos=await art.evaluate(async el=>{
        const style=getComputedStyle(el), image=new Image()
        image.src=style.backgroundImage.slice(5,-2)
        await image.decode()
        return style.backgroundPosition
      })
      looks.add(pos)
    }
    assert.equal(looks.size,17)
    await find('.cast-browse').first().click()
    assert.equal(await find('[data-rival]').count(),17)
    if (process.argv[2]) await find('.cast-grid').screenshot({path:process.argv[2]+'/gallery-'+width+'.png'})
    await find('[data-rival="16"]').click()
    assert.match(await find('.casting summary').first().innerText(),/Shawn Wilkinson/)
    await find('.cast-browse').first().click()
    await find('[data-rival="12"]').click()
    assert.equal(await find('#cast-1').inputValue(),'12')
    assert.match(await find('.casting summary').first().innerText(),/Juan Benet/)
    await find('#cast-1').selectOption('0')
    await find('#cast-1').selectOption('1')
    await find('#cast-1').selectOption('6')
    await find('#cast-2').selectOption('7')
    await find('#cast-3').selectOption('8')
    await snap('rivals')
    await find('#cast-1').selectOption('4')
    await find('#cast-2').selectOption('3')
    await find('#cast-3').selectOption('5')
    await find('#lineup details summary').first().click()
    await snap('picker')
    await click('start')
    assert.deepEqual(await find('#seats .who strong').allTextContents(),['You','coblee','Toly','Satoshi'])
    assert.equal(await find('#decision').getAttribute('data-phase'),'order')
    await click('roll')
    for(let i=0;i<12;i++){
      await find('#decision:not([data-phase="order"]),#decision[data-phase="order"] [data-do=roll]').first().waitFor()
      if(await find('#decision').getAttribute('data-phase')!=='order')break
      await click('roll')
    }
    assert.deepEqual((await find('#seats .rank').allTextContents()).sort(),['1.','2.','3.','4.'])
    await snap('order')
    assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
    assert.deepEqual(faults,[])
    console.log('Offline roster, profile, banter and opening round passed at',width)
    await page.close()
  }
} finally {await browser.close()}
