// Run with node tests/trade-browser.mjs and an installed Chrome.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage()
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)
    if (!path) return route.fulfill({contentType:'text/html',body:'<!doctype html><main></main>'})
    if (!/^[a-z-]+\.js$/.test(path)) return route.abort()
    const body=await readFile(new URL('../src/'+path,import.meta.url))
    await route.fulfill({contentType:'text/javascript',body})
  })
  await page.goto('http://localhost/')
  await page.evaluate(async()=>{
    const {tradeEditor}=await import('./trade.js')
    const {BOARD,createGame,applyAction}=await import('./engine.js')
    const state=createGame(['Ada','Lin','Rae'],0,{history:false})
    for (const [id,owner,shares] of [[1,0,[100,0,0]],[2,0,null],[3,1,null]]) {
      const basis=BOARD[id].price
      state.players[owner].balance-=basis
      state.bank+=basis
      state.tiles[id]={owner,basis,level:0,shares}
    }
    const fixture={state,BOARD,name:i=>state.players[i].name,html:text=>text,money:n=>String(n),glyph:()=>''}
    window.diagram=(mode)=>{
      const receipt=mode==='counter'
        ? applyAction(state,{type:'offer',id:1,to:1,price:90})
        : state
      document.querySelector('main').replaceChildren(tradeEditor({...fixture,state:receipt,
        seat:mode==='counter'?1:0,counter:mode==='counter',to:1,
        onSend:async a=>{window.sent=a;window.result=applyAction(receipt,a)}}))
    }
  })
  await page.evaluate(()=>diagram('counter'))
  const take=page.locator('[data-side=take]')
  assert.equal(await take.locator('[data-lot="1"]').inputValue(),'100')
  await page.evaluate(()=>diagram('direct'))
  const give=page.locator('[data-side=give]')
  await give.locator('[data-lot="1"]').fill('25')
  await give.locator('[data-asset="2"]').check()
  await give.locator('[name=giveCash]').fill('14')
  await take.locator('[name=takeCash]').fill('18')
  await take.locator('[data-asset="3"]').check()
  await page.locator('[name=peer]').selectOption('2')
  assert.equal(await give.locator('[data-lot="1"]').inputValue(),'25')
  assert.equal(await give.locator('[data-asset="2"]').isChecked(),true)
  assert.equal(await give.locator('[name=giveCash]').inputValue(),'14')
  assert.equal(await take.locator('[name=takeCash]').inputValue(),'0')
  assert.equal(await take.locator('[data-asset="3"]').count(),0)
  await take.locator('[name=takeCash]').fill('70')
  await page.locator('button[type=submit]').click()
  await page.waitForFunction(()=>window.result)
  const offer=await page.evaluate(()=>result.offer)
  assert.deepEqual(offer.giveShares,[{id:1,shares:25}])
  assert.deepEqual(offer.give,[2])
  assert.equal(offer.to,2)
  console.log('Listed whole assets, trade partner changes, and package submission passed in Chrome')
} finally {
  await browser.close()
}
