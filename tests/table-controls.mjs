// Real Chromium pages connected by WebRTC. Module requests are served from src/.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')

const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--disable-webgl', '--disable-features=WebRtcHideLocalIpsWithMdns'],
})
const fixture = `
window.tableTest = {
  inventory: () => {
    view = structuredClone(session.state)
    view.tiles[1] = { owner:0, level:0, basis:80, mortgaged:false }
    view.tiles[2] = { owner:1, level:0, basis:90, mortgaged:false, shares:[15,85] }
    view.players[0].balance -= 80
    view.players[1].balance -= 90
    view.bank += 170
    draw()
  },
  restore: () => { view = session.state; draw() },
  view: () => ({
    round: session.state.round,
    maxRounds: session.state.maxRounds,
    idleSeconds: session.idleSeconds,
    idle: session.idleRemaining(),
    offer: session.offerRemaining(),
    offerKind: session.state.offer?.type,
    phase: session.state.phase,
    actor: session.state.actor,
    sequence: session.evidence.sequence,
    balances: session.state.players.map(p => p.balance),
    out: session.state.players.map(p => !!p.out),
    paused: session.paused,
    votes: session.pauseVotes,
    last: session.lastAction?.type,
    messages: session.messages,
  }),
}
`
const faults=[]
const find=(page,selector)=>page.locator(selector)
const control=(page,id)=>find(page,'[data-do="'+id+'"]').first()
const click=(page,id)=>control(page,id).click()
const snapshot=page=>page.evaluate(()=>tableTest.view())
const advance=(page,seconds)=>page.evaluate(seconds=>{window.clockOffset+=seconds*1000},seconds)
const waitView=(page,key,value)=>page.waitForFunction(([key,value])=>tableTest.view()[key]===value,[key,value])

async function open() {
  const page=await browser.newPage({viewport:{width:1350,height:920},reducedMotion:'reduce'})
  page.setDefaultTimeout(9000)
  page.on('pageerror',e=>faults.push(e.message))
  await page.addInitScript(()=>{
    const realNow=performance.now.bind(performance)
    window.clockOffset=0
    performance.now=()=>realNow()+window.clockOffset
  })
  await page.route('http://localhost/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)
    if (!path) return route.fulfill({
      contentType:'text/html; charset=utf-8',
      body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="fonts.css"><link rel="stylesheet" href="style.css"><div id="root"></div>',
    })
    if (!/^[\w-]+\.(js|css)$/.test(path)) return route.abort()
    const source=await readFile(new URL('../src/'+path,import.meta.url),'utf8')
    await route.fulfill({
      contentType:path.endsWith('.css')?'text/css':'text/javascript',
      body:path==='main.js'?source.replace(/^import '.+\.css'$/gm,'')+fixture:source,
    })
  })
  await page.goto('http://localhost/')
  await page.evaluate(()=>import('./main.js'))
  await find(page,'#loading').waitFor({state:'detached'})
  return page
}

async function solo(page,idle) {
  await click(page,'new')
  assert.equal(await find(page,'#rounds').count(),0)
  const timer=find(page,'#idleSeconds')
  assert.equal(await timer.inputValue(),'120')
  assert.deepEqual(await timer.locator('option').evaluateAll(options=>options.map(o=>Number(o.value)).sort((a,b)=>a-b)),
    [0,75,90,120,180,300,600])
  await find(page,'#count').selectOption('2')
  await timer.selectOption(String(idle))
  await click(page,'start')
  await control(page,'roll').waitFor()
  assert.equal((await snapshot(page)).maxRounds,0)
}

async function sendChat(page,text) {
  if (!(await find(page,'#chat-text').isVisible())) await click(page,'chat')
  await find(page,'#chat-text').fill(text)
  await click(page,'chat-send')
}

