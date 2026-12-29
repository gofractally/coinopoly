// Run the project through the editor's own Build and Test UI buttons.
// Use the Chromium default for service workers. A Playwright workaround
// for blocked workers tries to read navigator.serviceWorker inside opaque
// frames, where the browser forbids that property. Keep the network local.
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createSandbox, sdkImport } from '../tools/lab.mjs'

const [sdk, release] = process.argv.slice(2)
assert(sdk, 'Pass the PsiDE SDK directory')
// Ask the compiled Home plugin directly when a release is provided.
// This checks its chain and selected identities independently of the editor.
if (release) {
  const lab = await createSandbox(sdk, release)
  try {
    for (const user of ['alice', 'bob']) {
      const [name, account, data] = await lab.call(user, 'inspect', {
        session: '',
      })
      assert.equal(name, user)
      assert.ok(BigInt(account) > 0n)
      const info = JSON.parse(data)
      assert.equal(info.network, await lab.call(user, 'network'))
      assert.equal(info.network, lab.snapshot().chain)
      console.log('Read the compiled client plugin as @' + name)
    }
  } finally {
    lab.close()
  }
}
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright-core'
)
const { serve } = await sdkImport(sdk, 'host.mjs')
const dir = fileURLToPath(new URL('../', import.meta.url))
const expected = JSON.parse(
  await readFile(new URL('home.json', import.meta.url), 'utf8'),
).length
const server = await serve({ port: 0 })
const root = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const p = await browser.newPage({ viewport: { width: 1450, height: 990 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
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
  await p.click('#build')
  await p.waitForSelector('#state.ok,#state.error', { timeout: 900000 })
  assert.equal(
    await p.locator('#state.error').count(),
    0,
    await p.innerText('#log'),
  )
  await p.waitForSelector('iframe.test-frame')
  // Switching accounts destroys and replaces the nested app frames.
  // Test the selected identity and balance through the editor controls.
  const selected = p.locator('#test-user')
  assert.equal(await selected.inputValue(), 'alice')
  assert.match(await p.innerText('#lab-status-line'), /100\.0000 PSI/)
  await p.click('#ui-test')
  await p
    .locator('.sim-modal')
    .getByRole('button', { name: 'Run UI test', exact: true })
    .click()
  const status = p.locator('#lab-status-line')
  await status
    .filter({
      hasText: /^(UI test passed|Timed out at |Stopped|Unknown test account)/,
    })
    .waitFor({ timeout: 120000 })
  const result = await status.innerText()
  console.log(result)
  if (!result.startsWith('UI test passed · ' + expected + ' steps'))
    assert.fail(await p.innerText('#log'))
  assert.equal(await selected.inputValue(), 'bob')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
}
