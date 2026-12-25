// Run against the standalone edition. The game supplies its own dice.
// Start a fresh practice game if the opening roll isn't a network.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BOARD } from '../src/engine.js'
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
    page.setDefaultTimeout(6000)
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
        'Pizza',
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
      let id
      for (let attempt = 0; attempt < 30; attempt++) {
        await click('new', 'header')
        await view('[data-do="piece"][data-id="2"]').click()
        if (!attempt) await snap('pieces')
        await view('#count').selectOption('3')
        await click('start', 'dialog')
        await view('.seat img[alt="Doge"]').waitFor()
        assert.deepEqual(await view('.seat img').evaluateAll((els) => els.map((e) => e.alt)), [
          'Doge',
          'Lambo',
          'Pizza',
        ])
        await click('roll', '#decision')
        await view('#decision [data-do="buy"],#decision [data-do="end"]').first().waitFor()
        const faces = await view('#board canvas').getAttribute('data-faces')
        const where = faces
          .split(',')
          .map(Number)
          .reduce((a, b) => a + b)
        if (BOARD[where].kind === 'property') {
          id = where
          break
        }
        if (await view('dialog[open]').count()) await close()
      }
      assert(id)
      await click('buy', '#decision')
      await click('tile', '#decision')
      const name = BOARD[id].name,
        cost = BOARD[id].price / 2
      await view('.stake-head').getByText('Staking · 0/2').waitFor()
      assert((await view('.stakes').innerText()).includes(String(cost)))
      const balance = async () =>
        Number((await view('.seat .amount .money').first().innerText()).replace(/[^0-9]/g, ''))
      const initial = await balance()
      assert.equal(initial, 1000 - BOARD[id].price)
      await click('stake', 'dialog')
      await view('.stake-head').getByText('Staking · 1/2').waitFor()
      assert.equal(await balance(), initial - cost)
      await snap('stake')
      await click('stake', 'dialog')
      await view('.stake-head').getByText('Staking · 2/2').waitFor()
      assert.equal(await balance(), initial - cost * 2)
      assert.equal(await view('dialog [data-do="stake"]').count(), 0)
      assert.equal(await view('dialog').evaluate((d) => d.scrollWidth - d.clientWidth), 0)
      await close()
      await snap('staked-board')
      await click('tile', '#decision')
      await click('unstake', 'dialog')
      await view('.stake-head').getByText('Staking · 1/2').waitFor()
      assert.equal(await balance(), initial - cost * 2 + Math.floor(0.8 * cost))
      await click('mortgage', 'dialog')
      await click('holdings', '.tabs')
      await click('tile', '#feed')
      assert.equal(await view('.stakes button').count(), 0)
      await click('redeem', 'dialog')
      await click('proof', '#receipt')
      await click('verify', 'dialog')
      await page.getByText('Proof verified', { exact: true }).waitFor()
      assert.deepEqual(errors, [])
      console.log(
        width,
        webgl ? 'WebGL' : 'Canvas',
        name,
        'verified 2 stakes, refund, mortgage lock, redemption and signed history',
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
