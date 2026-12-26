// Browser integration test. Pass a directory to save desktop and phone screenshots.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser = await chromium.launch({channel: 'chrome', args: ['--disable-webgl']})
const fixture = `
window.inspectAuction = async function(dice, ipo, spectator, live=false) {
  clearTimeout(botTimer)
  watch = spectator === "watch" ? {moves:0} : undefined
  const e = await import('./engine.js')
  const names = ['Rhea','Orion','Skye']
  let state = e.createGame(names,12,{openingRoll:live})
  if(live)for(const dice of [[5,6],[3,5],[1,2]])state=e.applyAction(state,{type:'roll',dice})
  if(ipo) for (const id of [1,2,3]) {
    const amount=e.BOARD[id].price
    state.players[0].balance-=amount*1.5
    state.bank+=amount*1.5
    Object.assign(state.tiles[id],{owner:0,level:1,basis:amount})
  }
  if (ipo) state = e.applyAction(state, {type:'ipo',id:1,price:20,shares:35})
  else {
    state = e.applyAction(state,{type:'roll',dice})
    state = e.applyAction(state,{type:'auction'})
  }
  const render = () => {
    view = state
    session = {...session,local:true,me:spectator ? 0 : state.actor,state,names,
      auctionRemaining:()=>7,
      raise:async (bidder,price)=>{state=e.applyAction(state,{type:'raise',bidder,price}); render(); return true},
      play:async action => {state=e.applyAction(state,action); render()}}
    draw()
  }
  window.expireAsk=()=>session.play({type:'closeAuction'})
  render()
}
`
try {
  for (const width of [1360,390,320]) {
    const page = await browser.newPage({viewport:{width,height:width<=390?844:900},reducedMotion:'reduce'})
    const faults=[]
    page.on('pageerror',e=>faults.push(String(e)))
    await page.route('http://localhost/**',async route=>{
      const path=new URL(route.request().url()).pathname.slice(1)
      if (!path) return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fonts.css"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="rooms.css"><link rel="stylesheet" href="portfolio.css"><link rel="stylesheet" href="chat.css"><link rel="stylesheet" href="public-lobby.css"><div id="root"></div>'})
      if (!/^[\w-]+\.(js|css)$/.test(path)) return route.abort()
      const source=await readFile(new URL('../src/'+path,import.meta.url),'utf8')
      await route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',
        body:path==='main.js'?source.replace(/^import '.+\.css'$/gm,'')+fixture:source})
    })
    await page.goto('http://localhost/')
    await page.evaluate(()=>import('./main.js'))
    await page.locator('#loading').waitFor({state:'detached'})
    for(const ipo of [false,true]){
      await page.evaluate(ipo=>window.inspectAuction([3,4],ipo,false,true),ipo)
      const lot=page.locator('.auction-card')
      assert.equal(await lot.locator('[role=timer]').innerText(),'7s')
      assert.match(await lot.innerText(),/Asking price/i)
      assert.equal(await page.locator('#bid').count(),0)
      const button=lot.locator('[data-do=raise]')
      if(ipo)assert.equal(await button.count(),0)
      else {
        const ask=Number(await button.getAttribute('data-id'))
        assert(ask>0)
        assert.match(await lot.innerText(),/No bid →/)
        await page.evaluate(()=>window.expireAsk())
        assert.equal(Number(await button.getAttribute('data-id')),Math.floor(ask/2))
        assert.match(await lot.innerText(),/Price dropped/)
        if(process.argv[2])await page.screenshot({path:process.argv[2]+'/live-bidding-'+width+'.png'})
        await button.click()
        assert.match(await lot.innerText(),/Rhea leads at/)
        assert.match(await lot.innerText(),/high bid/)
      }
      assert(await lot.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      const bounds=await lot.boundingBox()
      assert(bounds.x>=0 && bounds.x+bounds.width<=width+1 && bounds.y>=0 && bounds.y+bounds.height<=page.viewportSize().height)
    }
    const capital=await page.evaluate(async()=>!!(await import('./engine.js')).canIPO)
    const card=page.locator('.auction-card')
    for(const [dice,expected] of [[[3,4],'Base rent'],[[2,3],'1–4 exchanges'],[[3,3],'Both pools']]){
      await page.evaluate(d=>window.inspectAuction(d,false,false),dice)
      assert.match(await card.innerText(),new RegExp(expected))
      assert.match(await card.innerText(),/List price/)
    }
    await page.evaluate(()=>window.inspectAuction([3,4],false,false))
    const price=page.locator('#bid')
    await price.fill('65')
    await card.getByRole('button',{name:'Bid',exact:true}).click()
    assert.match(await card.innerText(),/Orion leads at\s*[Ψ◈]\s*65/)
    assert.equal(await price.inputValue(),'72')
    const bounds=await card.boundingBox()
    assert(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=width && bounds.y+bounds.height<=page.viewportSize().height)
    if(process.argv[2] && width!==320) await page.screenshot({path:process.argv[2]+'/'+(capital?'capital':'original')+'-auction-'+width+'.png'})
    await card.getByRole('button',{name:'Pass',exact:true}).click()
    await card.getByRole('button',{name:'Pass',exact:true}).click()
    assert.equal(await card.count(),0)
    await page.evaluate(()=>window.inspectAuction([3,4],false,true))
    assert.match(await card.innerText(),/Considering bid/)
    assert.equal(await card.getByRole('button',{name:'Bid',exact:true}).count(),0)
    await page.evaluate(()=>window.inspectAuction([3,4],false,'watch'))
    assert.match(await card.innerText(),/Paused/)
    assert(await card.getByRole('button',{name:'Step',exact:true}).isVisible())
    assert(await card.getByRole('button',{name:'Run round',exact:true}).isVisible())
    if(capital){
      await page.evaluate(()=>window.inspectAuction(null,true,false))
      assert.match(await card.innerText(),/35 of 100 shares/)
      if(process.argv[2] && width!==320) await page.screenshot({path:process.argv[2]+'/capital-ipo-'+width+'.png'})
    }
    assert.deepEqual(faults,[])
    await page.close()
  }
} finally { await browser.close() }
