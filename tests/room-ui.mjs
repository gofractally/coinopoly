// Exercise only the disposable localhost ledger and synthetic audio devices.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [port, dir] = process.argv.slice(2)
assert.match(port, /^\d{1,5}$/)
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--enable-unsafe-swiftshader',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const pages = await Promise.all(
  [0, 1].map(() =>
    browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }),
  ),
)
const [a, b] = pages
const both = (fn) => Promise.all(pages.map(fn))
const snapshot = async (p, key) => dir && p.screenshot({ path: join(dir, key + '.png') })
const click = (p, key, sel = 'dialog') =>
  p
    .locator(sel + ' [data-do="' + key + '"]:visible')
    .first()
    .click()
const title = (p, name) => p.getByRole('heading', { name, exact: true }).waitFor()
const approvals = [],
  errors = []
const once = async (p, text) => {
  await p.locator('form.writechat input').fill(text)
  await p.locator('form.writechat input').press('Enter')
}
const users = ['alice', 'bob']
const base = 'http://127.0.0.1:' + port
const lookups = pages.map(() => new Set())
// Only the public Profiles routes are fixtures. Home still introduces the
// accounts, and both clients must agree on the actual seats and pieces.
async function installProfiles(page, i) {
  await page.route(base + '/proxy/profiles/**', (route) => {
    const req = route.request()
    if (req.method() === 'POST' && req.url() === base + '/proxy/profiles/graphql') {
      const account = users.find((name) => req.postData() === '{ avatar(account: "' + name + '") }')
      if (account) {
        lookups[i].add(account)
        return route.fulfill({ json: { data: { avatar: account === 'alice' ? '/avatar/alice' : '' } } })
      }
    }
    if (req.method() === 'GET' && req.url() === base + '/proxy/profiles/avatar/alice')
      return route.fulfill({
        path: fileURLToPath(new URL('../assets/oply.png', import.meta.url)),
        contentType: 'image/png',
      })
    errors.push('Unexpected Profiles request ' + req.url())
    return route.abort()
  })
}
async function checkProfiles(selector) {
  await both(async (page, i) => {
    for (const [user, kind, model] of [
      ['alice', '.profile-photo', 'Whale'],
      // This isolated ledger has no Accounts picture provider.
      ['bob', '.profile-guest', 'Rocket'],
    ]) {
      const seat = page.locator(selector).filter({ hasText: '@' + user })
      const face = seat.locator('.profile-icon[data-account="' + user + '"]')
      const icon = face.locator(kind)
      await icon.waitFor()
      if (user === 'alice') await icon.evaluate((img) => img.decode())
      else assert.equal(await face.locator('.profile-photo').count(), 0)
      const piece = seat.locator('.paired .player-piece[alt="' + model + '"]')
      await piece.waitFor()
      const overlaps = await piece.evaluate(async (img) => {
        await img.decode()
        const face = img.previousElementSibling.getBoundingClientRect()
        const p = img.getBoundingClientRect()
        return p.left < face.right && p.top < face.bottom && p.right > face.right && p.bottom > face.bottom
      })
      assert(overlaps, users[i] + ' sees ' + model + ' over @' + user + '’s profile')
    }
    assert.deepEqual([...lookups[i]].sort(), users)
  })
}
const practice = process.argv.includes('--practice')
// --oply exercises free play without mining. --earn opts into ranked work.
// Both run a short game unless --qualified is requested on a fresh test ledger.
// The full check takes 10+ minutes of actual elapsed time, never a clock override.
const ranked = process.argv.includes('--earn')
const oply = ranked || process.argv.includes('--oply')
const qualified = oply && process.argv.includes('--qualified')
const scores = qualified && ranked
const rounds = qualified ? 10 : 1
let voluntaryWallet = false
let sender = 0
if (oply && process.argv.includes('--store'))
  await both((p) => p.setViewportSize({ width: 1280, height: 800 }))
