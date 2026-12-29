// Real Chromium pages connected by WebRTC. Module requests are served from src/.
import { landing, openSolo } from './landing.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')

const sourceFor=path=>readFile(new URL('../src/'+path,import.meta.url),'utf8')
const main=await sourceFor('main.js')
// Load styles in the same order as the compiled app, including the rent cards.
const css=/^import '\.\/([\w-]+\.css)'$/gm
const styles=Array.from(main.matchAll(css),m=>'<link rel="stylesheet" href="'+m[1]+'">').join('')
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--disable-webgl', '--disable-features=WebRtcHideLocalIpsWithMdns'],
})
const fixture = `
window.tableTest = {
  inventory: () => {
    view = structuredClone(session.state)
    view.tiles[5] = { owner:0, level:0, basis:180, mortgaged:false, shares:null }
    view.tiles[2] = { owner:1, level:0, basis:90, ipoPrice:90, pool:90, mortgaged:false, shares:[15,65] }
    view.players[0].balance -= 180
    view.players[1].balance -= 90
    view.bank += 270
    draw()
  },
  restore: () => { view = session.state; draw() },
  view: () => session && ({
    round: session.state.round,
    doubles: session.state.doubles,
    maxRounds: session.state.maxRounds,
    idleSeconds: session.idleSeconds,
    idle: session.idleRemaining(),
    offer: session.offerRemaining(),
    offerKind: session.state.offer?.type,
    phase: session.state.phase,
    actor: session.state.actor,
    order: session.state.order,
    openingRolls: session.state.openingRolls,
    sequence: session.evidence.sequence,
    hash: session.stateHash,
    balances: session.state.players.map(p => p.balance),
    out: session.state.players.map(p => !!p.out),
    paused: session.paused,
    votes: session.pauseVotes,
    last: session.lastAction?.type,
    messages: session.social ? Array.from(document.querySelectorAll('.chat-entry > span:not(.pilot)'),x=>({text:x.textContent})) : session.messages,
  }),
}
`
const faults=[]
const find=(page,selector)=>page.locator(selector)
const control=(page,id)=>find(page,'[data-do="'+id+'"]').first()
const click=(page,id)=>control(page,id).click()
const snapshot=page=>page.evaluate(()=>tableTest.view())
const advance=(page,seconds)=>page.evaluate(seconds=>{window.clockOffset+=seconds*1000},seconds)
const waitView=(page,key,value)=>page.waitForFunction(([key,value])=>tableTest.view()?.[key]===value,[key,value])

async function open() {
  const page=await browser.newPage({viewport:{width:1350,height:920},reducedMotion:'reduce'})
  page.setDefaultTimeout(40000)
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
      body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'<div id="root"></div>',
    })
    if (!/^[\w-]+\.(js|css)$/.test(path)) return route.abort()
    const source=path==='main.js'?main.replace(css,'')+fixture:await sourceFor(path)
    await route.fulfill({
      contentType:path.endsWith('.css')?'text/css':'text/javascript',
      body:source,
    })
  })
  await page.goto('http://localhost/')
  await page.evaluate(()=>import('./main.js'))
  await landing(page)
  return page
}

