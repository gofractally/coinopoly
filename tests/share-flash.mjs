// Run with PLAYWRIGHT_MODULE set to playwright-core and an optional screenshot directory.
// Feed legal engine transitions to the real move queue, without signaling, a wallet or a server.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const directory = process.argv[2]
if (directory) await mkdir(directory, { recursive: true })

// This extension exists only in the test page's in-memory copy of main.js.
const fixture = `
window.startMarket = async me => {
  clearTimeout(botTimer)
  const {createIpoGame, applyAction} = await import('./engine.js')
  const names = ['Rhea', 'Orion']
  const {copyPrices} = await import('./share-prices.js')
  let state = createIpoGame(names, 12, {openingRoll:true})
  for (const dice of [[5,6],[1,2],[4,6]]) state = applyAction(state, {type:'roll', dice})
  session = {...session, local:false, connected:true, names, me, pieces:[0,1], state,
    auctionRemaining:()=>7, offerRemaining:()=>30}
  view = state
  tab = 'holdings'
  draw()
  window.move = async action => {
    session.lastAction = action
    state = applyAction(state, action)
    session.state = structuredClone(state)
    copyPrices(state, session.state)
    const beforeDraw = JSON.stringify(session.state)
    changed(session, 'move')
    await queued
    if (JSON.stringify(session.state)!==beforeDraw) throw Error('Display changed the match state')
    if (view !== session.state) throw Error('Move queue did not render the new state')
    return view.tiles[1].shares
  }
}
`

// Compare the overlay to a point projected independently of the renderer.
// BitShares keeps ID 1 but occupies physical slot six on this circuit.
function measure(marker, webgl) {
  const host = document.querySelector('#board')
  const bounds = host.getBoundingClientRect()
  const width = parseFloat(host.style.getPropertyValue('--field'))
  const height = parseFloat(host.style.getPropertyValue('--field-h'))
  let x = -5 * width / 9
  let y = (-1 - .063) * height / 9
  if (webgl) {
    const cy = 27 * Math.cos(Math.PI * .216), cz = 27 * Math.sin(Math.PI * .216)
    const tilt = Math.atan2(cz - .24, cy)
    const depth = (y, z) => (cy - y) * Math.cos(tilt) + (cz - z) * Math.sin(tilt)
    const z = -1 * 1.14, unit = width / 12.34 * depth(.064, 0) / depth(.22, z)
    x = -5 * 1.38 * unit
    y = ((z - .24) * Math.cos(tilt) - .22 * Math.sin(tilt)) * unit
  }
  x += bounds.left + bounds.width / 2
  y += bounds.top + bounds.height / 2
  const pulse = marker.getBoundingClientRect()
  const label = marker.querySelector('span')
  const box = label.getBoundingClientRect()
  const fill = getComputedStyle(marker, '::before')
  const [red,green] = fill.backgroundColor.match(/\d+/g).map(Number)
  return {
    text: label.innerText,
    tint: green > red ? 'buy' : 'sell',
    pulsing: fill.animationName !== 'none' && fill.clipPath.startsWith('polygon('),
    aligned: Math.abs(pulse.left + pulse.width/2 - x) < width / 20 &&
      Math.abs(pulse.top + pulse.height/2 - y) < height / 20,
    visible: box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= innerWidth + 1 &&
      box.top >= 0 && box.bottom <= innerHeight + 1,
    nearby: box.left <= pulse.right && box.right >= pulse.left && box.top <= pulse.bottom &&
      box.bottom >= pulse.top - pulse.height,
    passThrough: getComputedStyle(marker).pointerEvents === 'none',
  }
}

