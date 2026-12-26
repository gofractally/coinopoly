// Pair two opaque Home previews in the actual PsiDE editor with its local VM.
// Chrome hides both nested frames from Playwright. In an isolated source copy,
// attach a DOM-only observation port to measure controls for real mouse clicks.
// This observer has no action, game, peer or wallet API.
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { appendFile, cp, mkdtemp, rm } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { sdkImport } from '../tools/lab.mjs'

function observeControls() {
  if (!window.cryptopolyDock?.peer) {
    top.postMessage({probe:'cryptopoly-missing-peer'}, '*')
    return
  }
  window.cryptopolyDock.ready.then(({ account }) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = ({ data: { id, selector, scroll } }) => {
      const node = [...document.querySelectorAll(selector)].find((el) => el.getClientRects().length)
      if (scroll)
        node?.scrollIntoView({
          block: 'center',
          inline: 'nearest',
          behavior: 'instant',
        })
      const rect = node?.getBoundingClientRect()
      port1.postMessage({
        id,
        found: !!node,
        x: rect?.x,
        y: rect?.y,
        w: rect?.width,
        h: rect?.height,
        disabled: node?.disabled,
        text: node?.innerText,
        value: node?.value,
      })
    }
    top.postMessage({ probe: 'cryptopoly-ui', account }, '*', [port2])
  })
}
function listen() {
  if (window !== top) return
  window.measure = new Map()
  addEventListener(
    'message',
    (e) => {
      if (e.data?.probe === 'cryptopoly-missing-peer') window.missingPeer = true
      if (e.data?.probe !== 'cryptopoly-ui' || !e.ports[0]) return
      const port = e.ports[0],
        pending = new Map()
      let index = 0
      port.onmessage = ({ data: m }) => {
        pending.get(m.id)?.(m)
        pending.delete(m.id)
      }
      window.measure.set(
        e.data.account,
        (selector, scroll) =>
          new Promise((resolve) => {
            const id = ++index
            pending.set(id, resolve)
            port.postMessage({ id, selector, scroll })
            setTimeout(() => {
              if (pending.delete(id)) resolve(null)
            }, 800)
          }),
      )
    },
    true,
  )
}
const [sdk] = process.argv.slice(2)
const earn = process.argv.includes('--earn')
assert(sdk, 'Pass the PsiDE SDK directory')
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const { serve } = await sdkImport(sdk, 'host.mjs')
const dir = await mkdtemp(resolve(tmpdir(), 'cryptopoly-ui-'))
await cp(fileURLToPath(new URL('../', import.meta.url)), dir, {
  recursive: true,
})
await appendFile(resolve(dir, 'ui/main.tsx'), '\n;(' + observeControls.toString() + ')();\n')
const server = await serve({ port: 0 })
const root = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const p = await browser.newPage({ viewport: { width: 2280, height: 1440 } })
p.setDefaultTimeout(15000)
const screen = async (name) => {
  if (process.env.CRYPTOPOLY_SCREENSHOTS)
    await p.screenshot({
      path: resolve(process.env.CRYPTOPOLY_SCREENSHOTS, 'peer-' + name + '.png'),
    })
}
const errors = []
p.on('pageerror', (e) => {
  console.log('page error', e.message)
  errors.push(e.message)
})
p.on('console', (m) => {
  if (m.type() === 'error') console.log(m.text().slice(0, 180))
})
const alice = 'alice',
  bob = 'bob'
const popup = () => p.locator('.sim-modal[open]')
const read = (user, selector = 'body', scroll = false) =>
  p.evaluate(([user, s, b]) => window.measure.get(user)?.(s, b), [user, selector, scroll])
