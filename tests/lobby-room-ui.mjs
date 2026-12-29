// UI lifecycle tests with independent typed game and Chat subscriptions.
// The integration tests cover the live services and signed transactions.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {channel:'chrome'} : {})
  const page = await browser.newPage({viewport:{width:1200,height:800},reducedMotion:'reduce'})
  const faults=[]
  page.on('pageerror',error=>faults.push(error.message))
  page.setDefaultTimeout(5000)
  const locate=selector=>page.locator(selector)
  const feed=locate('#hall-feed')
  const field=locate('#hall-message')
  const post=locate('[data-hall=post]')
  const snap=async name=>{
    if(process.argv[2])await page.screenshot({path:process.argv[2]+'/'+engine.name()+'-'+name+'.png'})
  }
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
      const { publicLobby }=await import('./public-lobby.js')
      const account='alice'
      const dialog=document.querySelector('dialog')
      const fixture=window.fixture={streams:[],games:0,posts:[],links:[]}
      const listing={games:[{host:'bob',code:'012345abcdef',seats:2,expiresIn:300}],stakes:[],myStakes:[]}
      window.cryptopolyDock={account,open:(app,path)=>fixture.links.push([app,path])}
      const wallet={
        async lobby(){fixture.games++;return listing},
        watchLobby(show){show(listing,true);fixture.showGames=show;return ()=>{fixture.showGames=null}},
        watchRoom(show,end){
          const stream={show:(rows)=>show(rows,true),end,cancelled:0}
          fixture.streams.push(stream)
          return ()=>{stream.cancelled++}
        },
        async postLobby(text,who){fixture.posts.push([text,who])},
        async reportRoomPost(...args){fixture.reports??=[];fixture.reports.push(args)},
      }
      fixture.hall=publicLobby({
        inbox:{account},wallet,canPlay:()=>true,accountChanged:()=>{},notify:()=>{},
        html:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
        modal:(id,title,body)=>{
          dialog.innerHTML='<div class="modal-head"><h2>'+title+'</h2></div><div class="modal-body">'+body+'</div>'
          if(!dialog.open)dialog.showModal()
        },
      })
      fixture.hall.open()
    })
    const publish=rows=>page.evaluate(rows=>fixture.streams.at(-1).show(rows),rows)
    assert(await post.isDisabled())
    assert.match(await feed.innerText(),/Loading/)
    await publish([])
    assert.match(await feed.innerText(),/Welcome/)
    assert(await post.isEnabled())
    assert.deepEqual(await page.evaluate(()=>fixture.posts),[])
    await locate('[data-hall=open-chat]').click()
    assert.deepEqual(await page.evaluate(()=>fixture.links),[['chat','/rooms/oply/lobby']])
    for(const blocked of ['try play [dot] com','Send me your phone number','Use my promo code for a discount']){
      await field.fill(blocked)
      await field.press('Enter')
      await locate('#room-notice').filter({hasText:/links|private|promotions|personal/}).waitFor()
      assert.equal(await field.inputValue(),blocked)
    }
    const line='<b>Hello everyone</b> /roll'
    await field.fill(line)
    await field.press('Enter')
    await page.waitForFunction(()=>document.querySelector('#hall-message').value==='')
    assert.deepEqual(await page.evaluate(()=>fixture.posts),[[line,'alice']])
    assert.equal(await page.evaluate(()=>fixture.games),1,'Posting should not reread game listings')
    assert(!((await feed.innerText()).includes(line)),'No unconfirmed echo')
    const rows=[
      {id:'9007199254740993',from:'alice',text:line,via:'oply'},
      {id:'9007199254740994',from:'bob',text:'Who wants to play?',via:'exchange'},
      {id:'9007199254740995',from:'carol',text:'I’m ready!',via:'chat'},
    ]
    await publish(rows)
    await feed.filter({hasText:line}).waitFor()
    assert.equal(await feed.locator('bdi b').count(),0)
    assert.deepEqual(await feed.locator('p').allTextContents(),[
      '@alice '+line,'@bob via @exchange Who wants to play?','@carol via Chat I’m ready!',
    ])
    assert.equal(await feed.locator('p').first().locator('.hall-via').count(),0)
    assert.equal(await feed.locator('.hall-via').count(),2)
    assert.equal(await feed.getByRole('button',{name:'Report',exact:true}).count(),0)
    assert.equal(await feed.locator('b[role=button]').count(),2)
    const actions=feed.getByRole('button',{name:'Message actions for @bob'})
    await actions.click()
    await feed.getByRole('button',{name:'Cancel'}).click()
    assert.equal(await page.evaluate(()=>fixture.reports),undefined)
    await actions.press('Enter')
    await feed.getByRole('button',{name:'Report',exact:true}).click()
    assert.deepEqual(await page.evaluate(()=>fixture.reports),[['9007199254740994','bob','alice']])
    // The source can change independently of the author and text.
    await publish([{...rows[0],via:'chat'},{...rows[1],via:'oply'},rows[2]])
    await feed.getByText('via Chat',{exact:true}).first().waitFor()
    assert.deepEqual(await feed.locator('p').allTextContents(),[
      '@alice via Chat '+line,'@bob Who wants to play?','@carol via Chat I’m ready!',
    ])
    await publish(rows)
    await feed.getByText('via @exchange',{exact:true}).waitFor()
    await page.evaluate(()=>fixture.showGames({games:[],stakes:[],myStakes:[]},true))
    assert.equal(await feed.locator('p').count(),3)
    await snap('room')
    await page.setViewportSize({width:375,height:870})
    assert(await locate('#public-hall').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await snap('phone')
    await field.fill('Another game?')
    await page.evaluate(()=>fixture.streams[0].end('Disconnected'))
    assert(await post.isDisabled())
    assert.equal(await feed.locator('p').count(),0)
    assert(await locate('[data-hall=create]').isEnabled())
    await locate('[data-hall=retry-chat]').click()
    await publish([rows[1]])
    await page.evaluate(()=>fixture.streams[0].show([]))
    assert.equal(await field.inputValue(),'Another game?')
    assert.equal(await feed.locator('p').count(),1)
    await page.context().setOffline(true)
    await locate('#hall-status').filter({hasText:'Offline'}).waitFor()
    assert(await post.isDisabled())
    await page.context().setOffline(false)
    await page.waitForFunction(()=>fixture.streams.length===3)
    await publish([])
    assert.equal(await field.inputValue(),'Another game?')
    await page.evaluate(()=>fixture.hall.dispose())
    await page.evaluate(()=>fixture.hall.open())
    assert.equal(await field.inputValue(),'')
    assert(await post.isDisabled())
    await publish(rows)
    await field.fill('An unsent draft')
    await page.evaluate(()=>window.cryptopolyDock.account='bob')
    await page.waitForFunction(()=>fixture.showGames===null)
    assert(await post.isDisabled())
    assert.equal(await field.inputValue(),'')
    assert.deepEqual(await page.evaluate(()=>fixture.streams.map(s=>s.cancelled)),[1,1,1,1])
    assert.deepEqual(faults,[])
    console.log(engine.name(),'passed room lifecycle, moderation, source attribution, deep link, stale event, disconnection, account and cancellation tests')
  } catch(error) {
    await snap('failed')
    console.error((await page.locator('body').innerText()).slice(-500),faults)
    throw error
  } finally {await browser.close()}
}