// A signed opening roll can change the first seat, and doubles keep the same seat.
async function advanceTable() {
  const controls = '#decision button:is([data-do=roll],[data-do=buy],[data-do=auction],[data-do=end]):enabled'
  const p = await Promise.any(pages.map(async page => {
    await page.locator(controls).first().waitFor()
    return page
  }))
  const sequence = Number((await p.locator('#receipt code').innerText()).slice(1))
  const again = await p.getByRole('button', {name:'Roll again',exact:true}).count()
  if (await p.locator('dialog[open]').count()) await click(p, 'close', '.modal-head')
  const button = p.locator(controls).first()
  const auction = (await button.getAttribute('data-do')) === 'auction'
  await button.click()
  const next = '#' + String(sequence + (again ? 2 : 1)).padStart(3, '0')
  await both(page => page.locator('#receipt code').filter({hasText:next}).waitFor())
  if (auction) await both(page => page.locator('#decision[data-phase=auction]').waitFor({state:'hidden',timeout:20000}))
}
const small = process.argv.includes('--small')
try {
  await both(async (p, i) => {
    p.setDefaultTimeout(10000)
    p.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) console.log(users[i], m.text().slice(0, 175))
    })
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    p.on('dialog', async (d) => {
      const msg = d.message()
      if (
        oply && voluntaryWallet &&
        d.type() === 'confirm' &&
        msg.includes('PsiDE test wallet') &&
        msg.includes('test token #3') &&
        (msg.includes('Accept OPLY') || msg.includes('Receive this OPLY in your wallet?'))
      )
        return d.accept()
      if (
        oply &&
        voluntaryWallet && i === sender &&
        d.type() === 'confirm' &&
        msg.includes('PsiDE test wallet') &&
        msg.includes('@' + users[sender] + ' pays 1.25 of test token #3 to @' + users[1-sender] + ' (held by @oply)') &&
        msg.includes('Approve this one-time transfer?')
      )
        return d.accept()
      if (d.type() === 'confirm' && /^Add @bob to your disposable test contacts/.test(msg))
        return d.accept()
      if (
        d.type() === 'confirm' &&
        msg.includes('PsiDE test wallet') &&
        msg.includes(
          '@' + users[i] + ' pays 2.50 of test token #' + (oply ? 3 : 2) + ' to @oply',
        ) &&
        msg.includes('Approve this one-time ante?')
      ) {
        approvals.push(users[i])
        return d.accept()
      }
      console.error('unrecognized prompt', msg.slice(0, 190))
      errors.push('unexpected approval')
      await d.dismiss()
    })
    await p.addInitScript(() => {
      const Original = window.RTCPeerConnection
      window.pcs = []
      window.RTCPeerConnection = class extends Original {
        constructor(o) {
          super(o)
          window.pcs.push(this)
        }
      }
      window.streams = []
      if (navigator.mediaDevices) {
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = async (o) => {
          const stream = await get(o)
          streams.push(stream)
          return stream
        }
      }
    })
    if (small) await p.setViewportSize({ width: i ? 360 : 720, height: 800 })
    await installProfiles(p, i)
    await p.goto(base + '/' + users[i])
    await p.locator('#peerHome button').waitFor()
  })
  await click(a, 'mode-account', 'header')
  await a.fill('#opponent', 'bob')
  assert.equal(await a.inputValue('#payment'), 'practice')
  if (oply) {
    await a.selectOption('#payment', ranked ? 'earn' : 'oply')
    assert(Number(await a.inputValue('#rounds')) >= 10)
    assert.equal(await a.locator('#finish').count(), 0)
    assert.match(await a.locator('.power-notice').innerText(), /10 minutes by chain time/)
  }
  else if (!practice) {
    if ((await a.inputValue('#payment')) !== 'sandbox') await a.selectOption('#payment', 'sandbox')
    await a.selectOption('#token', '2')
    await a.fill('#ante', '2.50')
    await a
      .locator('#assetHint')
      .filter({ hasText: oply ? 'Issuer @oply' : '2 decimal places' })
      .waitFor()
  } else {
    await a.selectOption('#payment', 'practice')
    await a.fill('#token', 'WAVE')
    await a.fill('#ante', '250')
  }
  if (!oply) await a.selectOption('#finish', 'limit')
  await a.fill('#rounds', String(rounds))
  if (oply) assert.equal(await a.locator('.oply-short').isVisible(), !qualified)
  await a.locator('dialog [data-do=piece][data-id="4"]').click()
  await snapshot(a, 'host')
  await click(a, 'start')
  await title(b, 'Game invitation')
  await b.locator('[data-do=joinInvite]:enabled').waitFor()
  await b.locator('dialog [data-do=piece][data-id="3"]').click()
  await snapshot(b, 'invite')
  assert.deepEqual(await both((p) => p.evaluate(() => pcs.length)), [0, 0])
  await click(b, 'joinInvite')
  await both((p) => title(p, 'Waiting room'))
  await checkProfiles('#roster .room-player')
  await both(async (p) => {
    const txt = await p.locator('dialog').innerText()
    assert(txt.includes('@alice') && txt.includes('@bob'))
    assert(txt.includes(practice ? '250 WAVE' : oply ? '2,000 OPLY' : '2.50 CHIPS'), txt)
    if (oply) {
      assert.equal(await p.locator('.oply-short').isVisible(), !qualified)
      assert.equal(txt.includes('CPU workers'), ranked)
    }
    assert.equal(await p.locator('dialog [data-do=ante]').count(), 0)
    assert.equal(await p.evaluate(() => streams.length), 0)
  })
  await once(a, 'Hi Bob! Ready to head to the Moon?')
  await b.getByText('Hi Bob! Ready to head to the Moon?', { exact: true }).waitFor()
  await once(b, 'Absolutely. I brought the rocket.')
  await a.getByText('Absolutely. I brought the rocket.', { exact: true }).waitFor()
  await click(a, 'contact')
  await a.getByText('In contacts', { exact: true }).waitFor()
  assert.deepEqual(await a.evaluate(() => psiPreview.dock.peer.testContacts()), ['bob'])
  await click(a, 'ready')
  await b
    .locator('.room-player')
    .filter({ hasText: '@alice' })
    .getByText('Ready', { exact: true })
    .waitFor()
  await snapshot(b, 'lobby')
  assert.equal(approvals.length, 0)
  console.log(
    'Named introduction, fixed terms, consent, private chat and isolated test contact passed.',
  )
  await both((p) => p.locator('[data-chat=enter]').click())
  await both((p) => p.getByText('2 in voice', { exact: true }).waitFor())
  await both((p) =>
    p.waitForFunction(async () => {
      const stats = await pcs.at(-1).getStats()
      return [...stats.values()].some(
        (x) =>
          x.type === 'inbound-rtp' &&
          x.kind === 'audio' &&
          x.packetsReceived > 3 &&
          x.totalAudioEnergy > 0,
      )
    }),
  )
  await snapshot(a, 'voice')
  await a.locator('[data-chat=mute]').click()
  assert.equal(await a.evaluate(() => streams[0].getAudioTracks()[0].enabled), false)
  await a.locator('[data-chat=mute]').click()
  await click(b, 'ready')
  await both((p) => p.locator('[data-do=ante]:enabled').waitFor())
  assert.equal(approvals.length, 0)
  if (oply) await both(async p => {
    const button = await p.locator('[data-do=ante]').innerText()
    assert.equal(button.trim(), ranked ? 'Enable PoWeR Play' : 'Join free game')
  })
  await click(a, 'ante')
  await click(b, 'ante')
  if (oply) await both(async p => assert.equal(await p.locator('#oply-terms').count(), 0))
  await both((p) => p.locator('dialog').waitFor({ state: 'hidden' }))
  await both((p) => p.locator('.conversation:visible').waitFor())
  if (oply) await both(async p => {
    assert.equal(await p.locator('#powerStatus [data-do=mining]').count(), Number(ranked))
    assert.equal(await p.locator('#powerStatus [data-oply-clock]').count(), Number(!ranked))
  })
  await checkProfiles('#seats .seat')
  await both((p, i) => snapshot(p, 'profiles-' + users[i]))
  console.log('Both clients show Alice’s photo and Bob’s fallback behind their chosen pieces.')
  await once(b, 'Your roll!')
  await a.getByText('Your roll!', { exact: true }).waitFor()
  await snapshot(a, 'playing')
  await both((p) => p.locator('[data-chat=leave]').click())
  await both((p) =>
    p.waitForFunction(() =>
      streams.every((s) => s.getAudioTracks().every((t) => t.readyState === 'ended')),
    ),
  )
  console.log(
    'Bidirectional synthetic audio, mute, leave, chat continuity and approval gates passed.',
    approvals,
  )
  assert.deepEqual(approvals, practice || oply ? [] : ['alice', 'bob'])
  await a.locator('#decision[data-phase=' + (oply ? 'roll' : 'order') + ']').waitFor()
  if (qualified) {
    console.log('Waiting 605 real seconds before completing the free OPLY game.')
    await new Promise(resolve => setTimeout(resolve, 605000))
  }
  while ((await a.locator('#decision').getAttribute('data-phase')) !== 'over') {
    await advanceTable()
  }
  await both((p) => title(p, 'Game over'))
  await click(a, 'agree')
  await b.getByRole('button', { name: 'Agree to exit' }).click()
  await both((p) => title(p, 'Final payouts'))
  const values = await both((p) => p.locator('dialog .payout b').allTextContents())
  assert.deepEqual(values[0], values[1])
  assert.equal(
    values[0].reduce((sum, x) => sum + Number(x.replaceAll(',', '')), 0).toFixed(2),
    oply ? (qualified ? '2000.00' : '0.00') : practice ? '500.00' : '5.00',
  )
  await snapshot(a, 'settled')
  if (!practice && !oply)
    for (const p of pages) {
      await click(p, 'claim')
      await p
        .getByText(
          'Your test payout has been claimed.',
          { exact: true },
        )
        .waitFor()
    }
  if (oply) {
    const payouts = values[0].map(v => Number(v.replaceAll(',', '')))
    const expectedInbox = (i, gift = 0) => (payouts[i] + gift).toLocaleString('en-US', {minimumFractionDigits:2}) + ' OPLY'
    sender = payouts[0] >= payouts[1] ? 0 : 1
    const from = pages[sender], to = pages[1 - sender]
    const receiver = '@' + users[1 - sender]
    const getRank = () => a.evaluate(async () => Object.fromEntries(
      (await cryptopolyEscrow.leaderboard()).rows.map(r => [r.user, Number(r.units)])))
    const before = await getRank()
    await both(async (p, i) => {
      assert.equal(await p.locator('[data-do=claim]').count(), 0)
      assert.equal(await p.locator('.oply-award').count(), Number(payouts[i] > 0))
      assert.equal(await p.locator('dialog .oply-short').isVisible(), !qualified)
      assert.equal(await p.locator('dialog [data-do=mining]').count(), Number(ranked))
      assert.equal(before[users[i]], scores ? Math.round(payouts[i] * 100) - 100000 : undefined)
      await click(p, 'leaders')
      await p.locator(scores ? '#holders .rank-row' : '#holders .rank-empty').last().waitFor()
      assert.equal(await p.locator('.oply-address').textContent(), '@oply/' + users[i])
      assert.equal(await p.locator('[data-oply-amount]').textContent(), expectedInbox(i))
      assert.equal(await p.locator('[data-oply=collect]').isVisible(), payouts[i] > 0)
      assert.equal(await p.locator('[data-oply=faucet],#oply-terms').count(), 0)
    })
    await snapshot(from, 'leaders')
    assert.deepEqual(errors, [])
    if (qualified) {
      const withdraw = async p => {
        await p.locator('[data-oply=collect]').click()
        await p.locator('#oply-agree').check()
        await p.locator('[data-rules=continue]').click()
        await p.getByText('OPLY withdrawn to your Wallet.', { exact: true }).waitFor()
        await p.locator('[data-oply-amount]').filter({hasText:/^0\.00 OPLY$/}).waitFor()
      }
      await from.locator('[data-oply=collect]').click()
      await from.locator('[data-rules=back]').click()
      await from.getByText('OPLY terms declined.', { exact: false }).waitFor()
      assert.equal(await from.locator('[data-oply-amount]').textContent(), expectedInbox(sender))
      assert.deepEqual(errors, [])
      voluntaryWallet = true
      await withdraw(from)
      await from.locator('[data-oply=transfer]').click()
      await from.fill('#recipient', '@ex')
      await from.fill('#transferAmount', '1.25')
      await from.click('#oplySend button')
      await from.getByText('OPLY cannot be sent to @ex.', { exact: true }).waitFor()
      await from.fill('#recipient', receiver)
      await from.click('#oplySend button')
      await from.getByText('1.25 OPLY sent to ' + receiver + '.', { exact: true }).waitFor()
      await to.locator('[data-oply=refresh]').click()
      await to.locator('[data-oply-amount]').filter({hasText:expectedInbox(1-sender,1.25)}).waitFor()
      await withdraw(to)
      assert.deepEqual(await getRank(), before)
      console.log('Free entry, automatic awards, withdrawal consent, gift and stable scores passed.')
    } else console.log('Verified short game, no OPLY, no score and no Wallet request.')
    await both(p => click(p, 'close', '.modal-head'))
  } else await click(a, 'close', '.modal-head')
  await click(a, 'proof', '#receipt')
  const download = a.waitForEvent('download')
  await click(a, 'download')
  const file = await download
  const { readFile } = await import('node:fs/promises')
  const proof = await readFile(await file.path(), 'utf8')
  assert(
    !proof.includes('Your roll!') &&
      !proof.includes('I brought the rocket.') &&
      !proof.includes('a=fingerprint'),
  )
  const data = JSON.parse(proof)
  if (oply) {
    assert.equal(data.meta.earn, true)
    assert.equal(data.meta.token, 'OPLY')
    assert.equal(data.meta.allSeatBits, ranked ? 13 : 0)
    const board = await a.evaluate(() => globalThis.cryptopolyEscrow.leaderboard())
    assert.equal(board.rows.length, scores ? 2 : 0)
    assert.equal(
      board.rows.reduce((s, r) => s + BigInt(r.units), 0n),
      0n,
    )
  }
  assert.deepEqual(data.meta.introduction.accounts, ['alice', 'bob'])
  if (dir) await file.saveAs(join(dir, 'named.json'))
  await click(a, 'verify')
  await title(a, 'Proof verified')
  assert.deepEqual(errors, [])
  console.log('Signed identity and proof verified. No chat or SDP included. Payouts', values[0])
} catch (e) {
  for (const [i, p] of pages.entries()) {
    await snapshot(p, 'failed-' + i).catch(() => {})
    console.error(
      i,
      (
        await p
          .locator('dialog')
          .textContent()
          .catch(() => '')
      ).slice(-450),
      await p
        .locator('#toast')
        .textContent()
        .catch(() => ''),
    )
  }
  throw e
} finally {
  await browser.close()
}
