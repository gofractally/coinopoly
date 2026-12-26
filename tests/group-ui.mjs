// Browser integration test against a throwaway, loopback PsiDE fixture only.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const [port, dir, payment = 'practice', seats = '4'] = process.argv.slice(2)
const users = ['alice', 'bob', 'carol', 'door'].slice(0, Number(seats))
assert.match(port, /^\d{1,5}$/)
assert([3, 4].includes(users.length))
assert(['practice', 'earn', 'sandbox'].includes(payment))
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
  users.map(() =>
    browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }),
  ),
)
const all = (fn) => Promise.all(pages.map(fn)),
  [a, b] = pages
const shot = async (p, key) => dir && p.screenshot({ path: join(dir, key + '.png') })
const click = (p, key, sel = 'dialog') =>
  p
    .locator(sel + ' [data-do="' + key + '"]:visible')
    .first()
    .click()
const title = (p, name) => p.getByRole('heading', { name, exact: true }).waitFor()
const scores = () => a.evaluate(() => globalThis.cryptopolyEscrow.leaderboard())
const errors = [],
  approvals = []
try {
  await all(async (p, i) => {
    p.setDefaultTimeout(18000)
    p.on('pageerror', (e) => {
      console.log(e.message)
      errors.push(e.message)
    })
    p.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) console.log(users[i], m.text().slice(0, 220))
    })
    p.on('dialog', async (d) => {
      const msg = d.message()
      if (d.type() === 'confirm' && msg.includes('PsiDE test wallet')) {
        if (
          payment === 'earn' &&
          msg.includes('test token #3') &&
          (msg.includes('Accept OPLY') || msg.includes('Receive this OPLY in your wallet?'))
        )
          return d.accept()
        if (
          payment === 'sandbox' &&
          msg.includes('@' + users[i] + ' pays 1.0000 of test token #1 to @cryptopoly') &&
          msg.includes('Approve this one-time ante?')
        ) {
          approvals.push(users[i])
          return d.accept()
        }
      }
      if (d.type() === 'confirm' && msg.startsWith('Add @carol to your disposable test contacts'))
        return d.accept()
      console.log('Unexpected prompt', msg.slice(0, 180))
      errors.push(msg)
      return d.dismiss()
    })
    await p.addInitScript(() => {
      const Original = window.RTCPeerConnection
      window.rtc = []
      window.RTCPeerConnection = class extends Original {
        constructor(o) {
          super(o)
          window.rtc.push(this)
        }
      }
    })
    await p.goto('http://127.0.0.1:' + port + '/' + users[i])
    await p.locator('#peerHome button').waitFor()
  })
  const initial = await scores()
  await click(a, 'mode-account', 'header')
  await a.fill('#opponent', users.slice(1).join(', '))
  assert.equal(await a.inputValue('#payment'), 'practice')
  await a.selectOption('#payment', payment)
  if (payment === 'sandbox') await a.selectOption('#token', '1')
  await a.fill('#rounds', '1')
  const select = (p, i) =>
    p.locator('dialog [data-do=piece][data-id="' + [5, 6, 1, 2][i] + '"]').click()
  await select(a, 0)
  await shot(a, 'invite')
  await click(a, 'start')
  await all(async (p, i) => {
    if (!i) return
    await title(p, 'Game invitation')
    await select(p, i)
    await click(p, 'joinInvite')
  })
  await all((p) => title(p, 'Waiting room'))
  console.log('Full mesh waiting room')
  await all(async (p, i) => {
    assert.equal(await p.locator('.room-player').count(), users.length)
    assert.equal(await p.locator('dialog [data-do=ante]').count(), 0)
    await p
      .locator('.writechat input')
      .fill(
        [
          'Ready to build a hub?',
          'I’m saving up for Bitcoin.',
          'I’ll bid on Hive.',
          'See you on the Moon!',
        ][i],
      )
    await p.locator('.writechat input').press('Enter')
  })
  await all((p) =>
    p
      .locator('.chat-entry')
      .nth(users.length - 1)
      .waitFor(),
  )
  await all((p) => p.locator('[data-chat=enter]').click())
  await all((p) => p.getByText(users.length + ' in voice', { exact: true }).waitFor())
  await all((p) =>
    p.waitForFunction(async (n) => {
      const results = await Promise.all(
        rtc.map(async (pc) =>
          [...(await pc.getStats()).values()].some(
            (s) =>
              s.type === 'inbound-rtp' &&
              s.kind === 'audio' &&
              s.packetsReceived > 3 &&
              s.totalAudioEnergy > 0,
          ),
        ),
      )
      return results.filter(Boolean).length === n
    }, users.length - 1),
  )
  await click(a, 'ready')
  await click(b, 'ready')
  await shot(pages.at(-1), 'room')
  console.log('All chat messages and synthetic voice paths verified')
  await a.locator('.room-info + .room-social [data-do=contact][data-id="2"]').click()
  assert((await a.evaluate(() => psiPreview.dock.peer.testContacts())).includes('carol'))
  await all(async (p, i) => {
    if (i > 1) await click(p, 'ready')
  })
  await all((p) => p.locator('[data-do=ante]:enabled').waitFor())
  assert.equal(approvals.length, 0)
  for (const p of pages) await click(p, 'ante')
  await all((p) => p.locator('aside .conversation').waitFor())
  assert.equal(approvals.length, payment === 'sandbox' ? users.length : 0)
  await shot(b, 'playing')
  await all((p) => p.locator('[data-chat=leave]').click())
  if (payment === 'earn') {
    await click(a, 'pauseWork', '#powerStatus')
    await a.locator('#powerStatus').getByText('Resume').waitFor()
  } else await all(async (p) => assert(await p.locator('#powerStatus').isHidden()))
  for (const [i, p] of pages.entries()) {
    await click(p, 'roll', '#decision')
    await p.locator('#decision button[data-do=buy],#decision button[data-do=end]').waitFor()
    if (await p.locator('dialog[open]').count()) await click(p, 'close', '.modal-head')
    if (i === 0 && payment === 'earn') {
      // The paused roller must still receive every other seat’s work.
      await p.locator('#powerStatus').getByText(new RegExp((users.length-1)+'/'+(users.length**2)+' proofs')).waitFor({timeout:125000})
      console.log('Off-turn proofs verified before roller resumed',users.length-1)
      await click(p, 'pauseWork', '#powerStatus')
      await click(p, 'mining', '#powerStatus')
      const receipt = p.locator('#minerReceipt')
      await receipt.getByText('Your last proof · roll 1').waitFor({ timeout: 125000 })
      assert.match(await receipt.innerText(), /Test network · no PSI/)
      assert.match(await receipt.innerText(), /13 required/)
      assert.match(await receipt.innerText(), /tries · .* ms CPU/)
      await shot(p, 'personal-proof')
      await click(p, 'close', '.modal-head')
    }
    if (await p.locator('#decision button[data-do=buy]').count()) await click(p, 'buy', '#decision')
    await click(p, 'end', '#decision')
    console.log('Signed turn', i + 1)
  }
  await all((p) => title(p, 'Game over'))
  for (const p of pages) await click(p, 'agree')
  await all((p) => p.getByRole('heading',{name:'Final payouts',exact:true}).waitFor({timeout:125000}))
  const values = await all((p) => p.locator('dialog .payout b').allTextContents())
  for (const v of values) assert.deepEqual(v, values[0])
  const total = values[0].reduce((sum, x) => sum + Number(x.replaceAll(',', '')), 0)
  assert.equal(total.toFixed(2), ((payment === 'sandbox' ? 1 : 1000) * users.length).toFixed(2))
  const settled = await scores()
  if (payment === 'earn') {
    for (const [i, user] of users.entries()) {
      const prior = initial.rows.find((r) => r.user === user)
      const row = settled.rows.find((r) => r.user === user)
      const paid = Math.round(Number(values[0][i].replaceAll(',', '')) * 100)
      assert.equal(Number(row.units), Number(prior?.units ?? 0) + paid - 100000)
      assert.equal(row.net, (Number(row.units) / 100).toFixed(2))
      assert.equal(row.games, (prior?.games ?? 0) + 1)
    }
    assert.equal(settled.rows.reduce((total, r) => total + BigInt(r.units), 0n), 0n)
  } else assert.deepEqual(settled, initial)
  await shot(a, 'settled')
  if (payment !== 'practice')
    for (const p of pages) {
      await click(p, 'claim')
      await p
        .getByText(
          payment === 'earn'
            ? 'Your test OPLY payout has been claimed.'
            : 'Your test payout has been claimed.',
          { exact: true },
        )
        .waitFor()
    }
  await click(a, 'close', '.modal-head')
  assert.deepEqual(await scores(), settled)
  if (payment === 'earn') {
    await click(a, 'leaders', 'header')
    await a
      .locator('#holders .rank-row')
      .nth(settled.rows.length - 1)
      .waitFor()
    assert.equal(await a.locator('#oplyGames').innerText(), String(settled.me.games))
    assert.deepEqual(
      await a.locator('#holders .rank-games').allTextContents(),
      settled.rows.map((r) => String(r.games)),
    )
    const rendered = await a.locator('#holders .rank-net').allTextContents()
    assert.deepEqual(
      rendered.map((n) => n.replaceAll(',', '').replace(/^\+/, '')),
      settled.rows.map((r) => r.net),
    )
    await shot(a, 'leaders')
    await click(a, 'close', '.modal-head')
  }
  await click(a, 'proof', '#receipt')
  const download = a.waitForEvent('download')
  await click(a, 'download')
  const file = await download
  const proof = await readFile(await file.path(), 'utf8')
  const data = JSON.parse(proof)
  assert.deepEqual(data.meta.introduction.accounts, users)
  assert.deepEqual(data.meta.pieces, [5, 6, 1, 2].slice(0, users.length))
  assert.equal(data.proof.signatures.length, users.length)
  if (payment==='earn') {
    assert.equal(data.meta.allSeatBits,13)
    assert.equal(data.completion.rolls.length,users.length)
    assert.equal(data.completion.nonces.length,users.length**2)
    assert.equal(data.completion.windows.length,users.length**2)
    for(const [k,nonce] of data.completion.nonces.entries())
      assert.equal(BigInt(nonce)>>56n,BigInt(Math.floor(k/users.length)))
  }
  assert(!proof.includes('saving up for Bitcoin') && !proof.includes('a=fingerprint'))
  if (dir) await file.saveAs(join(dir, 'group.json'))
  await click(a, 'verify')
  await title(a, 'Proof verified')
  assert.deepEqual(errors, [])
  console.log('All signatures, identities, proof and payouts verified', values[0])
} catch (e) {
  await all(async (p, i) => {
    await shot(p, 'failed-' + i).catch(() => {})
    console.error(users[i], (await p.locator('body').innerText()).slice(-480))
  })
  throw e
} finally {
  await browser.close()
}
