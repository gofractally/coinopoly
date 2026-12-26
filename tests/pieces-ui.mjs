// Exercise an IPO and secondary trades against a computer buyer in the standalone edition.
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
            if (document.querySelector('#decision [data-do=readyIPOs]')) return 'done'
            // A bot starting with doubles can trigger several consecutive
            // real-time auctions before the human gets to manage their set.
            if (document.querySelector('#decision [data-auction-clock]')) return 'auction'
            if (document.querySelector('#decision [data-do=decline]')) return 'decline'
            if (
              /Opening/.test(document.querySelector('#round').textContent) &&
              document.querySelector('#decision [data-do=roll]:enabled')
            )
              return 'roll'
          })
          const type = await action.jsonValue()
          await action.dispose()
          if (type === 'done') return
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
      await opening()
      const initial = await balance()
      await snap('practice')
      const tile = async () => {
        await click('shares', '.tabs')
        await view('#feed [data-do="tile"][data-id="2"]').click()
      }
      const level = (n) =>
        view('.stake-head')
          .getByText(n === 5 ? 'Validator hub' : n + ' / 4 nodes', { exact: true })
          .waitFor()
      await tile()
      await level(1)
      const currentTier = () => view('dialog .rate-table [aria-current] dt').innerText()
      assert.equal(await currentTier(), '1 node')
      for (let i = 2; i <= 5; i++) {
        await click('stake', 'dialog')
        await level(i)
        assert.equal(await currentTier(), i===5?'Hub':i+' nodes')
        assert.equal(await balance(), initial - (i - 1) * 45)
      }
      assert.equal(await view('dialog [data-do="stake"]').count(), 0)
      await snap('hub')
      await close()
      await snap('staked-board')
      await click('readyIPOs', '#decision')
      await view('[data-do="prepareIPO"][data-id="2"]').click()
      await view('#quantity').fill('100')
      assert(await view('button[data-do="ipo"]').isDisabled())
      await view('#quantity').fill('30')
      await view('#lotPrice').fill('75')
      await snap('lot')
      await click('ipo', 'dialog')
      await view('#decision .auction-card').waitFor()
      assert.equal(await view('#decision [data-do=raise]').count(), 0)
      assert.match(await view('.bid-status').innerText(), /Your share lot/)
      await snap('live-ipo')
      const ready = () => view('#decision [data-do="roll"]').waitFor({ timeout: 15000 })
      await ready()
      const after = await balance()
      assert.equal(after, initial - 4 * 45 + 75)
      await tile()
      const shares = () => view('.dividend > b').allTextContents()
      assert.deepEqual(await shares(), ['70', '30'])
      assert.equal(
        await view('[data-do="unstake"],[data-do="sell"],[data-do="prepareIPO"]').count(),
        0,
      )
      assert.equal(await view('dialog').evaluate((d) => d.scrollWidth - d.clientWidth), 0)
      await snap('equity')
      await view('dialog .related [data-id="1"]').click()
      await level(1)
      assert.match(await view('.stake-lock').innerText(), /2\/3 fully owned.*100% of Hive/s)
      assert.equal(await view('dialog [data-do="stake"]').count(), 0)
      assert.equal(await view('dialog [data-do="unstake"]').count(), 1)
      await view('.stake-lock').scrollIntoViewIfNeeded()
      await snap('set-lock')
      await view('dialog .related [data-id="2"]').click()
      await click('offerLot', 'dialog')
      await view('#quantity').fill('5')
      await view('#lotPrice').fill('5')
      await click('sellShares', 'dialog')
      await ready()
      assert.equal(await balance(), after + 5)
      await tile()
      assert.deepEqual(await shares(), ['65', '35'])
      await click('requestLot', 'dialog')
      await view('#quantity').fill('35')
      await view('#lotPrice').fill('300')
      await click('buyShares', 'dialog')
      await ready()
      assert.equal(await balance(), after + 5 - 300)
      await tile()
      assert.deepEqual(await shares(), ['100'])
      await view('dialog .related [data-id="1"]').click()
      assert.equal(await view('.stake-lock').count(), 0)
      assert.equal(await view('dialog [data-do="stake"]').count(), 1)
      await view('dialog .related [data-id="2"]').click()
      await click('unstake', 'dialog')
      await level(4)
      assert.equal(await balance(), after + 5 - 300 + 36)
      await close()
      await click('proof', '#receipt')
      await click('verify', 'dialog')
      await page.getByText('Proof verified', { exact: true }).waitFor()
      // Start a fresh turn budget to test a whole-network sale independently.
      await page.reload()
      await view('#loading').waitFor({ state: 'detached' })
      await click('new', 'header')
      await view('#preset').selectOption('ipo')
      await view('#count').selectOption('2')
      await click('start', 'dialog')
      await opening()
      await ready()
      await tile()
      await view('dialog .related [data-id="3"]').click()
      await click('sell', 'dialog')
      await ready()
      await tile()
      await level(1)
      assert.match(await view('.stake-lock').innerText(), /2\/3 fully owned.*100% of EOS/s)
      assert.equal(await view('dialog [data-do="stake"]').count(), 0)
      assert.equal(await view('dialog [data-do="unstake"]').count(), 1)
      assert.deepEqual(errors, [])
      console.log(
        width,
        webgl ? 'WebGL' : 'Canvas',
        'verified Whale, nodes, hub, IPO, share sale, buyback, stake lock, refund and signed history',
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
