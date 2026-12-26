// Exercise the offline player on a phone and desktop without changing a match.
import { startSolo } from './landing.mjs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { boardFor, CIRCUIT } from '../src/engine.js'
import { cardRule } from '../src/events.js'
const BOARD = boardFor({route:CIRCUIT})
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [game = '../Coinopoly.html', folder] = process.argv.slice(2)
if (folder) await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 800 },
      reducedMotion: 'reduce',
    })
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.setDefaultTimeout(5000)
    await page.goto(pathToFileURL(resolve(game)).href)
    await startSolo(page)
    const shot = async (name) =>
      folder && page.screenshot({ path: join(folder, name + '-' + width + '.png') })
    const dialog = page.locator('dialog[open]')
    const click = (name) => dialog.getByRole('button', { name, exact: true }).click()
    await page.locator('header [data-do=help]').click()
    assert.match(await dialog.innerText(),/Income Tax Due/)
    assert.match(await dialog.innerText(),/22 networks/)
    await click('Browse both decks')
    for (const space of [BOARD[4], BOARD[14]]) {
      await click(space.name)
      for (const card of space.cards) {
        const face = dialog.locator('.signal-card')
        assert.equal(await face.locator('h3').innerText(), card.title)
        assert.equal(await face.locator('p').innerText(), card.fact)
        assert.equal(await face.locator('.card-effect').innerText(), cardRule(card))
        assert((await face.locator('.card-line').innerText()).includes(String(card.year)))
        assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        if (
          [
            'Market Crash','Lose Keys',
            'Block Found',
            'Double Spend',
            'Account Phished',
            'Staking Rewards',
          ].includes(card.title)
        )
          await shot(card.title)
        await click('Next')
      }
      assert.equal(await dialog.locator('h3').innerText(), space.cards[0].title)
    }
    await click('Close')
    await page.locator('.tools [data-do=markets]').click()
    const ordered = BOARD.filter((t) => t.kind === 'property').sort((a, b) => b.cap - a.cap)
    assert.equal(ordered.length,22)
    assert.deepEqual(
      await dialog.locator('.market-row strong').allTextContents(),
      ordered.map((t) => t.name),
    )
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('rank')
    await dialog.locator('[data-do=tile][data-id="39"]').click()
    assert.match(await dialog.locator('.source').innerText(),/CoinGecko/)
    assert.deepEqual(await dialog.locator('.related strong').allTextContents(),['BCH','BTC'])
    assert.equal(await dialog.locator('.rate-table dt').count(),7)
    await click('Close')
    await page.locator('.tools [data-do=tiles]').click()
    const tiles=dialog.locator('[data-do=tile]')
    assert.deepEqual(await tiles.evaluateAll(nodes=>nodes.map(node=>Number(node.dataset.id))),CIRCUIT)
    assert.match(await tiles.nth(25).innerText(),/Bullish/)
    assert.match(await tiles.nth(4).innerText(),/Income Tax Due/)
    assert.match(await tiles.nth(38).innerText(),/Gas Fee/)
    assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    await dialog.locator('[data-do=tile][data-id="8"]').click()
    await click('See all 9 Community cards')
    assert.equal(await dialog.locator('h3').innerText(), 'Block Found')
    assert.deepEqual(errors, [])
    console.log(
      width,
      'passed both decks, facts, rules, market ranking, Community space and source label',
    )
    await page.close()
  }
} finally {
  await browser.close()
}
