// Run against a matching standalone build. Keep regular board animation, real
// browser clicks, the five-second clock, signed dice and bot decisions intact.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { replay } from '../src/receipts.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const url = pathToFileURL(resolve(process.argv[2] || '../Coinopoly.html')).href
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [width, height] of [
    [1280, 820],
    [390, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: 'no-preference',
    })
    await page.context().setOffline(true)
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const view = (selector) => page.locator(selector)
    const click = (name, scope = '') =>
      view(scope + ' [data-do="' + name + '"]:visible')
        .first()
        .click()
    const dialog = view('dialog[open]')
    const close = () => click('close', 'dialog .modal-head')
    const rolling = view('#decision .quiet-turn')
    const submit = dialog.locator('[data-do=submitOrder]')
    const quantity = dialog.locator('output#mxQty')
    const net = async () => (await quantity.innerText()).trim().replaceAll('−', '-')
    const next = view('#decision :is([data-do=roll],[data-do=pass],[data-do=decline])').first()
    const tradePanel = async (sell = false) => {
      await click('marketDesk')
      await dialog.locator('.mx-item[data-do=order][data-id="1"]').click()
      assert.equal(await net(), '0')
      assert(await submit.isDisabled())
      await click(sell ? 'orderSell' : 'orderBuy', 'dialog')
      assert.equal(await net(), sell ? '-1' : '+1')
    }
    const endHumanTurn = async () => {
      await click('roll', '#decision')
      await view('#decision [data-do=buy], #decision [data-do=end]').first().waitFor()
      if (await dialog.isVisible()) await close()
      const buy = view('#decision [data-do=buy]')
      if (await buy.isVisible()) await buy.click()
      await click('end', '#decision')
      await view('#decision .waiting').waitFor()
    }
    // Record the actual click, not just the time we started waiting for the
    // button. A click deferred until the dice have landed must fail the test.
    const recordClick = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            document.addEventListener(
              'click',
              (e) =>
                resolve({
                  trading: !!e.target.closest('[data-do=submitOrder]'),
                  trusted: e.isTrusted,
                  rolling: !!document.querySelector('#decision .quiet-turn'),
                }),
              { once: true, capture: true },
            )
          }),
      )
    const tradeDuringRoll = async (sell) => {
      await endHumanTurn()
      // Open the buy panel during motion. Prepare the sale as the AI takes
      // its seat so the next roll must also start with the panel open.
      if (sell) await tradePanel(true)
      await rolling.waitFor()
      if (!sell) await tradePanel()
      assert.match(await submit.innerText(), sell ? /Send · Sell 1 BTS/ : /Send · Buy 1 BTS/)
      assert(await submit.isEnabled())
      const [clickState] = await Promise.all([recordClick(), submit.click()])
      assert.deepEqual(clickState, { trading: true, trusted: true, rolling: true })
      await dialog.waitFor({ state: 'hidden' })
      await view('#toast.show')
        .filter({ hasText: sell ? 'Sold 1 BTS' : 'Bought 1 BTS' })
        .waitFor()
      // The next signed decision may be the AI passing an auction to us.
      // It too must reach us while we're inspecting the opposite side.
      await tradePanel(!sell)
      assert.match(await submit.innerText(), /^Trade in [1-5]s$/)
      assert.equal(await next.isVisible(), false, 'AI must still be playing when editing begins')
      if (sell) {
        await click('orderBuy', 'dialog')
        await click('orderBuy', 'dialog')
      }
      await next.waitFor()
      assert(await quantity.isVisible(), 'Bot should advance with a property page open')
      assert.equal(await net(), sell ? '+3' : '-1', 'Bot move reset the selected quantity')
      await dialog.locator('[data-do=submitOrder]:enabled').waitFor()
      assert.match(await submit.innerText(), sell ? /Send · Buy 3 BTS/ : /Send · Sell 1 BTS/)
      await close()
      for (let i = 0; i < 12; i++) {
        await next.waitFor()
        if ((await next.getAttribute('data-do')) === 'roll') return
        await next.click()
      }
      assert.fail('Bot did not return control')
    }
    try {
      await page.goto(url)
      await view('#loading').waitFor({ state: 'detached' })
      await click('new', 'header')
      await view('#marketMode').check()
      await view('#count').selectOption('2')
      await view('#rounds').fill('3')
      await click('start', 'dialog')
      await tradeDuringRoll(false)
      await tradeDuringRoll(true)
      await click('proof', '#receipt')
      const [file] = await Promise.all([page.waitForEvent('download'), click('download', 'dialog')])
      const bundle = JSON.parse(await readFile(await file.path(), 'utf8'))
      await file.delete()
      const { data } = await replay(bundle)
      assert.equal(data.state.round, 3)
      assert.equal(data.state.turn, 0)
      assert.equal(data.state.tiles[1].shares[0], 0)
      const fills = []
      let rolls = 0
      for (const [i, entry] of bundle.history.entries()) {
        const a = entry.action
        if (a?.type === 'roll') rolls++
        if (a?.type !== 'market' || !a.orders[0]) continue
        assert.equal(bundle.history[i - 1].action.type, 'roll')
        assert.equal(entry.signatures.length, 2)
        assert.equal(entry.batch.signatures.length, 2)
        fills.push([rolls, a.orders[0].id, a.orders[0].quantity])
      }
      assert.deepEqual(fills, [
        [2, 1, 1],
        [4, 1, -1],
      ])
      assert.deepEqual(errors, [])
      console.log(width, 'passed signed buy and sale during AI rolls with continuous bot turns')
    } catch (error) {
      console.error(width, errors, (await view('body').innerText()).slice(0, 1400))
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