async function finishSoloOrder(page) {
  // If the AI goes first it may open auctions and offers before the human's
  // first regular turn. Resolve those decisions without buying anything.
  for (;;) {
    await page.waitForFunction(()=>{
      const s=tableTest.view()
      const action={order:'roll',roll:'roll',auction:'pass',offer:'decline'}[s.phase]
      return s.actor===0 && action &&
        document.querySelector('#decision[data-phase="'+s.phase+'"] [data-do="'+action+'"]:enabled')
    })
    const s=await snapshot(page)
    if (s.phase==='roll') return
    await click(page,{order:'roll',auction:'pass',offer:'decline'}[s.phase])
    await page.waitForFunction(n=>tableTest.view().sequence>n,s.sequence)
  }
}
async function finishPeerOrder(pages) {
  for (;;) {
    const state=await snapshot(pages[0])
    if (state.phase!=='order') {
      assert.equal(state.phase,'roll')
      const [first,second]=state.order
      const winningRolls=state.openingRolls[first], otherRolls=state.openingRolls[second]
      assert.equal(winningRolls.length,otherRolls.length)
      assert.deepEqual(winningRolls.slice(0,-1),otherRolls.slice(0,-1))
      assert(winningRolls.at(-1)>otherRolls.at(-1))
      assert.equal(state.actor,first)
      return first
    }
    const actor=pages[state.actor]
    await actor.locator('#decision[data-phase="order"] [data-do="roll"]:enabled').waitFor()
    await sendChat(actor,'/r')
    await Promise.all(pages.map(peer=>peer.waitForFunction(n=>tableTest.view().sequence>n,state.sequence)))
  }
}
async function solo(page,idle) {
  await openSolo(page)
  assert.equal(await find(page,'#rounds').isVisible(),false)
  const timer=find(page,'#idleSeconds')
  assert.equal(await timer.inputValue(),'120')
  assert.deepEqual(await timer.locator('option').evaluateAll(options=>options.map(o=>Number(o.value)).sort((a,b)=>a-b)),
    [0,75,90,120,180,300,600])
  await find(page,'#count').selectOption('2')
  await timer.selectOption(String(idle))
  await click(page,'start')
  await waitView(page,'idleSeconds',idle)
  await finishSoloOrder(page)
  assert.equal((await snapshot(page)).maxRounds,0)
}

async function sendChat(page,text) {
  if (await find(page,'.writechat input').isVisible()) {
    await find(page,'.writechat input').fill(text)
    await find(page,'.writechat input').press('Enter')
    return
  }
  if (!(await find(page,'#chat-text').isVisible())) await click(page,'chat')
  await find(page,'#chat-text').fill(text)
  await click(page,'chat-send')
}

// Resolve the event or purchase produced by a real signed roll.
async function reachEnd(acting) {
  const decision=acting.locator('#decision')
  const buy=decision.locator('[data-do=buy]')
  const end=decision.locator('[data-do=end]')
  await buy.or(end).waitFor()
  if (await acting.locator('dialog[open]').count()) await click(acting,'close')
  if (await buy.count()) await buy.click()
  await end.waitFor()
  return end
}

async function automaticPeerRoll(acting,other) {
  const before=await snapshot(acting)
  assert.equal(before.phase,'roll')
  assert.equal(await acting.locator('#decision [data-do=turnTrade]').count(),0)
  await advance(acting,4)
  await acting.waitForTimeout(300)
  assert.equal((await snapshot(acting)).sequence,before.sequence)
  await sendChat(acting,'Ready to roll')
  await other.waitForFunction(()=>tableTest.view().messages.some(m=>m.text==='Ready to roll'))
  // More than seven seconds since resume, fewer than seven since typing.
  await advance(acting,5)
  await acting.waitForTimeout(350)
  assert.equal((await snapshot(acting)).sequence,before.sequence)
  await advance(acting,2.2)
  await Promise.all([acting,other].map(p=>p.waitForFunction(
    n=>tableTest.view().sequence>n,before.sequence,{timeout:3000})))
  const [mine,theirs]=await Promise.all([acting,other].map(snapshot))
  assert.equal(mine.sequence,before.sequence+1)
  assert.equal(theirs.sequence,mine.sequence)
  assert.equal(theirs.hash,mine.hash)
  assert.equal(mine.last,'roll')
  assert.ok(['buy','end'].includes(mine.phase))
  await reachEnd(acting)
  console.log('Chat reset the seven-second idle roll, both seats verified exactly one signed roll')
}

