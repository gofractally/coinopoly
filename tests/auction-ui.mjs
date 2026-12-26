// Direct board picking and simultaneous bidding in the playable browser build.
import { readFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { replay } from '../src/receipts.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [file = '../Coinopoly.html', directory] = process.argv.slice(2)
const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try {
  if (directory) await mkdir(directory,{recursive:true})
  for (const [width,height,market] of [[1440,900,true],[390,844,true],[390,844,false]]) {
    const p=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
    const errors=[]
    p.on('pageerror',err=>errors.push(err.message))
    await p.context().setOffline(true)
    p.setDefaultTimeout(12500)
    const loc=x=>p.locator(x)
    const act=(x,el='')=>loc(el+' [data-do='+x+']:visible').first().click()
    const shot=tag=>directory && p.screenshot({path:join(directory,'auction-'+width+'-'+market+'-'+tag+'.png')})
    try {
      await p.goto(pathToFileURL(resolve(file)).href)
      await loc('#loading').waitFor({state:'detached'})
      for(let attempt=0;attempt<12;attempt++) {
        await act('new','header')
        await loc('#marketMode').setChecked(market)
        await loc('#count').selectOption('4')
        await act('start','dialog')
        await loc('#decision [data-do=roll]').waitFor()
        if (market && !attempt) {
          // Independently project the centre of space 1 onto the 3D board.
          const point=await loc('#board').evaluate(host=>{
            const canvas=host.querySelector('canvas')
            const box=canvas.getBoundingClientRect()
            const w=parseFloat(host.style.getPropertyValue('--field'))
            const tilt=Math.PI*.216,y=27*Math.cos(tilt),z=27*Math.sin(tilt)
            const angle=Math.atan2(z-.24,y)
            const depth=(py,pz)=>(y-py)*Math.cos(angle)+(z-pz)*Math.sin(angle)
            const unit=w/12.34*depth(.064,0)/depth(.22,4*1.14)
            return {x:box.left+box.width/2-5*1.38*unit,y:box.top+box.height/2+((4*1.14-.24)*Math.cos(angle)-.22*Math.sin(angle))*unit}
          })
          await p.mouse.click(point.x,point.y)
          await loc('dialog[open] .mx-ticket').waitFor()
          assert.match(await loc('.mx-ticket h3').innerText(),/BitShares/)
          for(let i=0;i<4;i++) await act('orderBuy','dialog')
          await act('orderSell','dialog')
          assert.equal(await loc('#mxQty').innerText(),'+3')
          await shot('shares')
          await act('close','.modal-head')
          assert.equal(await loc('#receipt code').innerText(),'#000')
        }
        await act('roll','#decision')
        await loc('#decision :is([data-do=auction],[data-do=end])').first().waitFor()
        if (await loc('dialog[open]').count()) await act('close','.modal-head')
        if (await loc('#decision [data-do=auction]').count()) break
      }
      await act('auction','#decision')
      await loc('.live-auction #bid').fill('550')
      await shot('open')
      // We are the opening player. We don't need to wait for any seat to
      // pass. A higher simultaneous bid wins even if other offers follow.
      await act('bid','#decision')
      await loc('#decision [data-do=end]').waitFor()
      await act('proof','#receipt')
      const [download]=await Promise.all([p.waitForEvent('download'),act('download','dialog')])
      const bundle=JSON.parse(await readFile(await download.path(),'utf8'))
      await download.delete()
      const {data}=await replay(bundle)
      assert(bundle.meta.liveAuction)
      const award=bundle.history.at(-1).action
      assert.equal(award.type,'award')
      assert.equal(award.bids[0],550)
      assert.equal(award.bids.length,4)
      assert.equal(Math.max(...award.bids),550)
      assert.equal(data.state.tiles[data.state.players[0].position].owner,0)
      assert(!bundle.history.some(x=>['bid','pass'].includes(x.action?.type)))
      assert.deepEqual(errors,[])
      console.log(width,market?'Market':'Standard','auction replayed',award.bids)
    } catch(error) {
      console.log(errors, (await loc('body').innerText()).slice(-650))
      await shot('error')
      throw error
    } finally {await p.close()}
  }
} finally {await browser.close()}
