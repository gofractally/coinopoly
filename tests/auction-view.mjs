// Browser integration test. Pass a directory to save desktop and phone screenshots.
import { startSolo } from './landing.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const sourceFor=path=>readFile(new URL('../src/'+path,import.meta.url),'utf8')
const main=await sourceFor('main.js')
// Load styles in the same order as the compiled app, including the rent cards.
const css=/^import '\.\/([\w-]+\.css)'$/gm
const styles=Array.from(main.matchAll(css),m=>'<link rel="stylesheet" href="'+m[1]+'">').join('')
const browser = await chromium.launch({channel: 'chrome', args: ['--disable-webgl']})
const fixture = `
window.inspectAuction = async function(dice, ipo, spectator, live=false, pair) {
  clearTimeout(botTimer)
  watch = spectator === "watch" ? {moves:0} : undefined
  const e = await import('./engine.js')
  const names = ['Rhea','Orion','Skye']
  // Retain the old IPO-auction fixture for existing signed games.
  let state = e.createGame(names,12,{openingRoll:live,historical:ipo,liveMarket:live&&!ipo})
  let target
  if(live)for(const dice of [[5,6],[3,5],[1,2]])state=e.applyAction(state,{type:'roll',dice})
  if(ipo) for (const id of [1,2,3]) {
    const amount=e.boardFor(state)[id].price
    state.players[0].balance-=amount*1.5
    state.bank+=amount*1.5
    Object.assign(state.tiles[id],{owner:0,level:1,basis:amount})
  }
  if(pair) {
    const places=e.boardFor(state)
    target=places.find(t=>t.kind==='property'&&e.groupSize(state,t.id)===2)
    const other=places.find(t=>t.group===target.group && t.id!==target.id)
    const basis=other.price
    Object.assign(state.tiles[other.id],{owner:0,basis,shares:[80,0,0],pool:basis,ipoPrice:basis})
    state.players[0].balance-=basis
    state.bank+=basis
    state.players[0].position=e.tileAtSlot(state,(e.boardSlot(state,target.id)+places.length-5)%places.length)
    state=e.applyAction(state,{type:'roll',dice:[2,3]})
    if(pair==='auction')state=e.applyAction(state,{type:'auction'})
    if(pair==='options'||pair==='low'||pair==='pre-roll'){
      state=e.applyAction(state,{type:'buy'})
      for(const id of [target.id,other.id]) state=e.applyAction(state,{type:'stake',id})
      const held=e.boardFor(state).find(t=>t.kind==='exchange')
      Object.assign(state.tiles[held.id],{owner:1,basis:held.price})
      state.bank+=held.price
      state.players[1].balance-=held.price
      if(pair==='low'){
        state.bank+=state.players[0].balance-5
        state.players[0].balance=5
      }
      if(pair==='pre-roll')state.phase='roll'
    }
    if(pair==='stake')state=e.applyAction(e.applyAction(state,{type:'buy'}),{type:'stake',id:target.id})
  } else if (ipo) state = e.applyAction(state, {type:'ipo',id:1,price:20,shares:35})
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
  if(['stake','low','pre-roll'].includes(pair))tilePage(target.id)
  if(pair)return e.rentSchedule(state,target.id)
}
window.inspectSpecial = async function(id,drawn) {
  if(dialog.open)closeDialog()
  const engine=await import('./engine.js')
  const t=engine.boardFor(view)[id]
  if(drawn){
    view.card={space:id,index:0,title:t.cards[0].title,text:'Drawn'}
    showCard()
    return t.cards[0].title
  }
  if(t.kind==='tax')view.players[session.me].balance=413
  tilePage(id)
  return t.name
}
`
try {
  for (const width of [1360,390,320]) {
    const page = await browser.newPage({viewport:{width,height:width===320?568:width<=390?844:900},reducedMotion:'reduce'})
    const faults=[]
    page.on('pageerror',e=>faults.push(String(e)))
    await page.route('http://localhost/**',async route=>{
      const path=new URL(route.request().url()).pathname.slice(1)
      if (!path) return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'<div id="root"></div>'})
      if (!/^[\w-]+\.(js|css)$/.test(path)) return route.abort()
      const source=path==='main.js'?main.replace(css,'')+fixture:await sourceFor(path)
      await route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',
        body:source})
    })
    await page.goto('http://localhost/')
    await page.evaluate(()=>import('./main.js'))
    await startSolo(page)
    for(const ipo of [false,true]){
      await page.evaluate(ipo=>window.inspectAuction([2,4],ipo,false,true),ipo)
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
    for(const mode of ['buy','auction','stake']){
      const schedule=await page.evaluate(mode=>window.inspectAuction(null,false,false,true,mode),mode)
      const detail=mode==='stake'
      const panel=page.locator(detail?'.property-sheet':'.property-card')
      assert.equal(await panel.locator('.set-members > *').count(),2)
      assert.deepEqual(await panel.locator('.rate-table dt').allTextContents(),
        ['1 in set','Full set','1 node','2 nodes','3 nodes','4 nodes','Hub'])
      assert.equal(await panel.locator('.rate-table [aria-current] dd').innerText(),String(schedule[detail?1:0]))
      if(detail) {
        assert.ok((await page.locator('.stake-income').innerText()).includes(String(schedule[2])))
        assert.equal(await page.locator('dialog [data-do=stake]').count(),1)
        assert.deepEqual(await page.locator('dialog .dividend > b').allTextContents(),['80','20'])
        assert.match(await page.locator('dialog .equity').innerText(),/IPO · 80 shares/)
        assert.match(await page.locator('dialog [data-market-reserve]').innerText(),/21/)
        assert.match(await page.locator('dialog [data-market-unit]').innerText(),/1\.05/)
      } else {
        assert.match(await panel.locator('.ipo-split').innerText(),/80 shares to buyer · 20 to pool.*\/share/s)
        assert.ok((await panel.locator('.lot-stats div:nth-child(2) dd').innerText()).includes(String(schedule[0])))
        const area=await panel.boundingBox()
        assert(area.y>=0 && area.y+area.height<=page.viewportSize().height)
      }
    }
    const dialog=page.locator('dialog[open]')
    const close=()=>dialog.locator('[data-do=close]').first().click()
    await close()
    await page.evaluate(()=>window.inspectAuction(null,false,false,true,'pre-roll'))
    assert.equal(await dialog.locator('[data-do=trade],[data-do=stake],[data-do=sell],[data-do=offerLot],[data-do=prepareIPO]').count(),0)
    assert.equal(await dialog.locator('[data-do=marketLot],[data-do=cashoutLot]').count(),2)
    await dialog.locator('[data-do=marketLot]').click()
    await dialog.locator('#quantity').fill('2')
    assert.ok(await dialog.locator('[data-do=buyMarket]').isEnabled())
    assert.match(await dialog.locator('#lotOutput').innerText(),/80 → 82/)
    await close()
    await page.evaluate(()=>window.inspectAuction(null,false,false,true,'low'))
    await dialog.locator('[data-do=marketLot]').click()
    await dialog.locator('#quantity').fill('10')
    assert.match(await dialog.locator('#lotOutput').innerText(),/Short by/)
    assert.ok(await dialog.locator('[data-do=buyMarket]').isDisabled())
    await dialog.locator('#marketMax').click()
    assert.equal(await dialog.locator('#quantity').inputValue(),'3')
    assert.ok(await dialog.locator('[data-do=buyMarket]').isEnabled())
    await close()
    await page.evaluate(()=>window.inspectAuction(null,false,false,true,'options'))
    const choices=page.locator('#decision .turn-choices')
    assert.deepEqual((await choices.locator('button').allTextContents()).map(x=>x.trim()),['Trade','Buy / sell','Stake','ICO'])
    assert.ok(await choices.evaluate(el=>[...el.querySelectorAll('button')].every(button=>{
      const r=button.getBoundingClientRect()
      return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight &&
        button.scrollWidth<=button.clientWidth+1 && button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
    })))
    if(process.argv[2])await page.screenshot({path:process.argv[2]+'/end-options-'+width+'.png'})
    for(const [key,action,result] of [
      ['turnStake','turnBuild','[data-do=stake]'],
      ['turnMarket','turnSale','[data-do=sell]'],
      ['turnMarket','turnBank','[data-do=mortgage]'],
      ['turnMarket','turnBid','.trade-editor [data-side=take] input:checked'],
      ['turnMarket','marketLot','[data-do=buyMarket]'],
      ['turnMarket','cashoutLot','[data-do=sellMarket]'],
      ['readyIPOs','prepareIPO','[data-do=ipo]'],
    ]){
      await choices.locator('[data-do='+key+']').click()
      if(process.argv[2] && key==='turnStake')await page.screenshot({path:process.argv[2]+'/end-stakes-'+width+'.png'})
      await dialog.locator('[data-do='+action+']').first().click()
      assert.ok(await dialog.locator(result).isVisible(),action)
      if(action==='marketLot'||action==='cashoutLot') {
        await dialog.locator('#quantity').fill('3')
        assert.ok(await dialog.locator(result).isEnabled())
        const preview=await dialog.locator('#lotOutput').innerText()
        assert.match(preview,/Price impact/)
        assert.match(preview,action==='marketLot'?/80 → 83/:/80 → 77.*Below 80 shares/s)
        assert.equal(await dialog.evaluate(el=>el.scrollWidth-el.clientWidth),0)
        if(process.argv[2])await page.screenshot({path:process.argv[2]+'/'+action+'-'+width+'.png'})
      }
      if(action==='prepareIPO') {
        assert.equal(await dialog.locator('#quantity').getAttribute('max'),'80')
        await dialog.locator('#quantity').fill('81')
        assert.ok(await dialog.locator(result).isDisabled())
        await dialog.locator('#quantity').fill('80')
        assert.ok(await dialog.locator(result).isEnabled())
        assert.match(await dialog.locator('#lotOutput').innerText(),/No quote for this lot.*80 → 0.*Largest holder/s)
        await dialog.locator('#quantity').fill('5')
        assert.match(await dialog.locator('#lotOutput').innerText(),/Sell to pool now.*ICO opening bid.*\+1.*80 → 75.*Below 80/s)
        if (process.argv[2]) await page.screenshot({path:process.argv[2]+'/ico-'+width+'.png'})
      }
      await close()
    }
    for(const id of [12,23]){
      await page.evaluate(id=>window.inspectSpecial(id,false),id)
      const estimate=dialog.locator('.pair').filter({hasText:'You would pay now'})
      assert.equal(Number((await estimate.innerText()).replace(/[^0-9]/g,'')),id===12?42:75)
      assert.equal(await dialog.locator('.rate-table').count(),0)
      if(process.argv[2])await page.screenshot({path:process.argv[2]+'/tax-'+id+'-'+width+'.png'})
    }
    for(const id of [8,13,18]){
      const deck=await page.evaluate(id=>window.inspectSpecial(id,false),id)
      await dialog.locator('[data-do=historyCards]').click()
      assert.equal(await dialog.locator('.deck-select .current').innerText(),deck)
      const first=await page.evaluate(id=>window.inspectSpecial(id,true),id)
      assert.equal(await dialog.locator('.signal-card h3').innerText(),first)
    }
    assert.deepEqual(faults,[])
    await page.close()
  }
} finally { await browser.close() }
