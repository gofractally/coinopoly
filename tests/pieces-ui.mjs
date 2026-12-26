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
    page.setDefaultTimeout(10000)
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
    try {
      await page.goto(pathToFileURL(resolve(file)).href)
      await view('#loading').waitFor({ state: 'detached' })
      await snap('board')
      assert.deepEqual(await view('.seat img').evaluateAll((els) => els.map((e) => e.alt)), [
        'Lambo',
        'Anon',
        'Doge',
        'Rocket',
      ])
      await click('tiles', '.tools')
      for (let i = 1; i <= 3; i++) {
        const node = view('dialog [data-do="tile"][data-id="' + i + '"]')
        assert((await node.innerText()).includes(['BitShares', 'Hive', 'EOS'][i - 1]))
      }
      await view('dialog [data-do="tile"][data-id="2"]').click()
      await view('dialog').getByText('Light blue · HIVE', { exact: true }).waitFor()
      await snap('hive')
      await close()
      await click('new', 'header')
      assert.equal(await view('.piece-choice').count(), 7)
      await view('button[data-do="piece"][data-id="4"]').click()
      await view('#preset').selectOption('ipo')
      await view('#count').selectOption('2')
      await snap('pieces')
      await click('start', 'dialog')
      await view('.seat img[alt="Whale"]').waitFor()
      assert.deepEqual(await view('.seat img').evaluateAll((els) => els.map((e) => e.alt)), [
        'Whale',
        'Lambo',
      ])
      const balance = async () =>
        Number((await view('.seat .amount .money').first().innerText()).replace(/[^0-9]/g, ''))
      assert.equal(await balance(), 595)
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
      for (let i = 2; i <= 5; i++) {
        await click('stake', 'dialog')
        await level(i)
        assert.equal(await balance(), 595 - (i - 1) * 45)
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
      const ready = () => view('#decision [data-do="roll"]').waitFor({ timeout: 15000 })
      await ready()
      const after = await balance()
      assert(after >= 490)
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
      await view('#quantity').fill('1.5')
      assert(await view('[data-do=sellShares]').isDisabled())
      assert.match(await view('#lotOutput').innerText(), /whole shares/)
      await view('#quantity').fill('5')
      await view('#lotPrice').fill('5')
      assert.match(await view('[data-do=sellShares]').innerText(), /Trade in [1-5]s/)
      await click('sellShares', 'dialog')
      await ready()
      assert.equal(await balance(), after + 5)
      await tile()
      assert.deepEqual(await shares(), ['65', '35'])
      await click('requestLot', 'dialog')
      await view('#quantity').fill('35')
      await view('#lotPrice').fill('300')
      assert.match(await view('[data-do=buyShares]').innerText(), /Trade in [1-5]s/)
      await click('buyShares', 'dialog')
      await ready()
      assert.equal(await balance(), after + 5 - 300)
      await tile()
      assert.deepEqual(await shares(), ['100'])
      assert(await view('dialog [data-do=sell]').isDisabled())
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