try {
  const local=await open()
  await solo(local,75)
  assert.equal((await snapshot(local)).idleSeconds,75)
  await find(local,'#idle-ticker').waitFor({state:'hidden'})
  await advance(local,61)
  await find(local,'#idle-ticker').waitFor()
  await click(local,'clock-pause')
  await waitView(local,'paused',true)
  const paused=await snapshot(local)
  await advance(local,90)
  assert.equal((await snapshot(local)).idle,paused.idle)
  assert.equal((await snapshot(local)).sequence,paused.sequence)
  await click(local,'clock-resume')
  await waitView(local,'paused',false)
  await advance(local,paused.idle+1)
  await waitView(local,'last','roll')
  await local.close()

  const resign=await open()
  await solo(resign,0)
  assert.equal((await snapshot(resign)).idleSeconds,0)
  await resign.evaluate(()=>tableTest.inventory())
  await click(resign,'trade')
  const sample=find(resign,'form.trade-editor')
  await sample.locator('[data-side=give] input[type=checkbox][data-asset="1"]').waitFor()
  await sample.locator('[data-side=take] input[type=number][data-lot="2"]').waitFor()
  await resign.keyboard.press('Escape')
  await resign.evaluate(()=>tableTest.restore())
  await click(resign,'settings')
  await click(resign,'resign')
  await click(resign,'resign-confirm')
  await resign.waitForFunction(()=>tableTest.view().out[0])
  await resign.close()

  const host=await open()
  const guest=await open()
  await click(host,'new')
  await click(host,'mode-host')
  await find(host,'#name').fill('Host')
  await find(host,'#idleSeconds').selectOption('75')
  await click(host,'start')
  await find(host,'#signal').waitFor()
  const invitation=await find(host,'#signal').inputValue()
  assert.match(invitation,/^CP1\./)
  await click(guest,'new')
  await click(guest,'mode-join')
  await find(guest,'#name').fill('Guest')
  await find(guest,'#invite').fill(invitation)
  await click(guest,'start')
  await find(guest,'#signal').waitFor()
  await find(host,'#answer').fill(await find(guest,'#signal').inputValue())
  await click(host,'connect')
  await Promise.all([control(host,'ante').waitFor(),control(guest,'ante').waitFor()])
  await Promise.all([click(host,'ante'),click(guest,'ante')])
  await control(host,'roll').waitFor()
  await waitView(guest,'idleSeconds',75)

  await advance(host,16)
  await advance(guest,16)
  const literal='<b>Guest message</b>'
  await sendChat(guest,literal)
  await host.waitForFunction(text=>tableTest.view().messages.some(m=>m.text===text),literal)
  assert((await snapshot(host)).idle<=59)
  await click(host,'chat')
  const messages=find(host,'#chat-log p').filter({hasText:literal})
  await messages.waitFor()
  assert.equal(await find(host,'dialog b').filter({hasText:'Guest message'}).count(),0)
  await sendChat(host,'Host message')
  assert((await snapshot(host)).idle>=73)
  await guest.waitForFunction(()=>tableTest.view().messages.some(m=>m.text==='Host message'))
  await host.keyboard.press('Escape')
  await guest.keyboard.press('Escape')

  await click(host,'clock-pause')
  await control(guest,'clock-agree').waitFor()
  assert.equal((await snapshot(host)).paused,false)
  await click(guest,'clock-agree')
  await waitView(host,'paused',true)
  const frozen=await snapshot(host)
  await advance(host,20)
  await advance(guest,20)
  assert.equal((await snapshot(host)).idle,frozen.idle)
  await click(host,'clock-resume')
  await waitView(guest,'paused',false)

  await click(host,'trade')
  const proposal=find(host,'form.trade-editor')
  await proposal.locator('[name=giveCash]').fill('12')
  await proposal.locator('[name=takeCash]').fill('9')
  await proposal.locator('[type=submit]').click()
  await control(guest,'accept').waitFor()
  await control(guest,'decline').waitFor()
  await find(guest,'#decision [data-offer-clock]').waitFor()
  await click(guest,'counter')
  const editor=find(guest,'form.trade-editor')
  await editor.waitFor()
  await editor.locator('[data-offer-clock]').waitFor()
  await editor.locator('fieldset[data-side=give]').waitFor()
  await editor.locator('fieldset[data-side=take]').waitFor()
  await editor.locator('[name=giveCash]').fill('11')
  await editor.locator('[name=takeCash]').fill('13')
  await editor.locator('[type=submit]').click()
  await control(host,'accept').waitFor()
  await find(host,'#decision [data-offer-clock]').waitFor()
  assert((await snapshot(host)).offer>=27)

  await advance(host,14)
  const activeOffer=await snapshot(host)
  assert(activeOffer.offer>0 && activeOffer.offer<20)
  await sendChat(host,'Still deciding')
  const afterChat=await snapshot(host)
  assert(afterChat.offer<=activeOffer.offer)
  await host.keyboard.press('Escape')
  await advance(host,20)
  await waitView(host,'last','decline')
  await waitView(guest,'last','decline')
  assert.deepEqual((await snapshot(host)).balances,[1000,1000])
  await find(host,'#decision [data-offer-clock]').waitFor({state:'hidden'})

  await click(host,'trade')
  await click(host,'invite-offers')
  await waitView(guest,'offerKind','request')
  await find(guest,'#decision [data-offer-clock]').waitFor()
  await advance(guest,31)
  await waitView(guest,'phase','roll')
  await waitView(host,'phase','roll')
  assert.deepEqual((await snapshot(guest)).balances,[1000,1000])
  assert.deepEqual(faults,[])
  console.log('Practice and peer timer controls, chat, resignation, counteroffers, and expiry passed')
} finally {
  await browser.close()
}
