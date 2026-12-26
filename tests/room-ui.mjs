// Exercise only the disposable localhost ledger and synthetic audio devices.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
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
const snapshot = (p, key) => dir && p.screenshot({ path: join(dir, key + '.png') })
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
const scores = () => a.evaluate(() => globalThis.cryptopolyEscrow.leaderboard())
const signed = (units) =>
  (Number(units) / 100).toLocaleString('en-US', {
    signDisplay: 'exceptZero',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
const practice = process.argv.includes('--practice')
const oply = process.argv.includes('--earn')
if (oply && process.argv.includes('--store'))
  await both((p) => p.setViewportSize({ width: 1280, height: 800 }))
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
        oply &&
        d.type() === 'confirm' &&
        msg.includes('PsiDE test wallet') &&
        msg.includes('test token #3') &&
        (msg.includes('Accept OPLY') || msg.includes('Receive this OPLY in your wallet?'))
      )
        return d.accept()
      if (
        oply &&
        i === 0 &&
        d.type() === 'confirm' &&
        msg.includes('PsiDE test wallet') &&
        msg.includes('@alice pays 1.25 of test token #3 to @bob (held by @cryptopoly)') &&
        msg.includes('Approve this one-time transfer?')
      )
        return d.accept()
      if (d.type() === 'confirm' && /^Add @bob to your disposable test contacts/.test(msg))
        return d.accept()
      if (
        d.type() === 'confirm' &&
        msg.includes('PsiDE test wallet') &&
        msg.includes(
          '@' + users[i] + ' pays 2.50 of test token #' + (oply ? 3 : 2) + ' to @cryptopoly',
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
    await p.goto('http://127.0.0.1:' + port + '/' + users[i])
    await p.locator('#peerHome button').waitFor()
  })
  const initial = await scores()
  await click(a, 'mode-account', 'header')
  await a.fill('#opponent', 'bob')
  assert.equal(await a.inputValue('#payment'), 'practice')
  if (oply) await a.selectOption('#payment', 'earn')
  else if (!practice) {
    if ((await a.inputValue('#payment')) !== 'sandbox') await a.selectOption('#payment', 'sandbox')
    await a.selectOption('#token', '2')
    await a.fill('#ante', '2.50')
    await a
      .locator('#assetHint')
      .filter({ hasText: oply ? 'Issuer @cryptopoly' : '2 decimal places' })
      .waitFor()
  } else {
    await a.selectOption('#payment', 'practice')
    await a.fill('#token', 'WAVE')
    await a.fill('#ante', '250')
  }
  await a.fill('#rounds', '1')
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
  await both(async (p) => {
    const txt = await p.locator('dialog').innerText()
    assert(txt.includes('@alice') && txt.includes('@bob'))
    assert(txt.includes(practice ? '250 WAVE' : oply ? '2,000 OPLY' : '2.50 CHIPS'), txt)
    assert.equal(await p.locator('dialog [data-do=ante]').count(), 0)
    assert.equal(await p.evaluate(() => streams.length), 0)
  })
  await once(a, 'Hi Bob! Ready to head to the Moon?')
  await b.getByText('Hi Bob! Ready to head to the Moon?', { exact: true }).waitFor()
  await once(b, 'Absolutely. I brought the rocket.')
  const bobSentAt = Date.now()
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
  await click(a, 'ante')
  await click(b, 'ante')
  await both((p) => p.locator('dialog').waitFor({ state: 'hidden' }))
  await both((p) => p.locator('aside .conversation').waitFor())
  // The same per-seat cooldown spans the waiting room and the board.
  await b.waitForTimeout(Math.max(0, bobSentAt + 3100 - Date.now()))
  await once(b, 'Your roll!')
  await a.locator('aside').getByText('Your roll!', { exact: true }).waitFor()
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
  for (const p of pages) {
    await click(p, 'roll', '#decision')
    await p.locator('#decision button[data-do=buy],#decision button[data-do=end]').waitFor()
    if (await p.locator('dialog[open]').count()) await click(p, 'close', '.modal-head')
    if (await p.locator('#decision button[data-do=buy]').count()) await click(p, 'buy', '#decision')
    await click(p, 'end', '#decision')
  }
  await both((p) => title(p, 'Game over'))
  await click(a, 'agree')
  await b.getByRole('button', { name: 'Agree to exit' }).click()
  await both((p) => p.getByRole('heading',{name:'Final payouts',exact:true}).waitFor({timeout:125000}))
  const values = await both((p) => p.locator('dialog .payout b').allTextContents())
  assert.deepEqual(values[0], values[1])
  assert.equal(
    values[0].reduce((sum, x) => sum + Number(x.replaceAll(',', '')), 0).toFixed(2),
    oply ? '2000.00' : practice ? '500.00' : '5.00',
  )
  await snapshot(a, 'settled')
  // Settlement changes the score before either player withdraws any tokens.
  const settled = await scores()
  if (oply) {
    for (const [i, user] of users.entries()) {
      const prior = initial.rows.find((r) => r.user === user)
      const row = settled.rows.find((r) => r.user === user)
      const paid = Math.round(Number(values[0][i].replaceAll(',', '')) * 100)
      assert.equal(Number(row.units), Number(prior?.units ?? 0) + paid - 100000)
      assert.equal(row.games, (prior?.games ?? 0) + 1)
    }
  } else assert.deepEqual(settled, initial)
  if (!practice)
    for (const p of pages) {
      await click(p, 'claim')
      await p
        .getByText(
          oply ? 'Your test OPLY payout has been claimed.' : 'Your test payout has been claimed.',
          { exact: true },
        )
        .waitFor()
    }
  await click(a, 'close', '.modal-head')
  assert.deepEqual(await scores(), settled)
  if (oply) {
    await click(a, 'leaders', 'header')
    await a.locator('#holders .rank-row.is-me').waitFor()
    assert.equal(await a.locator('#oplyTotal').innerText(), signed(settled.me.units))
    assert.equal(await a.locator('#oplyGames').innerText(), String(settled.me.games))
    assert.deepEqual(
      await a.locator('#holders .rank-net').allTextContents(),
      settled.rows.map((r) => signed(r.units)),
    )
    await snapshot(a, 'leaders')
    await a.locator('[data-oply=faucet]').click()
    await a.getByText('1,000 OPLY added to your inbox. Collect whenever you like.', { exact: true }).waitFor()
    await a.locator('[data-oply=collect]').filter({ hasText: '1,000.00 OPLY' }).waitFor()
    assert.deepEqual(await scores(), settled)
    await a.locator('[data-oply=collect]').click()
    await a.getByText('OPLY collected into your wallet.', { exact: true }).waitFor()
    assert.deepEqual(await scores(), settled)
    await a.locator('[data-oply=transfer]').click()
    await a.fill('#recipient', '@ex')
    await a.fill('#transferAmount', '1.25')
    await a.click('#oplySend button')
    await a.getByText('OPLY cannot be sent to @ex.', { exact: true }).waitFor()
    assert.deepEqual(await scores(), settled)
    await a.fill('#recipient', '@bob')
    await a.click('#oplySend button')
    await a.getByText('1.25 OPLY sent to @bob.', { exact: true }).waitFor()
    assert.deepEqual(await scores(), settled)
    assert.equal(await b.evaluate(() => cryptopolyEscrow.oplyInbox()), '1.25')
    await click(b, 'close', '.modal-head')
    await click(b, 'leaders', 'header')
    await b.locator('[data-oply=collect]').click()
    await b.getByText('OPLY collected into your wallet.', { exact: true }).waitFor()
    assert.equal(await b.evaluate(() => cryptopolyEscrow.oplyInbox()), '0.00')
    assert.deepEqual(await scores(), settled)
    console.log('OPLY signed net, faucet, @ex block, score-neutral gifts and collection passed.')

    await click(a, 'close', '.modal-head')
  }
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
    assert.equal(data.meta.allSeatBits,13)
    assert.equal(data.completion.nonces.length,4)
    assert.equal(data.completion.rolls.length,2)
    const board = await a.evaluate(() => globalThis.cryptopolyEscrow.leaderboard())
    assert.deepEqual(board, settled)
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
