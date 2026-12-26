// Exercise the two-way network pool and building rules in the standalone edition.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [file, directory] = process.argv.slice(2)
if (directory) await mkdir(directory, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [width, height, webgl] of [
    [1440, 900, true],
    [390, 844, false],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(18000)
    if (!webgl)
      await page.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type === 'webgl2' ? null : get.call(this, type, ...args)
        }
      })
    const view = (s) => page.locator(s)
    const click = async (action, scope = '') =>
      view(scope + ' [data-do="' + action + '"]:visible')
        .first()
        .click()
    const snap = async (tag) =>
      directory && page.screenshot({ path: join(directory, width + '-' + tag + '.png') })
    const close = () => click('close', '.modal-head')
    const labels = () =>
      view('.seat').evaluateAll((els) =>
        els.map((e) => [e.querySelector('.who strong').textContent, e.querySelector('.player-piece').alt]),
      )
    try {
      await page.goto(pathToFileURL(resolve(file)).href)
      await view('#loading').waitFor({ state: 'detached' })
      await snap('board')
      assert.deepEqual(await labels(), [['You', 'Lambo'], ['Bytemaster', 'Anon'], ['Vitalik', 'Doge'], ['Adam', 'Rocket']])
      assert.equal(await view('.seat .portrait').count(), 3)
      assert.equal(await view('.seat .profile-icon').count(), 1)
      for (const seat of await view('.seat').all()) {
        const ok = await seat.evaluate(el => {
          const face = el.querySelector('.portrait,.profile-icon').getBoundingClientRect()
          const img = el.querySelector('.player-piece')
          const p = img.getBoundingClientRect()
          const text = el.querySelector('.who').getBoundingClientRect()
          return img.naturalWidth > 0 && p.width >= 24 && p.left < face.right && p.top < face.bottom &&
            p.bottom > face.bottom && p.right > face.right && p.right <= text.left + 1
        })
        assert(ok, 'Each piece overlaps the lower corner of the face, clear of the name')
      }
      await click('tiles', '.tools')
      for (let i = 1; i <= 3; i++) {
        const node = view('dialog [data-do="tile"][data-id="' + i + '"]')
        assert((await node.innerText()).includes(['BitShares', 'Hive', 'EOS'][i - 1]))
        assert.equal(await node.locator('small').innerText(), ['#6','#8','#9'][i-1])
      }
      await view('dialog [data-do="tile"][data-id="2"]').click()
      await view('dialog').getByText('Light blue · HIVE', { exact: true }).waitFor()
      assert.deepEqual(await view('dialog .related strong').allTextContents(), ['BTS','HIVE','EOS'])
      assert.equal(await view('dialog .rate-table dt').count(), 8)
      await snap('hive')
      await close()
      await click('new', 'header')
      await view('.piece-choice img').evaluateAll(images => Promise.all(images.map(img => img.decode())))
      const choices = await view('.piece-choice').evaluateAll(buttons => buttons.map(b => {
        const {left, right, top} = b.getBoundingClientRect()
        return {name:b.textContent.trim(), id:Number(b.dataset.id), left, right, top, image:b.querySelector('img').naturalWidth}
      }))
      assert.deepEqual(choices.map(b => b.name), ['Lambo', 'Anon', 'Doge', 'Rocket', 'Whale', 'Bull', 'Bear'])
      assert(choices.every((b, i) => b.id === i && b.image > 0))
      assert.equal(new Set(choices.map(b => b.top)).size, width < 540 ? 2 : 1)
      if (width < 540) {
        const center = (first, last) => (choices[first].left + choices[last].right) / 2
        assert(Math.abs(center(0, 3) - center(4, 6)) < 1, 'Second row is centered')
      }
      await view('button[data-do="piece"][data-id="4"]').click()
      assert.equal(await view('#lineup .player-piece').first().getAttribute('alt'), 'Lambo')
      await view('#preset').selectOption('ipo')
      // A short horizon keeps automated valuation from accumulating a
      // position before we can inspect the precise opening pool quotes.
      await view('#finish').selectOption('limit')
      await view('#rounds').fill('1')
      await view('#count').selectOption('2')
      assert.equal(await view('#lineup .portrait').count(), 1)
      assert.equal(await view('#cast-1 option').count(), 17)
      const opening = async () => {
        // Ties need another opening roll. The other seat may start first.
        await view('#round')
          .filter({ hasText: /Opening/ })
          .waitFor()
        for (;;) {
          const action = await page.waitForFunction(() => {
            if (document.querySelector('dialog[open] .signal-card')) return 'card'
            if (document.querySelector('#decision [data-do=end]:enabled, #decision [data-do=auction]:enabled')) return 'done'
            // A bot starting with doubles can trigger several consecutive
            // real-time auctions before the human gets to manage their set.
            if (document.querySelector('#decision [data-auction-clock]')) return 'auction'
            if (document.querySelector('#decision [data-do=decline]')) return 'decline'
            if (document.querySelector('#decision [data-do=roll]:enabled')) return 'roll'
          })
          const type = await action.jsonValue()
          await action.dispose()
          if (type === 'done') return
          if (type === 'card') { await close(); continue }
          const before = await view('#receipt code').textContent()
          if (type !== 'auction') await click(type, '#decision')
          await page.waitForFunction(
            (prev) => document.querySelector('#receipt code').textContent !== prev,
            before,
          )
        }
      }
      await snap('pieces')
      await click('start', 'dialog')
      await view('.seat img[alt="Whale"]').waitFor()
      assert.deepEqual(await labels(), [['You', 'Whale'], ['Bytemaster', 'Lambo']])
      const balance = async () =>
        Number((await view('.seat .amount .money').first().innerText()).replace(/[^0-9]/g, ''))
      assert.equal(await balance(), 595)
      await click('holdings', '.tabs')
      await view('#feed [data-do="tile"][data-id="2"]').click()
      assert.equal(await view('dialog [data-do=stake],dialog [data-do=trade]').count(),0)
      assert.equal(await view('dialog [data-do=marketLot],dialog [data-do=cashoutLot]').count(),2)
      await close()
      await opening()
      const initial = await balance()
      await snap('practice')
      const tile = async () => {
        await click('holdings', '.tabs')
        await view('#feed [data-do="tile"][data-id="2"]').click()
      }
      const level = (n) =>
        view('.stake-head')
          .getByText(n === 5 ? 'Validator hub' : n + ' / 4 nodes', { exact: true })
          .waitFor()
      await tile()
      await level(1)
      const shares = () => view('.dividend > b').allTextContents()
      const reserve = async () => Number((await view('dialog [data-market-reserve]').innerText()).replace(/[^0-9.]/g,''))
      assert.deepEqual(await shares(),['80','20'])
      assert.equal(await reserve(),31.5)
      const currentTier = () => view('dialog .rate-table [aria-current] dt').innerText()
      assert.equal(await currentTier(), '1 node')
      for (let i = 2; i <= 5; i++) {
        await click('stake', 'dialog')
        await level(i)
        assert.equal(await currentTier(), i===5?'Hub':i+' nodes')
        assert.equal(await balance(), initial - (i - 1) * 45)
        assert.equal(await reserve(),31.5 + (i - 1) * 9)
      }
      assert.equal(await view('dialog [data-do="stake"]').count(), 0)
      await snap('hub')
      await close()
      await snap('staked-board')
      await tile()
      assert.equal(await view('dialog [data-do=prepareIPO]').count(),1)
      assert.match(await view('dialog [data-market-unit]').innerText(),/3\.375/)
      await click('cashoutLot', 'dialog')
      await view('#quantity').fill('100')
      assert(await view('button[data-do="sellMarket"]').isDisabled())
      await view('#quantity').fill('5')
      assert.match(await view('#lotOutput').innerText(), /80 → 75.*Price impact.*Below 80 shares/s)
      assert.match(await view('[data-do=sellMarket]').innerText(), /Send · Sell 5.*13/)
      await snap('lot')
      await click('sellMarket', 'dialog')
      const ready = () => view('dialog').waitFor({state:'hidden'})
      await ready()
      const after = await balance()
      assert.equal(after, initial - 4 * 45 + 13)
      await tile()
      // Bytemaster may buy the discounted shares while we edit the next
      // order. Check the exact reserve movement, including that fill.
      const checkPool=async (human,units,cash)=>{
        // Read both entries in the same render, even if another fill is due.
        const {split,total}=await view('dialog[open]').evaluate(el=>({
          split:[...el.querySelectorAll('.dividend > b')].map(t=>Number(t.textContent)),
          total:Number(el.querySelector('[data-market-reserve]').textContent.replace(/[^0-9.]/g,'')),
        }))
        assert.equal(split[0],human)
        assert.equal(split.reduce((a,b)=>a+b),100)
        const pool=split.at(-1)
        const delta=units-pool
        const next=delta>=0 ? cash+Math.ceil(cash*delta/pool) : cash-Math.floor(cash*(-delta)/pool)
        assert.equal(total,next)
        return {pool,cash:next}
      }
      await checkPool(75,25,54.5)
      assert.equal(await view('dialog [data-do=unstake],dialog [data-do=sell],dialog [data-do=mortgage]').count(),0)
      assert.equal(await view('dialog').evaluate((d) => d.scrollWidth - d.clientWidth), 0)
      await view('dialog .pool-info').scrollIntoViewIfNeeded()
      await snap('equity')
      await view('dialog .related [data-id="1"]').click()
      await level(1)
      assert.match(await view('.stake-lock').innerText(), /2\/3 eligible.*80%.*Hive/s)
      assert.equal(await view('dialog [data-do="stake"]').count(), 0)
      assert.equal(await view('dialog [data-do="unstake"]').count(), 1)
      await view('.stake-lock').scrollIntoViewIfNeeded()
      await snap('set-lock')
      await view('dialog .related [data-id="2"]').click()
      await click('marketLot', 'dialog')
      await view('#quantity').fill('25')
      assert(await view('[data-do=buyMarket]').isDisabled())
      await view('#quantity').fill('5')
      assert.match(await view('#lotOutput').innerText(), /75 → 80.*Price impact.*You pay/s)
      await view('dialog [data-do=buyMarket]:enabled').waitFor()
      const buyback=view('dialog [data-do=buyMarket]')
      if ((await buyback.innerText()).startsWith('Review new total')) {
        assert.match(await view('#poolUpdate').innerText(),/Total changed from/)
        await buyback.click()
        assert.equal(await balance(),after)
      }
      const position=(await view('#poolPosition').innerText()).match(/75% held · (\d+) shares and ◈ ([\d.]+)/)
      assert(position)
      const units=Number(position[1]), cash=Number(position[2])
      const cost=Math.ceil(cash*5/(units-5))
      assert.equal(await buyback.innerText(),'Send · Buy 5 · ◈ '+cost)
      await snap('buyback')
      await click('buyMarket', 'dialog')
      await ready()
      assert.equal(await balance(),after-cost)
      await tile()
      const held=await checkPool(80,units-5,cash+cost)
      await view('dialog .related [data-id="1"]').click()
      assert.equal(await view('.stake-lock').count(), 0)
      assert.equal(await view('dialog [data-do="stake"]').count(), 1)
      await view('dialog .related [data-id="2"]').click()
      await click('unstake', 'dialog')
      await level(4)
      assert.equal(await balance(),after-cost+36)
      await checkPool(80,held.pool,held.cash)
      await close()
      await click('proof', '#receipt')
      await click('verify', 'dialog')
      await page.getByText('Proof verified', { exact: true }).waitFor()
      // Start a fresh turn budget to test a whole-network sale independently.
      await page.reload()
      await view('#loading').waitFor({ state: 'detached' })
      await click('new', 'header')
      await view('#preset').selectOption('ipo')
      // A short horizon keeps automated valuation from accumulating a
      // position before we can inspect the precise opening pool quotes.
      await view('#finish').selectOption('limit')
      await view('#rounds').fill('1')
      await view('#count').selectOption('2')
      await click('start', 'dialog')
      await opening()
      await ready()
      await tile()
      await view('dialog .related [data-id="3"]').click()
      const beforeSale = await balance()
      const paid = Number((await view('dialog [data-do=sell]').innerText()).replace(/[^0-9]/g,''))
      await click('sell', 'dialog')
      await ready()
      await page.waitForFunction(expected=>Number(document.querySelector('.seat .amount .money').innerText.replace(/[^0-9]/g,''))===expected,beforeSale+paid)
      await tile()
      await level(1)
      assert.match(await view('.stake-lock').innerText(), /2\/3 eligible.*80%.*EOS/s)
      assert.equal(await view('dialog [data-do="stake"]').count(), 0)
      assert.equal(await view('dialog [data-do="unstake"]').count(), 1)
      // With an incomplete set the operator can still sell to the pool,
      // then auction a lot of the remaining shares without diluting anyone.
      const beforePool = await balance()
      await click('cashoutLot','dialog')
      await view('#quantity').fill('5')
      await click('sellMarket','dialog')
      await ready()
      assert.equal(await balance(),beforePool+6)
      await tile()
      assert.deepEqual(await shares(),['75','25'])
      assert.equal(await reserve(),25.5)
      await click('prepareIPO','dialog')
      assert.equal(await view('#quantity').getAttribute('max'),'75')
      await view('#quantity').fill('76')
      assert(await view('[data-do=ipo]').isDisabled())
      await view('#quantity').fill('25')
      assert.equal(await view('#lotPrice').inputValue(),'13')
      assert.match(await view('#lotOutput').innerText(),/Sell to pool now.*12.*ICO opening bid.*13.*75 → 50/s)
      await snap('ico')
      await click('ipo','dialog')
      await view('#decision .auction-card').waitFor()
      assert.match(await view('.auction-card').innerText(),/ICO · 25 of 100 shares.*Pool spot.*25% of rent/is)
      assert.equal(await view('#decision [data-do=raise]').count(),0)
      await snap('live-ico')
      await view('#decision .auction-card').waitFor({state:'hidden'})
      assert.equal(await balance(),beforePool+19)
      await tile()
      assert.deepEqual(await shares(),['50','25','25'])
      assert.equal(await reserve(),25.5)
      assert.equal(await view('dialog [data-do=prepareIPO]').count(),0)
      await close()
      await click('proof','#receipt')
      await click('verify','dialog')
      await page.getByText('Proof verified',{exact:true}).waitFor()
      assert.deepEqual(errors, [])
      console.log(
        width,
        webgl ? 'WebGL' : 'Canvas',
        'verified Whale, nodes, hub, pool sale, buyback, ICO, stake lock, refund and signed history',
      )
    } catch (e) {
      await snap('error')
      throw e
    }
    await page.close()
  }
} finally {
  await browser.close()
}
