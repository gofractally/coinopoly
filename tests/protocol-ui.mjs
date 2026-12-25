// Run against the disposable localhost server from tools/sandbox.mjs.
// This test drives only visible controls on two independent browser pages.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { BOARD } from '../src/engine.js'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [port = '4873', folder] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'))
assert.match(port, /^[0-9]{1,5}$/)
if (folder) await mkdir(folder, { recursive: true })
const base = 'http://127.0.0.1:' + port
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const pages = await Promise.all(
  [0, 1].map(() =>
    browser.newPage({ viewport: { width: 1360, height: 850 }, reducedMotion: 'reduce' }),
  ),
)
const [host, guest] = pages
const approvals = [],
  errors = []
const button = (p, key, scope = '') => p.locator(scope + ' button[data-do="' + key + '"]')
const click = (p, key, scope) => button(p, key, scope).click()
const both = (fn) => Promise.all(pages.map(fn))
const shot = (p, title) => folder && p.screenshot({ path: join(folder, title + '.png') })
const heading = (p, title) => p.getByRole('heading', { name: title, exact: true }).waitFor()
const displayed = async (p) => [
  await p.locator('dialog[open]').allTextContents(),
  await p.locator('#toast').textContent(),
  await p.locator('#decision').textContent(),
]
async function table() {
  for (const [i, p] of pages.entries()) {
    await click(p, 'new', 'header')
    await click(p, i ? 'mode-join' : 'mode-host')
    await p.locator('#payment').selectOption('sandbox')
    await p.locator('#name').fill(i ? 'Bob' : 'Alice')
  }
  await host.locator('#rounds').fill('1')
  await host.locator('#token').selectOption('1')
  await host.locator('#ante').fill('1')
  await click(host, 'start')
  const offer = await host.locator('#signal').inputValue()
  await guest.locator('#invite').fill(offer)
  await click(guest, 'start')
  const answer = await guest.locator('#signal').inputValue()
  await host.locator('#answer').fill(answer)
  const before = approvals.length
  await click(host, 'connect')
  await both((p) => heading(p, 'Confirm table'))
  await both((p) => p.getByText('WebRTC verified', { exact: true }).waitFor())
  assert.equal(approvals.length, before)
  await shot(host, 'preflight')
  if (process.argv.includes('--disconnect')) {
    await click(guest, 'close', '.modal-head')
    await heading(host, 'Peer disconnected')
    assert.equal(await button(host, 'ante').count(), 0)
    assert.equal(approvals.length, before)
    await shot(host, 'disconnected')
    await click(host, 'close', '.modal-head')
    console.log('Leaving the lobby removed the ante before any wallet approval.')
    return
  }
  await click(host, 'ante')
  await button(host, 'manageLobby').waitFor()
  await click(guest, 'ante')
  await both((p) => p.locator('#mode').getByText('PsiDE test').waitFor())
  await both((p) => p.locator('dialog').waitFor({ state: 'hidden' }))
  assert.equal(approvals.length, before + 2)
  assert.equal(approvals.at(-1), approvals.at(-2))
}
async function turn(p) {
  await click(p, 'roll', '#decision')
  await p.locator('#decision button[data-do="buy"],#decision button[data-do="end"]').waitFor()
  if (await p.locator('dialog[open]').count()) await click(p, 'close', '.modal-head')
  if (await button(p, 'buy', '#decision').count()) await click(p, 'buy', '#decision')
  await click(p, 'end', '#decision')
}
try {
  await both(async (p, i) => {
    const user = i ? 'bob' : 'alice'
    p.setDefaultTimeout(15000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
      if (m.type() === 'warning' && !m.text().includes('WebGL')) console.warn(user, m.text())
    })
    p.on('dialog', async (d) => {
      const msg = d.message()
      if (
        d.type() === 'confirm' &&
        msg.startsWith('PsiDE test wallet') &&
        msg.includes('no real funds') &&
        msg.includes('@' + user + ' pays 1.0000 of test token #1 to @cryptopoly') &&
        msg.includes('Approve this one-time ante?') &&
        /Cryptopoly [0-9a-f]{64}/.test(msg)
      ) {
        approvals.push(msg.match(/Cryptopoly ([0-9a-f]{64})/)[1])
        await d.accept()
      } else {
        errors.push('Unexpected wallet approval')
        await d.dismiss()
      }
    })
    await p.goto(base + '/' + user)
    await button(p, 'roll', '#decision').waitFor()
  })
  await table()
  if (process.argv.includes('--disconnect')) {
    assert.deepEqual(errors, [])
  } else {
    await click(host, 'tiles', '.tools')
    const listed = button(host, 'tile', 'dialog')
    await listed.first().waitFor()
    assert.equal(await listed.count(), 40)
    for (const space of BOARD) {
      const name = await host
        .locator('dialog [data-do="tile"][data-id="' + space.id + '"]')
        .textContent()
      assert.ok(name.includes(space.name), 'Board explorer is missing ' + space.name)
    }
    await click(host, 'markets', 'dialog')
    const ranking = host.locator('dialog .market-group')
    assert.equal(await ranking.count(), 1)
    const networks = BOARD.filter((t) => t.kind === 'property').sort((a, b) => a.rank - b.rank)
    const listed = await ranking.locator('.market-row strong').allTextContents()
    assert.deepEqual(listed,networks.map((t) => t.name))
    await shot(host, 'markets')
    await click(host, 'close', '.modal-head')
    for (const kind of ['exchange', 'pool']) {
      const service = BOARD.find((t) => t.kind === kind)
      await click(host, 'tiles', '.tools')
      await host.locator('dialog [data-do="tile"][data-id="' + service.id + '"]').click()
      const fee = await host
        .locator('dialog .pair')
        .filter({ hasText: 'Visitor fee' })
        .locator('strong')
        .textContent()
      assert.equal(fee, kind === 'pool' ? service.fees[0] + '× roll' : '◈ ' + service.fees[0])
      await shot(host, kind)
      await click(host, 'close', '.modal-head')
    }
    if (process.argv.includes('--dispute')) {
      await click(host, 'proof', '#receipt')
      const file = host.waitForEvent('download')
      await click(host, 'download', 'dialog')
      const genesis = await file
      await click(host, 'close', '.modal-head')
      await turn(host)
      await button(guest, 'roll', '#decision').waitFor()
      await shot(guest, 'before-dispute')
      await host.reload()
      await button(host, 'roll', '#decision').waitFor()
      await click(host, 'new', 'header')
      await click(host, 'recover')
      const choose = host.waitForEvent('filechooser')
      await click(host, 'restoreFile')
      const picker = await choose
      await picker.setFiles(await genesis.path())
      await heading(host, 'Exit game')
      await click(host, 'explainDispute')
      await click(host, 'dispute')
      await heading(host, 'Disputed exit')
      await host.getByText('Recorded', { exact: true }).waitFor()
      console.log('Host recovered older proof and started dispute')
      await click(guest, 'exit', '#receipt')
      await click(guest, 'refresh')
      await heading(guest, 'Disputed exit')
      await guest.getByText('Required', { exact: true }).waitFor()
      await click(guest, 'dispute')
      await guest.getByText('Recorded', { exact: true }).waitFor()
      await click(host, 'refresh')
      await host
        .locator('dialog')
        .getByText(/^#[1-9][0-9]*$/)
        .first()
        .waitFor()
      await shot(host, 'disputed')
      await shot(guest, 'answered')
      const cells = await both((p) => p.locator('dialog .payout').allTextContents())
      assert.deepEqual(cells[0], cells[1])
      assert.ok(await button(host, 'finalize').isDisabled())
      console.log(
        'The old file correctly showed the other player’s newer balances while the window remained open.',
      )
    } else {
      console.log(
        'Two different browser seats approved the same sandbox session after a signed WebRTC preflight.',
      )
      await turn(host)
      await shot(guest, 'guest-turn')
      await turn(guest)
      await both((p) => heading(p, 'Game over'))
      await click(host, 'agree')
      await click(guest, 'declineExit')
      await guest.locator('dialog').waitFor({ state: 'hidden' })
      await host.getByRole('button', { name: 'Request joint exit' }).click()
      await guest.getByRole('button', { name: 'Agree to exit' }).click()
      await both((p) => heading(p, 'Final payouts'))
      const amounts = await both((p) => p.locator('dialog .payout b').allTextContents())
      assert.deepEqual(amounts[0], amounts[1])
      assert.equal(
        amounts[0].reduce((sum, money) => sum + Math.round(Number(money) * 10000), 0),
        20000,
      )
      await shot(host, 'settled')
      await guest.reload()
      await button(guest, 'roll', '#decision').waitFor()
      await click(guest, 'new', 'header')
      await click(guest, 'recover')
      await click(guest, 'restore')
      await heading(guest, 'Final payouts')
      assert.deepEqual(await guest.locator('dialog .payout b').allTextContents(), amounts[0])
      console.log('Guest reloaded and recovered the same signed game before claiming.')
      for (const p of pages) {
        await click(p, 'claim')
        await p.getByText('Your test payout has been claimed.', { exact: true }).waitFor()
      }
      await click(host, 'close', '.modal-head')
      await click(host, 'proof', '#receipt')
      await click(host, 'verify')
      await heading(host, 'Proof verified')
      await shot(host, 'verified')
      console.log('Both seats claimed the verified payouts ' + amounts[0].join(' and ') + '.')
    }
    assert.deepEqual(errors, [])
  }
} catch (e) {
  for (const [i, p] of pages.entries()) {
    await shot(p, 'failed-' + i)
    console.error(i, JSON.stringify(await displayed(p)).slice(0, 1200))
  }
  console.error(errors)
  throw e
} finally {
  await browser.close()
}