async function endTurnTrade(acting,other) {
  const end=acting.locator('#decision [data-do=end]')
  const shortcut=acting.locator('#decision[data-phase=end] [data-do=turnTrade]')
  const activity=text=>other.locator('[data-peer-activity]').filter({hasText:text})
  await shortcut.waitFor()
  await activity('Finishing turn').waitFor()
  assert.equal(await other.locator('#decision [data-do=turnTrade]').count(),0)
  const {sequence:seq,doubles}=await snapshot(acting)
  const remaining=()=>end.evaluate(b=>Number(b.style.getPropertyValue('--turn-left')))
  await advance(acting,2)
  await acting.waitForFunction(()=>{
    const b=document.querySelector('#decision [data-do=end]')
    return b && Number(b.style.getPropertyValue('--turn-left'))<.75
  })
  await shortcut.click()
  const editor=acting.locator('dialog[open] form.trade-editor')
  await editor.locator('[name=giveCash]').fill('7')
  await activity('Preparing a trade').waitFor()
  const paused=await remaining()
  assert(paused>0 && paused<.75)
  await advance(acting,9)
  await acting.waitForTimeout(350)
  assert.equal(await remaining(),paused)
  assert.equal((await snapshot(acting)).sequence,seq)
  await activity('Preparing a trade').waitFor()
  await acting.keyboard.press('Escape')
  await editor.waitFor({state:'hidden'})
  await activity('Finishing turn').waitFor()
  const resumed=await remaining()
  assert(resumed>0 && resumed<=paused,'Closing Trade must not reset the countdown')
  await advance(acting,1)
  await acting.waitForFunction(left=>{
    const b=document.querySelector('#decision [data-do=end]')
    return b && Number(b.style.getPropertyValue('--turn-left'))<left-.1
  },resumed)
  await advance(acting,7)
  for (const peer of [acting,other]) {
    await peer.waitForFunction(n=>tableTest.view().sequence>=n,seq+(doubles?2:1))
    const after=await snapshot(peer)
    assert.equal(after.last,doubles?'roll':'end')
    assert.equal(after.sequence,seq+(doubles?2:1))
  }
  assert.equal((await snapshot(acting)).hash,(await snapshot(other)).hash)
  console.log('End-turn trade shortcut, remote activity, countdown hold and signed automatic end passed')
}

