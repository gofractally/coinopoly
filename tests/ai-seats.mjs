// Real game code and rules with a simulated Home client. No provider or wallet.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--disable-webgl'],
})
const first = 'a'.repeat(32), second = 'b'.repeat(32)
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' })
  const faults = []
  page.on('pageerror', e => faults.push(String(e)))
  page.setDefaultTimeout(18000)
  const find = s => page.locator(s)
  const click = id => find('[data-do="' + id + '"]').first().click()
  const snap = async id => {
    if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/' + id + '.png' })
  }
  await page.route('**/*', async route => {
    const file = new URL(route.request().url()).pathname.slice(1)
    if (!file) return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><link rel="stylesheet" href="fonts.css"><link rel="stylesheet" href="style.css"><div id="root"></div>',
    })
    if (!/^[a-z-]+\.(?:css|js)$/.test(file)) return route.abort()
    const contents = await readFile(new URL('../src/' + file, import.meta.url), 'utf8')
    return route.fulfill({
      contentType: file.endsWith('css') ? 'text/css' : 'text/javascript',
      body: file === 'main.js' ? contents.replace(/^import '.+\.css'$/gm, '') : contents,
    })
  })
  const practice = async inHome => {
    await find('#loading').waitFor({ state: 'detached' })
    await click('new')
    assert.equal(await find('#opponent').inputValue(), 'offline')
    assert.equal(await find('#opponent option[value=ai]').count(), Number(inHome))
    await find('#count').selectOption('2')
    await find('#opponent').selectOption('learned')
    assert(await find('#ai-picker').isHidden())
    assert(await find('#learned-note').isVisible())
    await click('start')
    await find('[data-do=roll]').waitFor()
    assert.equal(await find('.model-name').innerText(), 'Tournament · offline')
    assert.equal(await find('#mode').innerText(), 'Tournament · offline')
    if (inHome) assert.equal(await page.evaluate(() => window.homeCalls), 0)
  }
  await page.goto('http://localhost/')
  await page.evaluate(async () => { await import('./main.js') })
  await practice(false)
  await page.reload()
  await page.evaluate(async ([a, b]) => {
    const { registerHomeAI } = await import('./home-ai.js')
    const base = { ready: true, formats: ['chat'], capabilities: { chat: true } }
    const models = [
      { ...base, connection: a, provider: 'claude', model: 'model-a', contextWindow: 32000, pricing: { input: 3, output: 15 } },
      { ...base, connection: b, provider: 'local', model: 'model-b' },
      { ...base, connection: 'c'.repeat(32), provider: 'openai', model: 'unsupported', capabilities: { chat: false } },
    ]
    const calls = window.requests = []
    window.homeCalls = 0
    registerHomeAI({
      state: () => ({ user: 'test', session: 1 }),
      onState() {},
      async call(method, args) {
        window.homeCalls++
        if (method === 'ai_status') return JSON.stringify({ ready: true, models })
        if (method === 'ai_move') {
          const board = JSON.parse(args.board)
          calls.push({ ...args, board })
          return String(calls.length - 1)
        }
        if (method === 'ai_poll') {
          const { moves } = calls[Number(args.id)].board
          const index = moves.findIndex(m => ['buy', 'roll', 'pass', 'end', 'decline'].includes(m.type))
          const reply = JSON.stringify({ choices: [{ message: { content: JSON.stringify({ index }) } }] })
          return JSON.stringify({ state: 'done', reply })
        }
        throw Error('Unexpected ' + method)
      },
    })
    await import('./main.js')
  }, [first, second])
  await find('#loading').waitFor({ state: 'detached' })
  await practice(true)
  const setup = async (count, mode) => {
    await click('new')
    await find('#count').selectOption(count)
    await find('#opponent').selectOption(mode)
    await find('#ai-model:enabled').waitFor()
    assert.equal(await find('#ai-model option').count(), 3)
    assert(await find('[data-do=start]').isDisabled())
  }
  await setup('3', 'ai')
  await find('#ai-model').selectOption(first)
  await find('#ai-model-2').selectOption(second)
  await find('#count').selectOption('4')
  assert.equal(await find('#ai-model').inputValue(), first)
  assert.equal(await find('#ai-model-2').inputValue(), second)
  assert.equal(await find('#ai-model-3').inputValue(), 'offline')
  assert.match(await find('#seat-choices').innerText(), /32,000 context/)
  await click('start')
  await find('[data-do=roll]').waitFor()
  assert.equal(await find('.model-name').count(), 2)
  await snap('human')
  await setup('2', 'watch')
  await find('#ai-model-0').selectOption(first)
  await find('#ai-model').selectOption(second)
  await snap('choices')
  await click('start')
  const paused = () => find('#decision [data-do=ai-step]').waitFor()
  await paused()
  const sequence = () => find('#receipt code').textContent()
  await page.waitForTimeout(550)
  assert.equal(await sequence(), '#000')
  await click('ai-step')
  await paused()
  assert.equal(await sequence(), '#001')
  assert.equal(await page.evaluate(() => requests.length), 0)
  await click('ai-round')
  await click('ai-pause')
  await paused()
  await page.waitForTimeout(650)
  assert.equal(await sequence(), '#001')
  await snap('paused')
  for (let i = 0; i < 5; ++i) {
    const before = Number(await find('#round b').innerText())
    await click('ai-round')
    await paused()
    assert.equal(Number(await find('#round b').innerText()), before + 1)
    if (await page.evaluate(() => new Set(requests.map(c => c.actor)).size === 2)) break
  }
  const calls = await page.evaluate(() => requests)
  assert.deepEqual(new Set(calls.map(c => c.actor)), new Set([0, 1]))
  for (const c of calls) {
    assert.equal(c.actor, c.board.actor)
    assert.match(c.board.rules,/Shortfalls/)
    assert.match(c.board.history,/^1\/0:roll[1-6][1-6]/)
    const earlier = calls[calls.indexOf(c) - 1]
    if (earlier) assert(c.board.history.startsWith(earlier.board.history) && c.board.history.length > earlier.board.history.length)
    assert.equal(c.model, c.actor ? 'model-b' : 'model-a')
    assert.equal(c.connection, c.actor ? second : first)
    assert(!/Bytemaster|Satoshi/.test(JSON.stringify(c.board)))
    assert.equal(c.board.order.length,2)
    assert.match(c.board.rules,/Double Spend Attack/)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await snap('phone')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(faults, [])
  console.log('Independent seat assignments, forced moves, model routing and watch controls passed')
} finally {
  await browser.close()
}