async function wait(user, selector, pattern, timeout=20000) {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    if (await p.evaluate(() => window.missingPeer))
      throw Error('This PsiDE preview does not expose the Home peer transport required for account invitations.')
    const m = await read(user, selector)
    if (m?.found && !m.disabled && (!pattern || pattern.test(m.text))) return m
    await p.waitForTimeout(100)
  }
  throw Error('Timed out waiting for @' + user + ' ' + selector + ' ' + pattern)
}
async function click(user, selector) {
  await wait(user, selector)
  const frame = await p
    .locator(user === alice ? 'iframe.test-frame:not(.peer-frame)' : 'iframe.peer-frame')
    .boundingBox()
  console.log('click', user, selector)
  await read(user, selector, true)
  await p.waitForTimeout(150)
  const m = await read(user, selector)
  assert(m?.found, 'Missing ' + selector)
  await p.mouse.click(frame.x + m.x + m.w / 2, frame.y + m.y + m.h / 2)
}
const press = (key) => p.keyboard.press(key)
async function fill(user, selector, value) {
  await click(user, selector)
  await press('ControlOrMeta+a')
  await p.keyboard.insertText(value)
  assert.equal((await read(user, selector)).value, value)
}
async function next(selector, value) {
  if ((await read(alice, selector)).value === value) return
  await click(alice, selector)
  await p.keyboard.type(value === 'limit' ? 'f' : value === 'earn' ? 'r' : value === 'sandbox' ? 'ps' : 'ch')
  await p.waitForTimeout(140)
  assert.equal((await read(alice, selector)).value, value)
}
const action = (user, name) => click(user, '[data-do=' + name + ']')
try {
  await p.addInitScript(listen)
  await p.route('**/*', (r) =>
    new URL(r.request().url()).origin === root && r.request().method() === 'GET'
      ? r.continue()
      : r.abort(),
  )
  await p.routeWebSocket('**/*', (socket) => socket.close())
  await p.goto(root)
  await p.waitForSelector('#state.ok')
  await p.setInputFiles('#directory', dir)
  await p.waitForSelector('#project:has(option[value^="user-"]:checked)')
  console.log('Building in PsiDE')
  await p.click('#build')
  await p.waitForSelector('#state.ok,#state.error', { timeout: 900000 })
  assert.equal(await p.locator('#state.error').count(), 0, await p.innerText('#log'))
  console.log('Testing preview')
  await p.waitForSelector('iframe.test-frame')
  await wait(alice, '[data-do=mode-account]')
  await p.evaluate(() => window.measure.clear())
  await p.click('#reset-lab')
  await p.getByRole('button', { name: 'Reset + CHIPS' }).click()
  await p.waitForSelector('iframe.test-frame')
  await wait(alice, '[data-do=mode-account]')
  await p.click('#preview-peer')
  await p.locator('.sim-modal button').filter({ hasText: '@bob' }).click()
  await p.waitForSelector('iframe.peer-frame')
  await Promise.all([alice, bob].map((u) => wait(u, '[data-do=mode-account]')))
  console.log('Both previews open')
  await screen('home')
  await action(alice, 'mode-account')
  await next('#payment', earn ? 'earn' : 'sandbox')
  await fill(alice, '#opponent', 'bob')
  if (!earn) await next('#finish', 'limit')
  await fill(alice, '#rounds', '1')
  if (!earn) {
    await wait(alice, '#token', /CHIPS/)
    await next('#token', '2')
    await fill(alice, '#ante', '2.50')
    await wait(alice, '#assetHint', /@alice/)
    await action(alice, 'balances')
    await popup().getByRole('button', { name: 'Share for this session' }).click()
    await wait(alice, '#assetHint', /1000\.00/)
  }
  await screen('invite')
  await action(alice, 'start')
  await wait(bob, '[data-do=joinInvite]')
  console.log('Invitation arrived')
  if (!earn) assert.match((await read(bob, '#offerCost')).text, /2\.50 CHIPS/)
  await screen('consent')
  await action(bob, 'joinInvite')
  await Promise.all([alice, bob].map((u) => wait(u, '[data-do=ready]')))
  await fill(alice, '.writechat input', 'Ready to play?')
  await press('Enter')
  await wait(bob, '.chatlines', /Ready to play/)
  await screen('chat')
  console.log('Chat delivered')
  await action(alice, 'contact')
  await p.locator('.sim-modal button').filter({ hasText: 'Add contact' }).click()
  await wait(alice, 'body', /In contacts/)
  await action(alice, 'ready')
  assert.equal((await read(alice, '[data-do=ante]')).found, false)
  await action(bob, 'ready')
  for (const user of [alice, bob]) {
    await action(user, 'ante')
    if (earn) {
      // Enabling CPU work is the only opt-in at a free table. No Wallet
      // asset acceptance or payment is needed to compete for inbox credits.
      assert.equal((await read(user, '#oply-agree')).found, false)
      assert.equal(await popup().count(), 0)
      continue
    }
    await popup().waitFor()
    const approval = await popup().innerText()
    assert.match(approval, /2\.50 of token #2/)
    assert(approval.includes('From @' + user + ' to @oply'))
    console.log('Wallet approval for @' + user)
    await screen('pay-' + user)
    await popup().locator('button.primary').click()
  }
  await wait(alice, '#decision[data-phase=' + (earn ? 'roll' : 'order') + '] [data-do=roll]')
  await screen('board')
  await action(alice, 'roll')
  await Promise.all([alice, bob].map((user) => wait(user, '#receipt code', /#001/)))
  if (!earn) await wait(bob, '#decision[data-phase=order] [data-do=roll]')
  await screen('roll')
  if (earn) {
    const both = (fn) => Promise.all([alice,bob].map(fn))
    // One fixed round is two rolls and two proofs per roll. Use only DOM
    // controls, including the history card if either roll draws one.
    const endTurn = async (user) => {
      const control = '#decision button:is([data-do=buy],[data-do=end]):enabled'
      await wait(user, control)
      if ((await read(user, 'dialog[open] .modal-body [data-do=close]')).found)
        await click(user, 'dialog[open] .modal-body [data-do=close]')
      if ((await read(user, '#decision [data-do=buy]:enabled')).found)
        await click(user, '#decision [data-do=buy]')
      await click(user, '#decision [data-do=end]')
    }
    await endTurn(alice)
    await click(bob, '#decision [data-do=roll]')
    await endTurn(bob)
    await both(user=>wait(user,'dialog[open] #heading',/Game over/i))
    await action(alice,'agree')
    await wait(bob,'[data-do=agree]',/Agree to exit/i)
    await action(bob,'agree')
    await both(user=>wait(user,'dialog[open] #heading',/Final payouts/i,120000))
    await both(async user=>{
      await wait(user,'#powerStatus',/4\/4 proofs/)
      assert.equal((await read(user,'[data-do=claim],#oply-agree,.oply-award')).found,false)
      assert.match((await read(user,'dialog[open]')).text,/Short game.*No OPLY or score/i)
    })
    assert.equal(await popup().count(),0)
    await screen('ranked-result')
  }
  assert.deepEqual(errors, [])
  console.log(
    earn
      ? 'Verified four signed work proofs and no OPLY issued for a short game, without a Wallet prompt.'
      : 'Named invitation, acceptance, WebRTC, chat, contact, both approvals and opening roll passed.',
  )
} catch (e) {
  await screen('failure').catch(() => {})
  console.error(e)
  console.error('Editor logs', (await p.innerText('#log')).slice(-1200))
  console.error('Status', (await p.innerText('#lab-status-line')).slice(-300))
  for (const user of [alice, bob])
    console.error('Frame', user, (await read(user))?.text?.slice(-850))
  throw e
} finally {
  await browser.close()
  server.close()
  await rm(dir, { recursive: true, force: true })
}