try {
  const local=await open()
  await solo(local,75)
  assert.equal((await snapshot(local)).idleSeconds,75)
  await find(local,'#idle-ticker').waitFor({state:'hidden'})
  // Keep a dialog open so only the longer table idle timer runs.
  await click(local,'settings')
  await advance(local,61)
  await find(local,'#idle-ticker').waitFor()
  await click(local,'close')
  await sendChat(local,'/pause')
  await waitView(local,'paused',true)
  const paused=await snapshot(local)
  await advance(local,90)
  assert.equal((await snapshot(local)).idle,paused.idle)
  assert.equal((await snapshot(local)).sequence,paused.sequence)
  await sendChat(local,'/resume')
  await waitView(local,'paused',false)
  await advance(local,paused.idle+1)
  await local.waitForFunction(n=>tableTest.view().sequence>n && tableTest.view().last==='roll',paused.sequence)
  const end=await reachEnd(local)
  const {sequence:beforeEnd,doubles}=await snapshot(local)
  await advance(local,3)
  await local.waitForFunction(()=>{
    const button=document.querySelector('#decision [data-do=end]')
    return button && Number(button.style.getPropertyValue('--turn-left')) < .65
  })
  assert.equal(await end.evaluate(b=>getComputedStyle(b,'::after').height),'3px')
  await click(local,'settings')
  await advance(local,12)
  await local.waitForTimeout(350)
  assert.equal((await snapshot(local)).sequence,beforeEnd)
  await click(local,'close')
  await advance(local,2)
  await local.waitForTimeout(350)
  assert.equal((await snapshot(local)).sequence,beforeEnd)
  await advance(local,3)
  await local.waitForFunction(n=>tableTest.view().sequence>=n,beforeEnd+(doubles?2:1))
  assert.equal((await snapshot(local)).last,doubles?'roll':'end')
  console.log('Automatic End turn signed after seven active seconds, countdown and dialog hold verified')
  await local.close()

  const resign=await open()
  await solo(resign,0)
  assert.equal((await snapshot(resign)).idleSeconds,0)
  await resign.locator('#decision[data-phase=roll] [data-do=roll]:enabled').click()
  await reachEnd(resign)
  await resign.evaluate(()=>tableTest.inventory())
  await click(resign,'trade')
  const sample=find(resign,'form.trade-editor')
  await sample.locator('[data-side=give] input[type=checkbox][data-asset="5"]').waitFor()
  await sample.locator('[data-side=take] input[type=number][data-lot="2"]').waitFor()
  assert.equal(await sample.locator('[data-side=take] input[data-lot="2"]').getAttribute('max'),'65')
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
  await host.locator('dialog[open] [data-do=mode-host]').click()
  await find(host,'#name').fill('Host')
  await find(host,'#idleSeconds').selectOption('75')
  await click(host,'start')
  await find(host,'#signal').waitFor()
  const invitation=await find(host,'#signal').inputValue()
  assert.match(invitation,/^CP2\./)
  await click(guest,'new')
  await guest.locator('dialog[open] [data-do=mode-join]').click()
  await find(guest,'#name').fill('Guest')
  await find(guest,'#invite').fill(invitation)
  await click(guest,'start')
  await find(guest,'#signal').waitFor()
  await find(host,'#answer').fill(await find(guest,'#signal').inputValue())
  await click(host,'connect')
  await Promise.all([control(host,'ante').waitFor(),control(guest,'ante').waitFor()])
  await Promise.all([click(host,'ante'),click(guest,'ante')])
  await Promise.all([host,guest].map(p=>waitView(p,'idleSeconds',75)))
  const peers=[host,guest]
  const first=await finishPeerOrder(peers)
  const acting=peers[first], other=peers[1-first]
  await acting.locator('#decision[data-phase="roll"] [data-do="roll"]:enabled').waitFor()

  await advance(acting,3)
  await advance(other,3)
  const literal='<b>Other seat message</b>'
  await sendChat(other,literal)
  await acting.waitForFunction(text=>tableTest.view().messages.some(m=>m.text===text),literal)
  assert((await snapshot(acting)).idle<=72)
  await click(acting,'chat')
  const messages=find(acting,'.chat-entry').filter({hasText:literal})
  await messages.waitFor()
  assert.equal(await find(acting,'.chat-entry b').filter({hasText:'Other seat message'}).count(),0)
  await sendChat(acting,'Active seat message')
  assert((await snapshot(acting)).idle>=73)
  await other.waitForFunction(()=>tableTest.view().messages.some(m=>m.text==='Active seat message'))
  await acting.keyboard.press('Escape')
  await other.keyboard.press('Escape')

  await click(acting,'clock-pause')
  await control(other,'clock-agree').waitFor()
  assert.equal((await snapshot(acting)).paused,false)
  await click(other,'clock-agree')
  await waitView(acting,'paused',true)
  const frozen=await snapshot(acting)
  await advance(acting,20)
  await advance(other,20)
  assert.equal((await snapshot(acting)).idle,frozen.idle)
  await click(acting,'clock-resume')
  await waitView(other,'paused',false)
  await automaticPeerRoll(acting,other)
  const baseline=(await snapshot(acting)).balances

  await click(acting,'trade')
  const proposal=find(acting,'form.trade-editor')
  await proposal.locator('[name=giveCash]').fill('12')
  await proposal.locator('[name=takeCash]').fill('9')
  await proposal.locator('[type=submit]').click()
  await control(other,'accept').waitFor()
  await control(other,'decline').waitFor()
  await find(other,'#decision [data-offer-clock]').waitFor()
  await click(other,'counter')
  const editor=find(other,'form.trade-editor')
  await editor.waitFor()
  await editor.locator('[data-offer-clock]').waitFor()
  await editor.locator('fieldset[data-side=give]').waitFor()
  await editor.locator('fieldset[data-side=take]').waitFor()
  await editor.locator('[name=giveCash]').fill('11')
  await editor.locator('[name=takeCash]').fill('13')
  await editor.locator('[type=submit]').click()
  await control(acting,'accept').waitFor()
  await find(acting,'#decision [data-offer-clock]').waitFor()
  assert((await snapshot(acting)).offer>=27)

  await advance(acting,14)
  const activeOffer=await snapshot(acting)
  assert(activeOffer.offer>0 && activeOffer.offer<20)
  await sendChat(acting,'Still deciding')
  const afterChat=await snapshot(acting)
  assert(afterChat.offer<=activeOffer.offer)
  await acting.keyboard.press('Escape')
  await advance(acting,20)
  await waitView(acting,'last','decline')
  await waitView(other,'last','decline')
  assert.deepEqual((await snapshot(acting)).balances,baseline)
  await find(acting,'#decision [data-offer-clock]').waitFor({state:'hidden'})

  await click(acting,'trade')
  await click(acting,'invite-offers')
  await waitView(other,'offerKind','request')
  await find(other,'#decision [data-offer-clock]').waitFor()
  await advance(other,31)
  await waitView(other,'phase','end')
  await waitView(acting,'phase','end')
  assert.deepEqual((await snapshot(other)).balances,baseline)
  // Proposals can originate off turn. Only local input goes to the parser.
  const names=['Host','Guest']
  const input=acting.locator('.writechat input')
  await sendChat(other,'/offer @'+names[first]+' 14 for 10')
  const card=acting.locator('#deskChat .chat-quote')
  await card.waitFor()
  assert.match(await card.innerText(),/14.*10/s)
  const stale=await card.locator('[data-do=deal-yes]').getAttribute('data-id')
  await card.locator('[data-do=deal-no]').click()
  await other.locator('.chat-quote').waitFor({state:'detached'})
  await sendChat(other,'/o @'+names[first]+' 18 for 10')
  await card.waitFor()
  await sendChat(acting,'/yes '+stale)
  await acting.locator('#toast').filter({hasText:'No matching offer'}).waitFor()
  assert.deepEqual((await snapshot(acting)).balances,baseline)
  await sendChat(acting,'/counter 10 for 12')
  const reply=other.locator('#deskChat .chat-quote')
  await reply.locator('[data-do=deal-yes]').waitFor()
  assert.match(await reply.innerText(),/10.*12/s)
  if (process.argv[2]) await other.screenshot({path:process.argv[2]+'/peer-deal.png'})
  await reply.locator('[data-do=deal-yes]').click()
  await Promise.all(peers.map(p=>waitView(p,'last','settleTrade')))
  for(const p of peers) {
    const result=await snapshot(p)
    assert.equal(result.actor,first)
    assert.equal(result.balances[first],baseline[first]+2)
    assert.equal(result.balances[1-first],baseline[1-first]-2)
    assert(!result.messages.some(m=>m.text.startsWith('/')))
  }
  assert.ok((await acting.locator('.my-portfolio').innerText()).includes((baseline[first]+2).toLocaleString('en-US')))
  await sendChat(other,'/offer @'+names[first]+' 10 for 12')
  await card.waitFor()
  await sendChat(acting,'/y')
  await Promise.all(peers.map(p=>p.waitForFunction(
    original=>tableTest.view().balances.every((b,i)=>b===original[i]),baseline)))
  await input.fill('/not-a-command')
  await input.press('Enter')
  assert.equal(await input.inputValue(),'/not-a-command')
  await input.fill('')
  await endTurnTrade(acting,other)
  assert.deepEqual(faults,[])
  console.log('Typed rolls, private chat offers, rejects, counters, stale IDs, signed acceptance and balances passed')
  console.log('Practice and peer timer controls, chat, resignation, counteroffers, and expiry passed')
} finally {
  await browser.close()
}
