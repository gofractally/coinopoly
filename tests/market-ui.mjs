// Run against a matching standalone build, offline with Chrome. The optional second
// argument is a screenshot directory. The browser chooses and signs all dice normally.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { replay } from '../src/receipts.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [file = '../Coinopoly.html', directory] = process.argv.slice(2)
if (directory) await mkdir(directory, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.context().setOffline(true)
    const view = (selector) => page.locator(selector)
    const dialog = view('dialog[open]')
    const action = (key, scope = '') => view(scope + ' [data-do="' + key + '"]:visible').first()
    const click = (key, scope) => action(key, scope).click()
    const close = () => click('close', 'dialog .modal-head')
    const shot = async (name) =>
      directory && page.screenshot({ path: join(directory, width + '-' + name + '.png') })
    const fits = async () => {
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      assert(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
    }
    const start = async (market) => {
      await click('new', 'header')
      const toggle = view('#marketMode')
      await toggle.waitFor()
      assert.equal(await toggle.isChecked(), false, 'Market must be opt-in')
      await toggle.setChecked(market)
      await view('#count').selectOption('2')
      await view('#rounds').fill('3')
      await click('start', 'dialog')
      await dialog.waitFor({ state: 'hidden' })
      await action('roll', '#decision').waitFor()
      assert.equal(await view('#seats .seat').count(), 2)
    }
    const desk = async () => {
      await click('marketDesk')
      await click('desk-all', 'dialog')
      assert.equal(await dialog.locator('.mx-item').count(), 27)
    }
    const submit = action('submitOrder', 'dialog')
    const quantity = dialog.locator('output#mxQty')
    const net = async () => (await quantity.innerText()).trim().replaceAll('−', '-')
    const inspectControls = async (id = 1) => {
      await dialog.locator('.mx-equity').waitFor()
      await dialog.locator('.mx-ticket').waitFor()
      assert.equal(await submit.getAttribute('data-id'), String(id))
      assert.equal(await net(), '0')
      assert(await submit.isDisabled(), 'Send must start disabled')
      assert.equal(
        await dialog.locator('#mxSlider, input#mxQty, [data-do=mxMore], [data-do=mxLess], #mxLimit, [data-do=queueOrder], [data-do=cancelOrder]').count(),
        0,
      )
      if (id === 1) assert.match(await dialog.innerText(), /BitShares/)
    }
    const adjust = async (steps) => {
      const prior = await view('#receipt code').innerText()
      let value = Number(await net())
      for (const step of steps) {
        await click(step === '+' ? 'orderBuy' : 'orderSell', 'dialog')
        value += step === '+' ? 1 : -1
        assert.equal(await net(), value > 0 ? '+' + value : String(value))
        if (!value) assert(await submit.isDisabled())
        assert.equal(await view('#receipt code').innerText(), prior, 'Only Send can sign a trade')
      }
    }
    const ticket = async (id = 1) => {
      await dialog.locator('.mx-item[data-do="order"][data-id="' + id + '"]').click()
      await inspectControls(id)
    }
    const checkCountdown = async () => {
      assert(await submit.isDisabled(), 'Changing the title, side or turn must not unlock trading')
      assert.match(await submit.innerText(), /^Trade in [1-5]s$/)
    }
    const delays = []
    const waitForTrade = async (clickedAt) => {
      await checkCountdown()
      await submit.filter({ hasText: 'Trade in 1s' }).waitFor()
      assert(await submit.isDisabled())
      // Do not refresh the ticket or change the amount. The clock alone must
      // enable trading. Click times and performance.now share a monotonic clock.
      const ready = await page.waitForFunction(
        () =>
          document.querySelector('dialog[open] [data-do=submitOrder]:enabled') && performance.now(),
      )
      const elapsed = (await ready.jsonValue()) - clickedAt
      delays.push(Math.round(elapsed))
      assert(elapsed >= 5000 && elapsed < 7000, 'Unexpected trade delay of ' + elapsed + ' ms')
    }
    const turn = async (checkAcrossTurn = false) => {
      await click('roll', '#decision')
      await view('#decision [data-do=buy], #decision [data-do=end]').first().waitFor()
      if (await dialog.isVisible()) await close() // A Chance or Community draw.
      const buy = action('buy', '#decision')
      if (await buy.isVisible()) {
        if (await buy.isEnabled()) await buy.click()
        else {
          await click('auction', '#decision')
          await view('#decision [data-do=pass], #decision [data-do=end]').first().waitFor()
          if (await action('pass', '#decision').isVisible()) await click('pass', '#decision')
        }
      }
      await click('end', '#decision')
      if (checkAcrossTurn) {
        await view('#decision .waiting').waitFor()
        await desk()
        await ticket()
        await adjust('+')
        await checkCountdown()
        await close()
      }
      // The computer may invite us into an auction or offer before it ends its turn.
      for (let i = 0; i < 16; i++) {
        const next = view(
          '#decision :is([data-do=roll],[data-do=pass],[data-do=decline],[data-do=exit])',
        ).first()
        await next.waitFor()
        if (['roll', 'exit'].includes(await next.getAttribute('data-do'))) return
        await next.click()
      }
      assert.fail('Computer turn did not finish')
    }
    const proof = async () => {
      await click('proof', '#receipt')
      await dialog.getByText(/2 \/ 2 signatures/).waitFor()
      const [file] = await Promise.all([page.waitForEvent('download'), click('download', 'dialog')])
      const bundle = JSON.parse(await readFile(await file.path(), 'utf8'))
      await file.delete()
      const { data } = await replay(bundle)
      assert.equal(bundle.proof.signatures.length, 2)
      await click('verify', 'dialog')
      await dialog.getByText('Proof verified', { exact: true }).waitFor()
      await close()
      return { bundle, state: data.state }
    }
    // Solo signing can finish between two browser frames. Observe the controls
    // directly so checking the lock doesn't require slowing down Web Crypto.
    const watchRollLock = () =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const decision = document.querySelector('#decision')
            let clickedAt
            document.querySelector('dialog[open] [data-do=submitOrder]').addEventListener(
              'click',
              (event) => {
                clickedAt = event.timeStamp
              },
              { once: true, capture: true },
            )
            const stop = (locked) => {
              observer.disconnect()
              clearTimeout(timer)
              resolve(locked && clickedAt)
            }
            const observer = new MutationObserver(() => {
              if (!decision.querySelector('[data-do="roll"]:enabled')) stop(true)
            })
            const timer = setTimeout(() => stop(false), 4000)
            observer.observe(decision, { childList: true, subtree: true, attributes: true })
          }),
      )
    const cents = (n) => Math.round(n * 100)
    const trade = async (before, quantity) => {
      const n = Math.abs(quantity),
        side = Math.sign(quantity)
      assert.equal(Number(await net()), quantity)
      assert.doesNotMatch(
        await dialog.innerText(),
        /queue order|max cost|min proceeds|price limit/i,
      )
      assert.equal(await view('#receipt code').innerText(), '#' + String(before.bundle.proof.sequence).padStart(3,'0'))
      assert.match(await view('#mxQuote').innerText(), /3% fee/)
      if (before.clickedAt) await waitForTrade(before.clickedAt)
      const label = await submit.innerText()
      assert(label.startsWith('Send · ' + (side > 0 ? 'Buy ' : 'Sell ') + n + ' BTS'), label)
      const quote = Number(label.split('◈').at(-1).replaceAll(',', ''))
      assert(quote > 0)
      const [clickedAt] = await Promise.all([watchRollLock(), submit.click()])
      assert(clickedAt, 'Rolling must be unavailable while a trade is being signed')
      await dialog.waitFor({ state: 'hidden' })
      const sequence = before.bundle.proof.sequence + 1
      await view('#receipt code')
        .filter({ hasText: '#' + String(sequence).padStart(3, '0') })
        .waitFor()
      await view('#toast.show')
        .filter({ hasText: (side > 0 ? 'Bought ' : 'Sold ') + n + ' BTS' })
        .waitFor()
      await view('#decision [data-do="roll"]:enabled').waitFor()
      if (side < 0) await shot('trade-confirmation')
      const after = await proof()
      const { bundle, state } = after
      assert.equal(bundle.proof.sequence, sequence)
      assert.equal(state.phase, 'roll')
      assert.equal(state.turn, 0)
      assert.deepEqual(state.dice, [0, 0])
      const { action: move, batch, reveals, tradeWitness } = bundle.history.at(-1)
      assert.equal(move.type, 'market')
      assert.deepEqual(reveals, [])
      // A signed link to the previous fill complements the live timer check.
      // A replay file on its own cannot measure how long the user waited.
      if (before.clickedAt) {
        assert.deepEqual(tradeWitness, {
          minimumMs: 5000,
          previous: [{ seat: 0, sequence: before.bundle.proof.sequence }],
        })
      } else assert.equal(tradeWitness, undefined)
      assert.equal(move.orders.length, 2)
      assert.equal(move.orders[0].seat, 0)
      assert.equal(move.orders[0].id, 1)
      assert.equal(move.orders[0].quantity, quantity)
      assert.equal(move.orders[0].limit, quote, 'The signed price must match the button')
      assert.equal(move.orders[1], null)
      for (const field of ['signatures', 'commitments', 'salts', 'openings']) {
        assert.equal(batch[field].length, 2, 'Both seats must participate, even when passing')
      }
      const fill = state.lastBatch[0]
      assert(fill.filled)
      assert.equal(fill.total, quote, 'No competing orders can change this fill')
      assert.equal(fill.quantity, quantity)
      assert.equal(cents(fill.fee), Math.ceil((cents(fill.gross) * 3) / 100))
      assert.equal(cents(fill.total), cents(fill.gross) + side * cents(fill.fee))
      assert.equal(
        cents(state.players[0].balance),
        cents(before.state.players[0].balance) - side * cents(fill.total),
      )
      const prior = before.state.tiles[1],
        tile = state.tiles[1]
      assert.equal(tile.issued, false)
      assert.equal(tile.shares[0], prior.shares[0] + quantity)
      assert.equal(tile.inventory, prior.inventory - quantity)
      assert.equal(cents(tile.cash), cents(prior.cash) + side * cents(fill.gross))
      return { ...after, clickedAt }
    }
    try {
      await page.goto(pathToFileURL(resolve(file)).href)
      await view('#loading').waitFor({ state: 'detached' })
      assert.equal(await view('[data-do=marketDesk]').count(), 0)
      await start(true)
      const opening = await proof()
      assert.equal(opening.bundle.meta.marketMode, true)
      assert.equal(opening.bundle.meta.terms.marketMode, true)
      assert.equal(opening.bundle.proof.sequence, 0)
      assert.equal(opening.state.tiles[1].shares[0], 0)
      // A property page opened directly must have the same ticket as Market.
      await click('tiles', '.tools')
      await dialog.locator('[data-do=tile][data-id="1"]').click()
      await inspectControls()
      await adjust('+-')
      await close()
      await desk()
      await click('desk-traffic', 'dialog')
      assert.equal(await dialog.locator('.mx-item').count(), 27)
      await fits()
      await shot('forecast')
      await click('desk-all', 'dialog')
      await ticket()
      assert(await action('orderSell', 'dialog').isDisabled())
      await adjust('++++-')
      assert.equal(await net(), '+3')
      assert(await submit.isEnabled())
      assert.equal(await view('#receipt code').innerText(), '#000')
      await fits()
      await shot('prelanding')
      const first = await trade(opening, 3)
      await desk()
      await ticket(2)
      await adjust('+')
      await checkCountdown()
      await shot('cooldown')
      await close()
      await desk()
      await ticket()
      await adjust('-')
      await checkCountdown()
      await adjust('+++')
      const bought = await trade(first, 2)
      assert.equal(bought.state.tiles[1].shares[0], 5)
      assert(bought.state.tiles[1].cash > 0)
      const tampered = structuredClone(bought.bundle)
      tampered.history.at(-1).action.orders[0].quantity++
      await assert.rejects(replay(tampered), /Altered market order/)
      const missing = structuredClone(bought.bundle)
      missing.history.at(-1).batch.signatures.pop()
      await assert.rejects(replay(missing), /Every seat must sign/)
      const shortened = structuredClone(bought.bundle)
      shortened.history.at(-1).tradeWitness.minimumMs = 4999
      await assert.rejects(replay(shortened), /altered trading interval/)

      await click('holdings', '.tabs')
      const holding = view('#feed .mx-item[data-do="tile"][data-id="1"]')
      assert.match(await holding.innerText(), /5% held/)
      assert.equal(await view('#feed .mx-queued').count(), 0)
      await holding.click()
      await inspectControls()
      await adjust('--')
      await fits()
      await shot('ownership')
      const sold = await trade(bought, -2)
      assert.equal(sold.state.tiles[1].shares[0], 3)
      assert.match(await holding.innerText(), /3% held/)
      assert.equal(sold.state.round, 1)
      assert.deepEqual(
        sold.bundle.history.slice(1).map((e) => e.action.orders[0].quantity),
        [3, 2, -2],
      )
      assert.equal(
        sold.bundle.proof.balances.reduce((a, b) => a + b, 0),
        2000,
      )

      for (let round = 1; round <= 3; round++) await turn(round === 1)
      await dialog.getByText('Final payouts', { exact: true }).waitFor()
      const amounts = (await dialog.locator('.payout > b').allTextContents()).map((s) =>
        Number(s.replaceAll(',', '')),
      )
      assert.equal(amounts.length, 2)
      assert.equal(amounts[0] + amounts[1], 2000)
      await shot('payouts')
      await close()
      const final = await proof()
      assert.equal(final.state.phase, 'over')
      assert.equal(final.bundle.proof.final, true)
      assert.equal(final.bundle.history.filter((e) => e.action?.type === 'roll').length, 6)
      assert.equal(final.bundle.history.filter((e) => e.action?.type === 'end').length, 6)
      assert.deepEqual(final.bundle.proof.balances, amounts)
      assert.equal(final.state.tiles[1].cash, 0)

      await start(false)
      assert.equal(await view('[data-do=marketDesk], .mx-queued').count(), 0)
      const fresh = await proof()
      assert.equal(fresh.bundle.proof.sequence, 0)
      assert.equal(Object.hasOwn(fresh.bundle.meta.terms, 'marketMode'), false)
      assert.equal(fresh.state.tiles[1].shares, null)
      assert.deepEqual(errors, [])
      console.log(
        width,
        'passed signed trades, player cooldown, whole shares, portfolio, payouts and standard restart',
        delays,
        'ms to unlock',
      )
    } catch (error) {
      await shot('error')
      console.error(width, errors, (await view('body').innerText()).slice(0, 1400))
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