for (const [webgl, width, height, seat] of [[true, 1440, 900, 0], [false, 390, 844, 1]]) {
  const browser = await chromium.launch({
    channel:'chrome', args:[webgl ? '--enable-unsafe-swiftshader' : '--disable-webgl'],
  })
  try {
    const page = await browser.newPage({viewport:{width, height}})
    const faults = []
    page.on('pageerror', err => faults.push(String(err)))
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== 'http://localhost') return route.abort()
      const file = url.pathname.slice(1)
      if (!file) return route.fulfill({contentType:'text/html', body:
        '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        ['fonts','style','rooms','portfolio','chat','property-card','cpl'].map(name => '<link rel="stylesheet" href="'+name+'.css">').join('') +
        '<div id="root"></div>'})
      if (!/^[a-z-]+\.(js|css)$/.test(file)) return route.abort()
      const src = await readFile(new URL('../src/' + file, import.meta.url), 'utf8')
      await route.fulfill({contentType:file.endsWith('.css') ? 'text/css' : 'text/javascript',
        body:file === 'main.js' ? src.replace(/^import '.+\.css'$/gm, '') + fixture : src})
    })
    await page.goto('http://localhost/')
    await page.evaluate(() => import('./main.js'))
    await page.locator('#loading').waitFor({state:'detached'})
    assert.equal(await page.locator('#board canvas').first().evaluate(el => !!el.getContext('webgl2')), webgl)
    await page.evaluate(me => window.startMarket(me), seat)

    const markers = page.locator('#board .share-flash')
    const move = action => page.evaluate(a => window.move(a), action)
    const noFlash = async action => {
      await move(action)
      assert.equal(await markers.count(), 0, 'An open or declined offer must not appear as a fill')
    }
    const fill = async (action, buyer, shares, unitPrice, balances, step) => {
      const side = seat === buyer ? 'buy' : 'sell'
      const start = Date.now()
      assert.deepEqual(await move(action), balances)
      assert.equal(await markers.count(), 1, 'Expected one flash on the traded property')
      const marker = page.locator('#board .share-flash[data-id="1"][data-side="' + side + '"]')
      await marker.waitFor({state:'visible', timeout:1200})
      const result = await marker.evaluate(measure, webgl)
      assert(result.aligned && result.visible && result.nearby && result.passThrough, JSON.stringify(result))
      assert(result.pulsing && result.tint === side, 'Color and highlight must match trade direction')
      assert.equal(result.text, (side === 'buy' ? '+' : '−') + shares + ' · ◈ ' + unitPrice)
      const spoken = await marker.getAttribute('aria-label')
      assert(spoken.includes('BitShares') && spoken.includes(shares + ' shares') && spoken.includes(unitPrice))
      if (directory) await page.screenshot({path:join(directory, 'share-' + step + '-' + side + '-' + width + '.png')})
      await marker.waitFor({state:'detached', timeout:4500})
      const elapsed = Date.now() - start
      assert(elapsed > 1500 && elapsed < 5000, 'Unexpected flash duration ' + elapsed + 'ms')
      assert.equal(await markers.count(), 0)
      const listed = page.locator('#feed .tile-link[data-id="1"]')
      assert.equal(await listed.locator('.ownership').innerText(),balances[seat]+'%')
      // Player trades report the fill on the board, but leave the automated pool intact.
      assert.match(await listed.innerText(),/1\.4 spot.*20 pooled/s)
      console.log(width, step, side, result.text, elapsed + 'ms')
    }
    await noFlash({type:'ipo', id:1, shares:40, price:30})
    await fill({type:'raise', bidder:1, price:30}, 1, 40, '0.75', [40,40], 'ico')
    const buy = {type:'buyShares', id:1, to:1, shares:12, price:15}
    await noFlash(buy)
    await noFlash({type:'decline'})
    await noFlash(buy)
    await fill({type:'accept'}, 0, 12, '1.25', [52,28], 'purchase')
    await noFlash({type:'sellShares', id:1, to:1, shares:8, price:14})
    await fill({type:'accept'}, 1, 8, '1.75', [44,36], 'sale')
    assert.deepEqual(faults, [])
  } finally {
    await browser.close()
  }
}
