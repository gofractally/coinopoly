import { lastPrice, priceText } from './share-prices.js'
import { tradeEditor, legs } from './trade.js'
import { parseCommand, commandHelp } from './commands.js'
import { tableOffers, packageOffer } from './chat-offers.js'
import { portfolio, portfolioList } from './portfolio.js'
import { rollsOnEnd, turnActivity, turnOptions } from './turn-options.js'
import { compressManual, expandManual } from './compact.js'
import { publicLobby } from './public-lobby.js'
import { paidOptions, paidTable } from './paid-table.js'
import { chatBlocks } from './chat-blocks.js'
import { warningText } from './chat-moderation.js'
import { chatGuard } from './chat-guard.js'
import { chatSync } from './chat-sync.js'
import { chatPreferences } from './chat-preferences.js'
import { claimReview } from './claim-review.js'
import './claim-review.css'
import './public-lobby.css'
import { learnedBot } from './learned.js'
import { hasHomeAI, homeModels, homeOpponent, modelTerms, onHomeAccountChange, localChatModel } from './home-ai.js'
import { lan } from './lan.js'
import {
  homePlayer,
  homeFrame,
  inOfflineFrame,
  mountScreen,
  notifyHome,
  prepareHomeCopy,
} from './home-frame.js'
import { offlineApp, offlineController } from './offline.js'
import { cardRule } from './events.js'
import { SNAPSHOT, capLabel } from './market.js'
import { CHAIN_ID, TEST_NETWORK, NATIVE_POWER } from './network.js'
const testLabel = TEST_NETWORK ? 'test ' : ''
const escrowTitle = TEST_NETWORK ? 'Test escrow' : 'Token escrow'
import './fonts.css'
import './style.css'
import './rooms.css'
import './portfolio.css'
import './chat.css'
import './oply.css'
import {assetTerms, rateTable} from './property-card.js'
import './property-card.css'
import './landing.css'
import { welcome, choice, gameModes } from './landing.js'
import { portraits } from './sprites.js'
import { openSolo } from './solo-save.js'
import { agreeOply } from './oply-terms.js'
import { oplyIcon, oplyCard, oplyPending, mountOply, rankingPanel } from './oply.js'
import { mark } from './mark.js'
import { groupInvites } from './mesh.js'
import { table as groupTable } from './table.js'
import { createPower, verifyPower } from './power.js'
import { miningGuide, miningView } from './mining.js'
import { invitations, validAccount } from './invitations.js'
import { seatIcon, setPlayerIcon } from './player-icon.js'
import { createSocial } from './social.js'
import {
  anteText,
  symbol,
  formatUnits,
  assetOptions,
  isOply,
  revealToken,
  selectedStake,
  addContact,
  selectContact,
} from './rooms.js'
import {
  auctionAsk, auctionCanBid, botAuctionBid, nextNoBidPrice, awaitingRoll,
  mortgageValue, redeemCost,
  boardFor,
  tileAtSlot,
  boardSlot,
  setsFor,
  groupSize,
  feeDue,
  PIECES as pieces,
  isAsset,
  botAction,
  legalActions,
  minBid,
  rent,
  rentSchedule,
  applyAction, buildThreshold, marketShares, marketCost, marketUnit, marketProceeds, poolCash,
  marketActions, marketQuote, marketSeats, MARKET_INTERVAL,
  sharesOf,
  splitShares,
  canIPO,
  ownedInSet,
  stakeCost,
  unstakeValue,
  totalStaked,
  sellValue,
  availableBank,
  createGame,
} from './engine.js'
import * as protocol from './protocol.js'
import { colors, coin, canvas } from './art.js'
import { createBoard } from './board.js'
import { icon as I } from './icons.js'
import { sound, enableAudio } from './audio.js'
import { selectBot } from './strategy.js'
import { marketBots } from './market-bots.js'
const tradeForBots = marketBots()
const $ = (s) => document.querySelector(s)
const html = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  )
const num = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 })
const money = (n) => `<span class="money"><b>◈</b> ${num(n)}</span>`
const short = (s) => (s ? s.slice(0, 8) + '…' + s.slice(-6) : '—')
const glyph = (id, size = 42) => {
  const c = canvas(120)
  coin(c, boardFor(view)[id], 60, 60, 50)
  return `<img width="${size}" height="${size}" alt="" src="${c.canvas.toDataURL()}">`
}
const btn = (action, label, icon, cls = '', etc = '') =>
  `<button class="${cls}" data-do="${action}" ${etc}>${icon ? I(icon, 18) : ''}${label}</button>`
const ctrl = (action, label, icon) =>
  btn(action, '', icon, 'square', `title="${label}" aria-label="${label}"`)
const row = (title, value) =>
  `<div class="pair"><span>${title}</span><strong>${value}</strong></div>`
const warn = (text) => `<div class="warning">${I('info', 18)}<span>${text}</span></div>`
const logo = `<img class="logo" src="${mark}" alt="">`
const favicon = document.createElement('link')
favicon.rel = 'icon'
favicon.href = mark
document.head.append(favicon)
import { castNames, lineup, bioPanel, portrait, refreshLineupPieces, character, tableBanter } from './cast.js'
let banter
const watchLimit = 24
let opponents = [],
  watch,
  botTask,
  board,
  session,
  view,
  lobby,
  previous,
  botTimer,
  toastTimer,
  repaintTimer,
  queued = Promise.resolve()
let page = '',
  tab = 'activity',
  moving = false,
  working = false,
  fast = false,
  mute = false
let piece = 0, playerCount = 4
let saveAvailable = false, checkingSave = 0, resuming = false
const pawnPictures = () => board?.avatars ?? portraits
let setupMode = 'solo',
  payment = 'practice',
  signal = '',
  keyname = 'You'
let speed = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1
const root = $('#root')
root.innerHTML = `
 <header><div class="nav">
  <div class="brand">${logo}<span>COINOPOLY</span></div>
  <div id="mode"></div><div class="grow"></div>
  ${homeFrame ? '<button id="screenMode" class="square" data-do="screen" aria-label="Request full screen" title="Request full screen">' + I('maximize', 18) + '</button>' : ''}
  ${offlineApp || homeFrame ? '<button id="offlineButton"  data-do="offline" aria-live="polite">Preparing…</button>' : ''}
  ${btn('help', '<span>How to play</span>', 'circle-help', 'quiet help', 'aria-label="How to play"')}
  ${window.cryptopolyEscrow?.oply ? btn('leaders', I('trophy', 18) + '<span>OPLY ranks</span>', '', 'oply-open', 'aria-label="OPLY leaderboard and transfers" title="View OPLY ranks, pending winnings and gifts"') : ''}
  <button id="hall-open" hidden data-do="hall" aria-label="Game lobby">${I('users-round',18)}<span>Lobby</span><em hidden></em></button>
  <span id="peerHome" hidden></span><span id="voiceLive" hidden></span><span id="volume">${ctrl('sound', 'Mute sound', 'volume-2')}</span>
  ${ctrl('settings', 'Game settings', 'settings-2')}
  ${btn('new', '<span>New game</span>', 'plus', 'new', 'aria-label="New game"')}
 </div></header>
 <div id="idle-ticker" hidden role="timer"></div>
 <div id="landing" role="main"></div>
 <main hidden>
  <section class="stage" aria-label="Coinopoly game board">
   <div id="board" aria-label="3D board. Select any space to inspect it."><div id="decision" aria-live="polite"></div></div>
   <div class="camera-tools">${btn('cameraReset', '<span>Reset view</span>', 'rotate-ccw', '', 'title="Reset view" aria-label="Reset view"')}<span>Drag to orbit · Scroll to zoom</span></div><div class="tools">${ctrl('camera', 'Toggle overhead view', 'move-3d')}${ctrl('tiles', 'Explore all spaces', 'layout-grid')}${btn('markets', '<span>Market caps</span>', 'chart-no-axes-column-increasing', 'market-open', 'title="Market caps" aria-label="Market caps"')}</div>
  </section>
  <section id="deskChat" class="panel" hidden aria-label="Table chat"></section>
  <aside>
   <section class="panel players"><div id="table-tools" hidden></div><div class="heading"><h2>Players</h2><span id="round"></span></div><div id="seats"></div><div id="bank"></div></section>
   <section class="panel feed"><div class="tabs"></div><div id="feed"></div></section>
   <div id="powerStatus" hidden></div><div id="receipt"></div>
  </aside>
 </main>
 <dialog aria-labelledby="heading"></dialog>
 <div id="toast" role="status"></div>
 <div id="loading">${logo} Opening Coinopoly…</div>
`
const desktop = matchMedia('(min-width: 941px)')
const chatDock = $('#deskChat')
let dockSession, dockMode
desktop.addEventListener('change', () => {
  if (!session || !view) return
  if (desktop.matches && page==='chat') closeDialog()
  if (tab==='chat') tab='activity'
  panels()
})
const idleTicker = $('#idle-ticker')
const dialog = $('dialog'),
  toastNode = $('#toast')
function toast(msg) {
  const el = toastNode
  el.textContent = String(msg)
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 4400)
}
function error(e) {
  console.warn(e)
  toast(e?.message || String(e))
}
// Unsolicited invitations in an embedded view must not take focus from the
// other account. Upgrade to a modal when the player chooses Join room.
function clearInvite() {
  if (!root.classList.contains('offer-visible')) return
  root.classList.remove('offer-visible')
  $('#landing').inert = false
  $('main').inert = false
  $('header').inert = false
  dialog.open = false
}
// Publish only a coarse activity from the active seat. Renew while the panel
// stays open. No text, prices, selected assets or counterparties leave the UI.
const activities = {
  trade:'trade', turnMarket:'market', turnStake:'stake', listings:'ipo',
  tile:'review', card:'review', profile:'portfolio', bank:'bank', markets:'market', tiles:'review',
}
let panelActivity='', announced
function announceActivity() {
  const s=session
  if (!s?.setActivity || s.local || view?.phase!=='end' || !mine() || s.state!==view ||
      !s.connected || s.paused || s.deadline || s.exitVotes?.some(Boolean)) {
    announced=undefined
    return
  }
  const kind=page ? panelActivity : ''
  const now=performance.now()
  const same=announced?.session===s && announced.state===view
  if (!kind && (!same || !announced.kind)) return
  if (same && announced.kind===kind && now-announced.at<5000) return
  if (s.setActivity(kind)) announced={session:s,state:view,kind,at:now}
}

function endChoices(p) {
  const options=turnOptions(p)
  const buttons=[
    options.trade && btn('turnTrade','Trade','arrow-left-right'),
    options.market.length>0 && btn('turnMarket',options.marketLabel,'hand-coins'),
    options.building.length>0 && btn('turnStake',options.buildLabel,'coins'),
    options.ipo && btn('readyIPOs',p.route?'ICO':'IPO','gavel'),
  ].filter(Boolean)
  return buttons.length ? '<div class="turn-choices" aria-label="Other moves this turn">'+buttons.join('')+'</div>' : ''
}

function chooseHolding(kind) {
  checkMove(session)
  if (!mine() || view.phase!=='end') return
  const p=view, board=boardFor(p), options=turnOptions(p)
  const entry=(id,action,text)=>btn(action,
    glyph(id,30)+'<strong>'+html(board[id].name)+'</strong><span>'+text+'</span>'+I('chevron-right',16),
    null,'tile-link turn-item',`data-id="${id}"`)
  if (kind==='turnStake') {
    const entries=options.building.map(({id,stake,unstake})=>{
      const cost=stake ? (p.tiles[id].level===4?'Hub':'Node')+' '+money(stakeCost(p,id)) : ''
      const refund=unstake ? 'Unstake '+money(unstakeValue(p,id)) : ''
      return entry(id,'turnBuild',[cost,refund].filter(Boolean).join('<br>'))
    }).join('')
    return modal(kind,'Manage stakes','<p>Choose a network to review its rent and stake costs.</p>'+entries)
  }
  const groups=[
    ['Buy from pool','buyMarket','marketLot',id=>(marketShares(p,id)-1)+' available · '+money(marketCost(p,id,1))+' for 1'],
    ['Sell to pool','sellMarket','cashoutLot',id=>sharesOf(p,id,p.actor)+' held · '+money(marketUnit(p,id))+' spot'],
    ['Buy from players','makeOffer','turnBid',id=>'Offer to '+name(p.tiles[id].owner)],
    ['Buy shares from players','buyShares','requestLot',id=>100-marketShares(p,id)-sharesOf(p,id,p.actor)+'% held by others'],
    ['Sell shares to players','sellShares','offerLot',id=>sharesOf(p,id,p.actor)+'% held'],
    ['Sell to the bank','sell','turnSale',id=>'Receive '+money(splitShares(p,id,sellValue(p,id))[p.actor])],
    ['Mortgage','mortgage','turnBank',id=>'Receive '+money(mortgageValue(p,id))],
    ['Redeem','redeem','turnBank',id=>'Pay '+money(redeemCost(p,id))],
  ]
  const entries=groups.map(([label,type,action,describe])=>{
    const rows=options.market.filter(a=>a.type===type)
    return rows.length ? '<div class="list-name">'+label+'</div>'+
      rows.map(({id})=>entry(id,action,describe(id))).join('') : ''
  }).join('')
  modal(kind,'Buy and sell','<p>Choose a property to review. '+(p.route?'Pool trades settle on confirmation. ':'')+'Other players must accept your offers.</p>'+entries)
}

function modal(name, title, body, activity = activities[name] || '') {
  if (page==='hall') hall?.dispose()
  clearInvite()
  const liveReview=!watch && (name==='profile' || name==='tile' || (name==='lot' && body.includes('id="poolSide"')))
  const restartBots=liveReview && page && !marketOpen()
  if (!liveReview) clearTimeout(botTimer)
  pauseWatch()
  page = name
  panelActivity = activity
  announceActivity()
  syncTurnClock()
  dialog.classList.toggle('room-panel', name === 'lobby' && body.includes('room-grid'))
  dialog.innerHTML = `<div class="modal-head"><h2 id="heading">${title}</h2>${ctrl('close', 'Close', 'x')}</div><div class="modal-body">${body}</div>`
  if (name==='lot') marketReviews.set($('#heading'),{s:session,state:view})
  if (!dialog.open && name === 'invite' && window !== window.top) {
    $('#landing').inert = true
    $('main').inert = true
    $('header').inert = true
    root.classList.add('offer-visible')
    dialog.open = true
  } else if (!dialog.open) dialog.showModal()
  else dialog.scrollTop = 0
  dialog.append(toastNode)
  if (restartBots) schedule()
}
function closeDialog() {
  if (oplyPending() || (page === 'lobby' && lobby?.busy) || (page==='hall' && hall?.stakeBusy?.())) {
    toast('Wait for the pending approval to finish.')
    return
  }
  if (page === 'lobby' && lobby?.stakeId && !lobby.room) {
    if(lobby.accepted[lobby.me] && lobby.connected && !lobby.connectionLost &&
       !window.confirm('Close this connection? You cannot rejoin after confirming. If the match starts, use the escrow backup. Otherwise claim your refund in Lobby after the timer ends.')) return
  } else if (page === 'lobby' && lobby?.funded && lobby.accepted[lobby.me]) {
    replace(lobby)
    settlement()
    return
  }
  closeLocalSetup()
  if (page === 'connect' || page === 'invite') cancelPending()
  if (page==='hall') hall?.dispose()
  clearInvite()
  if (dialog.open) dialog.close()
  page = ''
  announceActivity()
  syncTurnClock()
  root.append(toastNode)
  clearInterval(repaintTimer)
  if (lobby && !lobby.busy) {
    lobby.close()
    lobby = null
  }
  schedule()
}
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  closeDialog()
})
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    let r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      closeDialog()
  }
})

// In every view the front layer uses the very same assigned model as the
// board. The portrait belongs to the seat, independent of turn order.
function playerBadge(i, id, face, size) {
  const model = `<img class="player-piece" src="${pawnPictures()[id]}" alt="${pieces[id]}">`
  return `<span class="pilot${face ? ' paired' : ''}" style="--size:${size}px;--player:${colors[i]}" title="${pieces[id]}">${face}${model}</span>`
}
function avatar(i, size = 54) {
  const f = character(session, i)
  const face = f ? portrait(f, size) : seatIcon(session, i, !practiceOnly())
  return playerBadge(i, session.pieces?.[i] ?? i, face, size)
}
function castBadge(f, i) {
  const assigned = protocol.assignPieces(castNames().map((_, seat) => ({ piece: seat ? 0 : piece })))
  return playerBadge(i, assigned[i], portrait(f, 48), 48)
}
function name(i) {
  return html(view.players[i]?.name)
}
function mine() {
  return !watch && session && view.actor === session.me && !session.recovery && !session.finished
}
function statusLine(s) {
  if (s.local && watch) return 'Watch · AI via Home'
  if (s.local && opponents.includes(learnedBot)) return learnedBot.label
  if (s.local && opponents.some(bot => bot?.active)) return 'Solo · AI via Home'
  return s.local
    ? s.preset === 'ipo'
      ? s.state?.route ? 'Shares practice' : 'IPO practice'
      : 'Solo practice'
    : s.lan
      ? 'LAN practice'
      : s.earn
        ? powered(s) ? 'PoWeR Play' : 'Free OPLY'
        : s.funded
          ? TEST_NETWORK
            ? 'PsiDE test'
            : 'Live tokens'
          : 'WebRTC practice'
}
let savedIdle = 120, expiring = false, unread = false
const idleOptions = [75,90,120,180,300,600,0]
try {
  const pref = localStorage.getItem('cryptopoly-idle')
  if (pref !== null && idleOptions.includes(Number(pref))) savedIdle = Number(pref)
} catch { /* Storage is optional. */ }
function rememberIdle(value) {
  if (!idleOptions.includes(value)) throw Error('Choose an idle timeout.')
  savedIdle = value
  try { localStorage.setItem('cryptopoly-idle',String(value)) } catch {}
  return value
}
const idleLabel = n => !n ? 'Off' : n%60 ? n + ' seconds' : n/60+' minutes'
const idleSelect = (id='idleSeconds') => '<label>'+(id==='idleSeconds'?'Turn idle timeout':'Idle timeout for new games')+
  '<select id="'+id+'">'+idleOptions.map(n=>'<option value="'+n+'" '+(n===savedIdle?'selected':'')+'>'+idleLabel(n)+'</option>').join('')+'</select></label>'
function tableTools() {
  const s=session
  const available = s.state && !watch && !s.finished && !s.recovery && !s.deadline && view.phase!=='over' && (s.local || s.connected)
  const trading = available && !(mine() && awaitingRoll(view)) && (view.order || !view.maxRounds) && !s.paused && !view.players[s.me].out &&
    ((!s.local && s.sendDeal) || (mine() && ['roll','buy','end'].includes(view.phase) && view.managed<8))
  const request = s.pauseVotes?.some(Boolean) && !s.paused
  const pause = s.paused ? btn('clock-resume','Resume','play','primary') :
    request ? s.pauseVotes[s.me] ? btn('clock-cancel','Cancel request','x') :
      btn('clock-agree','Pause','pause','primary')+btn('clock-cancel','Keep playing','play') :
      btn('clock-pause', s.local ? 'Pause' : 'Request pause','pause')
  const node=$('#table-tools')
  node.hidden = !available
  node.innerHTML = !available ? '' :
    (request && !s.pauseVotes[s.me]?'<span class="pause-note">Pause requested</span>':'') +
    (trading && !request ? btn('trade','Trade','arrow-left-right') : '') +
    (request || s.social || desktop.matches ? '' : btn('chat','Chat'+(unread?' •':''),'users-round')) + pause
  tick()
}
const chatBadgeSize = 20
let offers = tableOffers({html,money,btn})
const strip = '<div class="my-portfolio"></div>'
const tray = '<div class="quote-tray" aria-live="polite"></div>'
const hints = btn('commands','<kbd>/</kbd>Commands',null,'quiet')
function refreshChat(s) {
  if (!s?.state || s !== session || watch) return
  const feed=$('#chat-log, #peerChat .chatlines, #feed .chatlines')
  if (feed && !feed.trackingBottom) {
    // Keep a bottom-pinned feed on the newest message when a quote opens,
    // the keyboard appears, or the window shrinks. Respect manual scrollback.
    let follow=true
    feed.addEventListener('scroll',()=>{
      follow=feed.scrollHeight-feed.clientHeight-feed.scrollTop<20
    },{passive:true})
    new ResizeObserver(()=>{ if (follow) feed.scrollTop=feed.scrollHeight }).observe(feed)
    feed.trackingBottom=true
  }
  for (const el of document.querySelectorAll('.my-portfolio')) {
    if (el.renderedState===s.state) continue
    const left=el.querySelector('.portfolio-assets')?.scrollLeft || 0
    el.innerHTML=portfolio(s.state,s.me,{money,html,glyph})
    el.renderedState=s.state
    if (left) el.querySelector('.portfolio-assets').scrollLeft=left
  }
  const htmlOffers=offers.render(s)
  for (const el of document.querySelectorAll('.quote-tray')) {
    const next=htmlOffers || (el.classList.contains('full')?'<p>No open offers.</p>':'')
    if (el.offerHTML!==next) {
      el.innerHTML=next
      el.offerHTML=next
    }
  }
}
function chatLine(m) {
  const bot = character(session,m.seat)
  const mode = !bot ? 'player' : m.online ? 'online' : 'offline'
  const source = bot ? '<small>'+(m.online?'AI reply':'Offline')+'</small>' : ''
  return '<p class="line-'+mode+'">'+avatar(m.seat,chatBadgeSize)+
    '<span><strong>'+name(m.seat)+'</strong>'+source+html(m.text)+'</span></p>'
}
function chatLog(append = false) {
  const record=$('#chat-log')
  if (!record || (page!=='chat' && !desktop.matches)) return
  const messages = session.messages
  const last = messages.at(-1)
  const follow = !append || last?.seat === session.me || record.scrollHeight-record.scrollTop-record.clientHeight < 20
  // Leave history in place while reading and announce only the new line.
  if (append && messages.length > 1 && record.childElementCount) {
    record.insertAdjacentHTML('beforeend',chatLine(last))
    while (record.childElementCount > messages.length) record.firstElementChild.remove()
  } else {
    record.innerHTML=messages.map(chatLine).join('') ||
      '<p>'+(session.local?'Say hello, ask about rent or challenge a rival to a deal. Mention a nickname to pick who replies.':'Messages stay at this table.')+'</p>'
  }
  if (follow) record.scrollTop=record.scrollHeight
}
const localChatNote='The local AI receives your message, the rival’s nickname and public board details for each reply.'
function replyControls() {
  if (banter?.enabled) {
    const note=banter.localAI?localChatNote:'A selected model may receive your message and the rival’s nickname and board position.'
    return btn('local-chat','Turn off AI replies',null,'quiet','title="'+note+'"')
  }
  return banter && localChatModel()
    ? '<details><summary>Local AI replies</summary><small>'+localChatNote+'</small>'+btn('enable-local-chat','Enable for this game',null,'quiet')+'</details>'
    : '<small>Offline replies</small>'
}
// Preserve the input, draft and voice connection across board and tab redraws.
function mountChat(s) {
  const show = desktop.matches && !watch && s.state && !s.finished && !s.recovery && (s.local || s.social)
  chatDock.hidden = !show
  if (!show) {
    chatDock.replaceChildren()
    dockSession = undefined
    return
  }
  const mode = s.social ? 'peer' : banter?.enabled ? 'ai' : 'local'
  if (dockSession===s && dockMode===mode) return refreshChat(s)
  dockSession=s
  dockMode=mode
  const focus=btn('chat','Table chat','messages-square','quiet')
  if (s.social) {
    chatDock.innerHTML=strip+'<div class="chat-side">'+focus+hints+'</div><div id="peerChat"></div>'
    s.social.mount($('#peerChat'))
    refreshChat(s)
    return
  }
  const note = replyControls()
  chatDock.innerHTML=`${strip}<div class="chat-side">${focus}${note}${hints}</div>
    <div class="chat-main"><div id="chat-log" role="log" aria-live="polite"></div>${tray}
    <div class="desk-entry"><input id="chat-text" aria-label="Message the table" autocomplete="off" maxlength="240" placeholder="${chatGuard.model?'AI checks text · /help':'Message the table or type /help'}">
    ${btn('chat-send','Send','send-horizontal','primary')}</div></div>`
  refreshChat(s)
  chatLog()
  $('#chat-text').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('[data-do="chat-send"]').click()}
  }
}
function openChat(){
  if (desktop.matches) {
    mountChat(session)
    chatDock.querySelector('input')?.focus()
    return
  }
  unread=false
  const disclosure = banter ? '<p class="clock-help">Replies are fictional game banter. '+
    (banter.localAI ? localChatNote : banter.enabled ? 'A model may receive your next message, the character’s nickname and board position.' :
      'Replies are generated on this device.')+'</p>'+replyControls() : ''
  modal('chat','Table chat',disclosure+'<small><span data-chat-status>'+html(chatGuard.status)+'</span> · No links or ads</small>'+strip+'<div id="chat-log" role="log" aria-live="polite"></div>'+tray+'<label>Message<input id="chat-text" placeholder="Message or type /help" maxlength="240" autocomplete="off"></label>'+
    btn('chat-send','Send','arrow-right','primary wide')+'<p>Sending a message on your turn resets the idle clock. Offers still expire in 30 seconds.</p>')
  refreshChat(session)
  chatLog()
  $('#chat-text').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('[data-do="chat-send"]').click()}}
  $('#chat-text').focus()
  tableTools()
}
// Only the acting browser can submit a timed action. Keep its countdown
// tied to the signed position, independent of redraws and remote messages.
const TURN_ACTION_MS = 7000
let turnClock
function syncTurnClock() {
  const s = session, state = view
  const rolling = state && awaitingRoll(state)
  if (!s || (!rolling && state?.phase !== 'end') || !mine() || s.finished || s.deadline || s.recovery) {
    turnClock = undefined
    return
  }
  const type = rolling ? 'roll' : 'end'
  const button = $('#decision [data-do="'+type+'"]')
  const now = performance.now()
  if (turnClock?.session !== s || turnClock.state !== state)
    turnClock = { session:s, state, left:TURN_ACTION_MS, since:null, sent:false }
  const clock = turnClock
  if (clock.sent) return
  if (clock.since !== null) clock.left = Math.max(0, clock.left - (now - clock.since))
  const typing = document.activeElement?.matches('#chat-text,.writechat input') && document.activeElement.value.trim()
  const hold = page || dialog.open || moving || working || s.busy || s.paused || (!rolling && typing) ||
    !button || button.disabled || !s.local && !s.connected ||
    state !== s.state || s.exitVotes?.some(Boolean) || s.pauseVotes?.some(Boolean) || oplyPending()
  clock.since = hold ? null : now
  if (button) {
    button.style.setProperty('--turn-left',clock.left/TURN_ACTION_MS)
    const rolls = rolling || rollsOnEnd(state)
    button.title = hold ? 'Automatic '+(rolls?'roll':'end')+' paused' :
      (rolls?'Rolls':'Ends')+' automatically in '+Math.ceil(clock.left/1000)+'s'
  }
  if (hold || clock.left > 0) return
  clock.sent = true
  play({type}).catch(e => {
    // Leave manual control available after a rejected or disconnected play.
    if (s===session && state===view) {
      button.title=button.textContent.trim()
      error(e)
    }
  })
}

// A click or keystroke restarts only the local roll clock. End turn retains
// its remaining time when the player closes a property card or offer editor.
function resetRollClock() {
  if (turnClock?.state !== view || !view || !awaitingRoll(view) || turnClock.sent) return
  turnClock.left=TURN_ACTION_MS
  turnClock.since=null
  syncTurnClock()
}
for (const event of ['pointerdown','keydown','input'])
  document.addEventListener(event,resetRollClock,true)

function tick() {
  announceActivity()
  syncTurnClock()
  const s=session
  if (!s || !view) return
  tickMarket()
  if (s.earn && !s.finished) updateOplyClocks(s)
  // The signed game can advance while the dice are still animating.
  // Pool orders never consume an AI turn or pause the dice timer.
  if ((!page || marketOpen() || ['card','chat','turnMarket'].includes(page)) &&
      (!watch || !document.hidden)) {
    tradeForBots(s,watch)?.catch(e=>{
      if (s === session && !s.finished && !s.paused) console.warn('Computer share order declined', e.message)
    })
  }
  const quoteClocks = document.querySelectorAll('[data-quote-clock]')
  if (quoteClocks.length) {
    const pending = offers.list(s)
    for (const clock of quoteClocks) {
      const q=pending.find(o=>o.number===Number(clock.dataset.quoteClock))
      if (!q) {
        if (clock.closest('#deal-editor')) {
          closeDialog()
          toast('That offer is no longer open.')
        }
        refreshChat(s)
        break
      }
      const text=(q.signed?s.offerRemaining():s.dealRemaining(q.key))+'s'
      if(clock.textContent!==text)clock.textContent=text
    }
  }
  if(view.auction?.live && view.phase==='auction'){
    idleTicker.hidden = true
    updateAuctionClock(s)
    return
  }
  const active=s.state && !s.finished && !s.deadline && !s.recovery && view.phase!=='over' && (s.local || s.connected)
  const pending=active && s.state.phase==='offer'
  const seconds=pending?s.offerRemaining():0
  for(const clock of document.querySelectorAll('[data-offer-clock]'))
    clock.textContent=pending?(s.paused?'Paused · ':'')+seconds+'s':''
  const remaining=s.idleRemaining?.()??0
  const show=active && !watch && !s.paused && !pending && !s.funded && !s.earn && s.idleSeconds && s.idleSeconds-remaining>=60 && (mine()||!s.local)
  const ticker=idleTicker
  const host=dialog.open?dialog:root
  if (ticker.parentElement!==host) host.append(ticker)
  ticker.hidden=!show
  const clockText=remaining ? Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0') : 'Time up'
  if(show) ticker.textContent=(mine()?'Your turn':view.players[view.actor].name+' idle')+' · '+clockText
  if(!active || s.paused || expiring || moving || working || s.busy || view!==s.state || s.exitVotes?.some(Boolean)) return
  const offerDue=pending && !seconds && (s.local || mine())
  const idleDue=!pending && show && !remaining && !s.funded && !s.earn && mine()
  if(!offerDue&&!idleDue)return
  expiring=true
  if(offerDue) botTask=undefined
  Promise.resolve(offerDue?s.expireOffer():s.expireTurn()).then(did=>{
    if(s!==session || !did)return
    if(['trade','tile','ipo','resign'].includes(page))closeDialog()
    toast(offerDue?'Offer expired · declined':'Idle timeout · play advanced')
  }).catch(error).finally(()=>{expiring=false;schedule()})
}
setInterval(tick,250)

function openDeal(counter=false,preset,to,quote) {
  if (mine() && awaitingRoll(view)) throw Error('Roll the dice before trading.')
  if(session.paused||moving||working||view.phase==='over')throw Error('Trading is unavailable right now.')
  const s=session, state=view
  const privateDeal = quote || (!counter && !s.local && (!mine() || !['roll','buy','end'].includes(view.phase)))
  if(!privateDeal && !mine()) throw Error('Wait for your turn.')
  if(counter && !quote && !state.offer) throw Error('No offer to counter.')
  const asking=!quote && state.offer?.type==='request'
  modal('trade',counter && !asking?'Counteroffer':'Trade',
    (!privateDeal && !counter && state.players.filter(p=>!p.out).length>1?
    btn('invite-offers','Ask the table for offers','users-round','wide')+
    '<p>Hear from each player in turn order, or build a direct offer below. Each offer lasts 30 seconds.</p>':'')+
    '<div id="deal-editor"></div>')
  $('#deal-editor').append(tradeEditor({
    state:quote?{...state,offer:quote.terms}:state, seat:s.me, to, counter, preset, name, html, money, glyph, BOARD:boardFor(state),
    onSend:async action=>{
      if(s!==session || s.state!==state)throw Error('This turn has changed.')
      if(quote) offers.pick(s,quote.number,true)
      if(privateDeal) s.sendDeal(packageOffer(action))
      else await play(action)
      if(page==='trade')closeDialog()
    }
  }))
  if(quote) {
    const timer=$('#deal-editor [data-offer-clock]')
    timer.removeAttribute('data-offer-clock')
    timer.dataset.quoteClock=quote.number
  }
  tick()
}
function offerCard(p, controls) {
  const BOARD=boardFor(p)
  const o=p.offer, request=o.type==='request'
  const [give,take,gCash,tCash,gShares,tShares]=legs(o)
  const side=(label,ids,cash,lots)=>'<section><strong>'+label+'</strong>'+
    (cash ? '<div>'+money(cash)+'</div>':'')+
    ids.map(id=>'<div>'+glyph(id,22)+html(BOARD[id].name)+(p.tiles[id].level?' · '+p.tiles[id].level+' staked':'')+'</div>').join('')+
    lots.map(l=>'<div>'+glyph(l.id,22)+html(BOARD[l.id].name)+' · '+l.shares+' shares</div>').join('')+'</section>'
  const who = i=> i===session.me && !watch ? 'You' : name(i)
  return '<section class="offer-card"><div class="deal-title"><strong>'+
    (request?name(o.from)+' invites an offer':'Trade with '+name(o.from===session.me?o.to:o.from))+'</strong><b data-offer-clock></b></div>'+
    (request?'': '<div class="deal-review">'+side(who(o.from)+(o.from===session.me?' give':' gives'),give,gCash,gShares)+side(who(o.to)+(o.to===session.me?' give':' gives'),take,tCash,tShares)+'</div>')+
    '<div class="actions">'+controls+'</div></section>'
}

function refreshSocial(s) {
  if (s !== session) return
  if (!s) paintWelcome()
  const user = s?.social
  const badge = $('#peerHome')
  const unavailable = practiceOnly() || (s?.lan && !s.finished)
  $('#hall-open').hidden = unavailable || !invites
  if ($('.oply-open')) $('.oply-open').hidden = unavailable
  if (unavailable) {
    badge.hidden = true
    badge.replaceChildren()
  } else if (invites) {
    const inGame = s && !s.local && !s.finished
    const active =
      inGame &&
      s.introduction &&
      s.connected &&
      s.introduction.accounts.some((name, i) => i !== s.me && !met.has(name))
    badge.hidden = inGame && !active
    if (active)
      badge.innerHTML = btn(
        'contact',
        '<span>Add contact</span>',
        'user-round-plus',
        'invite-open',
        'aria-label="Add contact"',
      )
    else if (!inGame)
      badge.innerHTML = btn(
        'mode-account',
        '<span>Invite</span>',
        'user-round-plus',
        'invite-open',
        `aria-label="Invite player" title="Invite a player as @${html(invites.account)}"`,
      )
  }
  const node = $('#voiceLive')
  node.hidden = !user?.talking
  node.innerHTML = user?.talking
    ? btn(
        'hangup',
        '',
        user.muted ? 'mic-off' : 'phone-off',
        'square',
        'title="Leave voice" aria-label="Leave voice"',
      )
    : ''
  const b = $('.tabs [data-do=chat]')
  if (b && s) {
    const pending=s.deals?.filter(q=>q.to===s.me).length || 0
    b.textContent = pending ? 'Chat · '+pending+' offer'+(pending===1?'':'s') : user?.unread ? 'Chat (' + user.unread + ')' : 'Chat'
  }
}
const satoshi = (message) =>
  `<div class="satoshi">${glyph(boardFor(view).find((t) => t.kind === 'event').id, 60)}<div><strong>Satoshi</strong><div>${message}</div></div></div>`
function panels() {
  powerStatus()
  const s = session,
    p = view,
    g = setsFor(p)[p.hotGroup]
  $('#mode').innerHTML =
    `<span class="light ${!s.local && !s.connected ? 'off' : ''}"></span>${statusLine(s)}${s.funded ? ' · ' + html(anteText(s, s.names.length)) + ' pot' : ''}`
  tableTools()
  mountChat(s)
  if(desktop.matches && tab==="chat") tab="activity"
  $('#round').innerHTML = p.phase==='order' ? 'Opening · round <b>1</b>' : `Round <b>${p.round}</b>${p.maxRounds?' / '+p.maxRounds:''}`
  $('#seats').innerHTML = p.players
    .map((person, i) => {
      const active = i === p.actor && !s.finished && p.phase !== 'over'
      const holdings = p.tiles.filter(t => t.shares ? t.shares[i]>0 : t.owner===i).length
      const rank = p.order?.length ? p.order.indexOf(i)+1 : 0
      const opening = p.phase==='order' ? p.openingRolls[i] : null
      const bot = opponents[i]
      const strategy = bot?.active ? bot.label : 'Built-in · offline'
      const isBot = s.local && (watch || i !== s.me)
      return `<button class="seat ${active ? 'active' : ''}" style="--player:${colors[i]}" data-do="profile" data-id="${i}" aria-label="${name(i)} portfolio · ${pieces[s.pieces?.[i] ?? i]}${isBot ? ' · ' + html(strategy) : ''}">
    ${avatar(i)}<div class="who"><div><span class="rank">${rank?rank+'.':opening?.length?'⚄ '+opening.at(-1):''}</span><strong>${name(i)}</strong>${isBot ? '<span class="bot">' + (bot?.active ? 'AI' : 'BOT') + '</span>' : !s.local && i === s.me ? '<span class="bot">YOU</span>' : ''}${person.locked ? I('lock-keyhole', 14) : ''}</div>
    ${person.out ? '<small class="retired">'+(person.out==='bankrupt'?'Bankrupt':'Resigned')+'</small>' : bot ? `<small class="model-name" title="${html(strategy)}">${html(strategy)}</small>` :
      `<small>${I('layers', 14)} ${holdings} ${holdings === 1 ? 'property' : 'properties'}</small>`}</div>
    <div class="amount">${money(person.balance)}${active ? '<small>' + (mine() ? 'Your turn' : watch ? 'Active' : 'Playing') + '</small>' : ''}</div>
    </button>`
    })
    .join('')
  $('#bank').innerHTML =
    `<button data-do="bank">${I('landmark', 18)}Bank<span class="grow"></span>${money(p.bank)}</button>`
  $('.tabs').classList.toggle('chat-enabled', !!s.social && !desktop.matches)
  $('.tabs').innerHTML = [
    ['activity', 'Activity', 'history'],
    ['holdings', 'Portfolio', 'wallet'],
    ...(s.social && !desktop.matches ? [['chat', 'Chat', 'messages-square']] : []),
  ]
    .map(([id, label, ic]) => btn(id, label, ic, tab === id ? 'chosen' : ''))
    .join('')
  const log = p.log
    .slice(1)
    .reverse()
    .map((t) => {
      let symbol = t.includes('rolled')
        ? 'dices'
        : t.includes('auction') || t.includes(' bid ') || t.includes('IPO') || t.includes('ICO')
          ? 'gavel'
          : t.includes('drew')
            ? 'sparkles'
            : t.includes('bought')
              ? 'shopping-cart'
              : t.includes('staked')
                ? 'coins'
                : t.includes('paid')
                  ? 'arrow-left-right'
                  : 'layers'
      return [symbol, html(t)]
    })
  let turns =
    p.phase === 'roll'
      ? mine()
        ? 'Your turn. Roll the dice!'
        : name(p.actor) + ' is up next.'
      : ''
  if (turns && !s.finished && !(s.local && !s.evidence?.sequence))
    log.unshift(['dices', turns, colors[p.actor]])
  if (p.round === 1)
    log.push([
      'flame',
      `<strong style="color:${g.color}">${g.name}</strong> earns 50% more rent this round.`,
      g.color,
    ])
  log.push(['rocket', `All ${p.players.length} players started at Block Reward.`, '#ae9aff'])
  const previousTop = tab==='holdings' && $('#feed .position-list') ? $('#feed').scrollTop : 0
  $('#feed').classList.toggle('chats', tab === 'chat')
  if (tab === 'chat' && s.social) {
    s.social.mount($('#feed'))
    if(!$('#feed .my-portfolio')) $('#feed').insertAdjacentHTML('afterbegin',strip)
    refreshChat(s)
  }
  else
    $('#feed').innerHTML =
      tab === 'activity'
        ? log
            .map(
              ([ic, t, col]) =>
                `<div class="log"><i style="--ink:${col || '#a79ed2'}">${I(ic, 16)}</i><span>${t}</span></div>`,
            )
            .join('')
        : holdings(s.me)
  if (tab === 'activity' && s.local && !s.evidence?.sequence)
    $('#feed').insertAdjacentHTML(
      'afterbegin',
      satoshi('Roll the dice. Hold '+buildThreshold(p)+'% of every active network in a color set to stake.'),
    )
  if (tab !== 'chat') $('#feed').scrollTop = previousTop
  refreshSocial(s)
  const st =
    s.room?.status === 'lobby'
      ? 'Awaiting ante'
      : s.deadline
        ? 'Response window'
        : s.finished
          ? (s.funded || s.earn) && !['settled', 'cancelled'].includes(s.room?.status)
            ? 'Exit signed'
            : 'Game settled'
          : !s.local && !s.connected
            ? 'Peer disconnected'
            : 'Signed state'
  $('#receipt').innerHTML =
    `<button data-do="proof">${I('shield-check', 19)}<span>${st}</span><code>#${String(s.evidence?.sequence || 0).padStart(3, '0')}</code>${I('chevron-right', 17)}</button>${btn('exit', 'Exit', 'log-out', 'exit')}`
}
function holdings(i) {
  const practice=session.local ? btn('tryIPO',view.route?'Try shares practice':'Try IPO practice','play','wide') : ''
  return portfolioList(view,i,{glyph,html,num,own:i===session.me,practice})
}
function developed(t, seat) {
  return boardFor(view).filter(
    (v) => v.group === t.group && view.tiles[v.id].owner === seat && !view.tiles[v.id].mortgaged && view.tiles[v.id].level > 0,
  ).length
}
function stakingPanel(t, d, can) {
  const BOARD=boardFor(view)
  const { id } = t,
    next = stakeCost(view, id, d.owner)
  const held = ownedInSet(view, id, d.owner)
  const missing = BOARD.filter((other) => other.group === t.group && !held.includes(other))
    .map((other) => other.name)
    .join(' and ')
  const hub = d.level === 5
  const upgraded = rentSchedule(view,id)[d.level+1]
  const tier = hub ? 'Validator hub' : d.level + ' / 4 nodes'
  const slots = [1, 2, 3, 4, 5]
    .map(
      (i) =>
        `<i class="${i <= d.level ? 'full' : ''} ${i === 5 ? 'hub' : ''}">${I(i === 5 ? 'building-2' : 'box', 15)}</i>`,
    )
    .join('')
  const required = buildThreshold(view)
  const detail = hub
    ? 'Maximum level · Four nodes converted to one hub.'
    : missing
      ? `<div class="stake-lock">${I('lock-keyhole', 16)}<div><b>Building locked · ${held.length}/${groupSize(view,id)} eligible</b><br>${session.me === d.owner ? 'You need' : 'The operator needs'} at least ${required}% of each unmortgaged network. Check ${missing}.</div></div>`
      : `${d.level === 4 ? 'Hub' : 'Next node'} raises rent to ${money(upgraded)} (+${money(upgraded-rent(view,id))})`
  const locked = sharesOf(view, id, d.owner) < required
  const verb = d.level === 4 ? 'Build hub' : 'Stake node'
  const controls =
    (can('stake') ? btn('stake', verb + ' ◈ ' + next, '', 'primary', `data-id="${id}"`) : '') +
    (can('unstake')
      ? btn('unstake', 'Unstake +◈ ' + unstakeValue(view, id), '', '', `data-id="${id}"`)
      : '')
  return `<section class="stakes">
 <div class="stake-head"><b>${tier}</b>${slots}</div>
 <div class="stake-income">${detail}</div>
 ${controls ? '<div class="stake-buttons">' + controls + '</div>' : ''}
 <small>${money(totalStaked(view, id))} staked · ${locked ? 'Hold at least '+required+'% to unstake.' : 'Unstaking returns 80% of each stake.'}${view.route?' Each stake adds '+money(t.price/10)+' to the pool permanently.':''}</small></section>`
}
function allocationBar(weights, available) {
  return `<div class="allocation">${weights.map((v, i) => (v ? `<span style="flex:${v};background:${colors[i]}"></span>` : '')).join('')}${available ? '<span class="market-swatch" style="flex:'+available+'"></span>' : ''}</div>`
}
function equityPanel(t, d, can) {
  const { id } = t,
    me = session.me
  if (!d.shares) {
    if (d.owner !== me || view.route) return ''
    const n = developed(t, me), size=groupSize(view,id)
    const info =
      n < size
        ? 'Operate the full set, redeem mortgages and build a node on each network.'
        : view.ipoUsed
          ? 'One IPO attempt per turn.'
          : can('ipo')
            ? 'Auction part of this network for credits.'
            : 'Open an IPO during your management phase.'
    return `<section class="equity"><div class="eq-title">${I('chart-pie', 17)}<b>Initial public offering</b><small>${n}/${size} built</small></div><small>${info}</small>
  ${can('ipo') ? btn('prepareIPO', 'Start IPO', 'gavel', 'wide', `data-id="${id}"`) : ''}</section>`
  }
  const gross=rent(view,id), payouts = splitShares(view, id, gross)
  const pooled=marketShares(view,id)
  const bank=gross-payouts.reduce((sum,n)=>sum+n,0)
  const pool=pooled ? `<div class="dividend pool-row"><strong><i class="market-swatch"></i>Pool · bank</strong><b>${pooled}</b>${money(bank)}</div>
 <div class="pool-info">
   <div><small>Spot per share</small><strong data-market-unit>${money(marketUnit(view,id))}</strong></div>
   <div><small>Pool reserve</small><strong data-market-reserve>${money(poolCash(view,id))}</strong></div>
 </div>
 ${d.mortgaged ? '<small>Redeem the mortgage to reopen the pool.</small>' :
   `<div class="trade-buttons pool-buttons">
    ${can('buyMarket') ? btn('marketLot','Buy from pool','','',`data-id="${id}"`) : ''}
    ${can('sellMarket') ? btn('cashoutLot','Sell to pool','','',`data-id="${id}"`) : ''}
   </div>`+
   (can('buyMarket') || can('sellMarket') ? '<small data-pool-clock></small>' : '')+
   (watch || marketUnavailable(session) ? '' :
    pooled===1 ? '<small>The last share stays in the pool.</small>' :
    !can('buyMarket') ? '<small>Not enough unreserved credits for one share.</small>' : '')}` : ''
  return `<section class="equity"><div class="eq-title">${I('chart-pie', 17)}<b>100 shares issued</b><small>1% per share</small></div>
 ${pooled ? row('IPO · 80 shares','◈ '+num(d.ipoPrice)+' · ◈ '+num(d.ipoPrice/80)+'/sh') :
   lastPrice(view,id) != null ? row('Last trade per share', '◈ ' + priceText(lastPrice(view,id))) : ''}
 ${allocationBar(d.shares,pooled)}
 <div class="dividend labels"><span>Holder</span><span>Shares</span><span>Rent split</span></div>
 ${d.shares.map((q, i) => (q ? `<div class="dividend"><strong><i style="background:${colors[i]}"></i>${name(i)}</strong><b>${q}</b>${money(payouts[i])}</div>` : '')).join('')}
 ${pool}
 <div class="trade-buttons">
 ${can('buyShares') ? btn('requestLot', pooled?'Buy from player':'Buy shares', '', '', `data-id="${id}"`) : ''}
 ${can('sellShares') ? btn('offerLot', pooled?'Sell to player':'Sell shares', '', '', `data-id="${id}"`) : ''}
 </div>
 ${pooled && can('ipo') ? btn('prepareIPO','ICO · Auction your shares','gavel','wide',`data-id="${id}"`) +
    '<small>Set an opening bid and compare it with a sale to the pool.</small>' :
    pooled && d.owner===me && view.ipoUsed ? '<small>One ICO per turn. You can open another next turn.</small>' : ''}
 </section>`
}

// A live draft follows the latest signed position, even if the board is
// still showing an earlier roll. Only an explicit Send can sign its price.
const marketTickets=new WeakMap(), marketReviews=new WeakMap()
function marketOpen() {
  return !watch && dialog.open && (page==='tile' || page==='profile' || (page==='lot' && !!$('#poolSide')))
}
function marketUnavailable(s) {
  return !s || s!==session || watch || s.paused || s.finished || s.recovery || s.deadline ||
    s.exitVotes?.some(Boolean) || (!s.local && s.connected===false) ||
    s.state?.phase==='over' || s.state?.players[s.me]?.out || oplyPending()
}
function tradeWait(s,q) {
  if (!s?.state?.route || !s.marketRemaining) return 0
  const action=q && !q.signed ? {...q.terms,type:'settleTrade'} : {type:'accept'}
  return Math.ceil(Math.max(0,...marketSeats(s.state,action).map(seat=>s.marketRemaining(seat)))/1000)
}
// The protocol rechecks both seats. Keep accept buttons in sync even
// when the other party traded after this offer arrived.
const waitingButtons=new WeakMap()
function tickDeals(s) {
  if (!s?.state?.route || !s.marketRemaining) return
  const controls=document.querySelectorAll('#decision [data-do=accept],.chat-quote [data-do=deal-yes]')
  if (!controls.length) return
  const current=offers.list(s)
  for (const el of controls) {
    const q=current.find(o=>o.number===Number(el.dataset.id))
    const wait=tradeWait(s,q), saved=waitingButtons.get(el)
    if (wait && (saved || !el.disabled)) {
      if (!saved) waitingButtons.set(el,Array.from(el.childNodes))
      el.disabled=true
      const text=(el.dataset.do==='accept'?'Accept ':'Yes ')+wait+'s'
      if (el.textContent!==text) el.textContent=text
    } else if (!wait && saved) {
      el.replaceChildren(...saved)
      el.disabled=false
      waitingButtons.delete(el)
    }
  }
}
function tickMarket() {
  tickDeals(session)
  if (!marketOpen()) return
  const draft=marketTickets.get($('#poolSide'))
  if (draft) draft.tick()
  const note=$('[data-pool-clock]')
  if (note) {
    const wait=Math.ceil((session.marketRemaining?.()??0)/1000)
    const text=wait ? 'Next trade in '+wait+'s · You can edit a quote now.' : 'Trade on any turn · Five seconds between trades.'
    if (note.textContent!==text) note.textContent=text
  }
}
function refreshMarketDialog(s=session) {
  if (s!==session || !marketOpen()) return false
  const draft=marketTickets.get($('#poolSide'))
  if (draft) { draft.tick(); return true }
  const info=marketReviews.get($('#heading'))
  if (!info || info.s!==s) return false
  if (view!==s.state || view===info.state) return true
  const scroll=dialog.scrollTop, inside=$('dialog .modal-body').scrollTop
  const buyer=$('#buyer')?.value, ask=$('#ask')?.value
  const focus=document.activeElement
  const action=focus?.dataset.do, key=focus?.id, id=focus?.dataset.id
  if (page==='tile') tilePage(info.id,info.activity)
  else if (page==='profile') void command('profile',info.id)
  if (buyer && $('#buyer') && Array.from($('#buyer').options).some(o=>o.value===buyer)) {
    $('#buyer').value=buyer
    if (ask!=null && $('#ask')) $('#ask').value=ask
  }
  const next=Array.from(dialog.querySelectorAll('button,input,select')).find(el=>
    (key && key===el.id) || (action && action===el.dataset.do && id===el.dataset.id))
  next?.focus({preventScroll:true})
  dialog.scrollTop=scroll
  $('dialog .modal-body').scrollTop=inside
  return true
}
function buyMarketForm(id,initialShares) { marketForm(id,'buyMarket',initialShares) }
function marketForm(id,type,initialShares) {
  const s=session, me=s.me
  if (marketUnavailable(s) || !marketActions(s.state,me).some(a=>a.id===id && a.type===type))
    throw Error('This pool trade is unavailable. Check your unreserved balance and shares.')
  const t=boardFor(s.state)[id]
  modal('lot','Trade shares',
    `<div class="feature">${glyph(id,48)}<div><h3>${html(t.name)}</h3><span id="poolPosition"></span></div></div>
    <div class="pool-stepper">
      ${btn('orderSell','<b aria-hidden="true">−</b> Sell','','pool-sell','type="button" aria-label="Sell" title="Subtract one share"')}
      <label><span id="poolSide"></span><input id="quantity" type="number" inputmode="numeric" min="0" step="1" required></label>
      ${btn('orderBuy','Buy <b aria-hidden="true">+</b>','','pool-buy','type="button" aria-label="Buy" title="Add one share"')}
    </div>
    <div class="market-size"><input type="range" aria-label="Share quantity" id="lotSlider" min="0" step="1">
      <button type="button" id="marketMax"></button></div>
    <small class="pool-explain">Buy adds one share. Sell subtracts one. Send confirms the trade. Wait five seconds between fills.</small>
    <div class="lot-output market-output" aria-live="polite" id="lotOutput"></div>
    <div id="poolUpdate" role="status" hidden></div>
    ${btn(type,'Send','','primary wide',`data-id="${id}" disabled`)}
    <small class="pool-explain" id="poolRule"></small>
    ${btn('tile','Back to '+html(t.name),'chevron-left','wide quiet',`data-id="${id}"`)}`, 'market')
  const qty=$('#quantity'), slider=$('#lotSlider'), output=$('#lotOutput')
  const submit=dialog.querySelector('[data-do="'+type+'"]'), side=$('#poolSide')
  const add=$('[data-do=orderBuy]'), subtract=$('[data-do=orderSell]'), maxButton=$('#marketMax')
  const message=$('#poolUpdate')
  let latest, buyMax, sellMax, limit, shown, reviewed, sending=false
  function tick() {
    if (!submit.isConnected || session!==s) return
    if (latest!==s.state) return quote()
    const seconds=Math.ceil((s.marketRemaining?.()??0)/1000)
    const unavailable=marketUnavailable(s)
    const pending=sending || s.marketPending
    const changed=shown && shown.amount!==reviewed
    const label=pending ? 'Confirming trade…' : unavailable ? 'Trading unavailable' :
      seconds>0 ? 'Trade in '+seconds+'s' : !shown ? 'Send' :
      changed ? 'Review new total · ◈ '+num(shown.amount) :
      'Send · '+(type==='buyMarket'?'Buy':'Sell')+' '+shown.shares+' · ◈ '+num(shown.amount)
    submit.disabled=!!(unavailable || pending || !shown || seconds>0)
    if (label!==submit.textContent) submit.textContent=label
  }
  // Direction follows the sign of the net draft. The numeric field and
  // slider keep a whole positive lot size for keyboard and command entry.
  function quote(edited=false) {
    if (!submit.isConnected || session!==s) return
    const p=latest=s.state, buy=type==='buyMarket'
    const held=sharesOf(p,id,me), reserve=marketShares(p,id), spot=marketUnit(p,id)
    const moves=marketActions(p,me).filter(a=>a.id===id)
    buyMax=moves.some(a=>a.type==='buyMarket') ? reserve-1 : 0
    sellMax=moves.some(a=>a.type==='sellMarket') ? Math.min(held,99-reserve) : 0
    const max=buy ? buyMax : sellMax
    limit=max
    while (limit>0 && !marketQuote(p,me,type,id,limit)) limit--
    const shares=qty.valueAsNumber, net=buy ? shares : -shares
    if (edited) reviewed=undefined
    shown=null
    submit.dataset.do=type
    message.hidden=true
    qty.max=slider.max=max
    maxButton.textContent='Max '+limit
    maxButton.disabled=!limit
    $('#poolPosition').textContent=held+'% held · '+reserve+' shares and ◈ '+num(poolCash(p,id))+' in the pool'
    side.textContent=(buy?'Buy':'Sell')+' · '+(shares===1?'share':'shares')
    $('#poolRule').textContent=buy
      ? 'Buying raises the price. The pool keeps at least one share. Total cost rounds up.'
      : 'Selling lowers the price. At least one share must stay with a player. Proceeds round down.'
    const valid=Number.isSafeInteger(shares) && shares>=0
    add.disabled=!valid || net>=buyMax
    subtract.disabled=!valid || net<=-sellMax
    if (valid) slider.value=shares
    function invalid(text) { output.textContent=text; tick() }
    if (!max && shares) return invalid('This side is unavailable. Cash or shares may be reserved.')
    if (!qty.validity.valid || !valid) return invalid('Choose 1–'+max+' whole shares.')
    if (!shares) return invalid('No shares selected. Choose Buy or Sell.')
    const action=marketQuote(p,me,type,id,shares)
    const cost=buy ? marketCost(p,id,shares) : marketProceeds(p,id,shares)
    if (!cost) return invalid(buy?'This quantity is unavailable.':'Try a larger lot to receive at least one credit.')
    if (buy && cost>p.players[me].balance) {
      output.innerHTML=row('Total cost',money(cost))+row('Short by',money(cost-p.players[me].balance))
      return tick()
    }
    if (!action) return invalid('Your bid or an open offer reserves some cash or shares. Try a smaller lot.')
    // Preview the earliest legal fill, even when the local timer is running.
    let projected
    try { projected=applyAction(p,{...action,seat:me,at:(p.marketClock?.[me]||0)+MARKET_INTERVAL}) }
    catch { return invalid('This quantity is unavailable. Choose another amount.') }
    const next=marketUnit(projected,id), impact=(next/spot-1)*100
    const after=sharesOf(projected,id,me), threshold=buildThreshold(p)
    const warning=held>=threshold && after<threshold
      ? warn('Below '+threshold+' shares, you lose the ability to build across this color set.') : ''
    output.innerHTML=
      row('Your shares',held+' → '+after)+
      row('Spot price','◈ '+num(spot)+' → '+num(next))+
      row('Price impact',(impact>0?'+':'')+num(impact)+'%')+
      row('Average per share',money(cost/shares))+
      row(buy?'You pay':'You receive',money(cost))+
      row('Your cash after trade',money(projected.players[me].balance))+
      row('Your rent per visit',money(splitShares(projected,id,rent(projected,id))[me]))+warning
    if (reviewed===undefined) reviewed=cost
    if (reviewed!==cost) {
      message.textContent='Total changed from ◈ '+num(reviewed)+' to ◈ '+num(cost)+'. Review before sending.'
      message.hidden=false
    }
    shown=action
    tick()
  }
  function step(event,delta) {
    event.stopPropagation()
    if (!Number.isSafeInteger(qty.valueAsNumber) || qty.valueAsNumber<0) return
    const next=(type==='buyMarket'?1:-1)*qty.valueAsNumber+delta
    if (delta>0 ? next>buyMax : next< -sellMax) return
    if (next) type=next>0?'buyMarket':'sellMarket'
    qty.value=Math.abs(next)
    quote(true)
  }
  async function send() {
    if (sending || submit.disabled || !shown || !submit.isConnected || session!==s) return
    const accepted=shown
    const pendingReview=accepted.amount!==reviewed
    if (latest!==s.state || accepted.shares!==qty.valueAsNumber) { quote(); return }
    if (pendingReview) { reviewed=accepted.amount; quote(); return }
    tick()
    if (submit.disabled) return
    sending=true
    tick()
    try {
      await s.tradeMarket(accepted)
      if (s===session && submit.isConnected) {
        tab='holdings'
        closeDialog()
      }
    } finally {
      sending=false
      if (submit.isConnected && s===session) quote()
    }
  }
  add.onclick=e=>step(e,1)
  subtract.onclick=e=>step(e,-1)
  maxButton.onclick=()=>{qty.value=limit;quote(true)}
  slider.oninput=()=>{qty.value=slider.value;quote(true)}
  qty.oninput=()=>quote(true)
  qty.value=initialShares??1
  marketTickets.set(side,{send,tick})
  quote()
}
// Modern auctions transfer existing shares directly. The original wire
// action is retained so signed IPOs on older boards can still be replayed.
function icoForm(id, initial) {
  const s=session, p=view, me=s.me, t=boardFor(p)[id]
  checkMove(s)
  if (!mine() || !canIPO(p,id,me)) throw Error('This network is not available for an ICO.')
  const held=sharesOf(p,id,me)
  const bidders=p.players.flatMap((seat,i)=>i===me||seat.out||!seat.balance ? [] : [i])
  const maxBid=Math.max(0,...bidders.map(i=>p.players[i].balance))
  if (!maxBid) throw Error('Other players have no credits to bid.')
  modal('lot','ICO · Auction shares',
    `<div class="feature">${glyph(id,48)}<div><h3>${html(t.name)}</h3><span>${held} held · ◈ ${num(marketUnit(p,id))} spot</span></div></div>
     <div class="fields"><label>Shares · max ${held}<input id="quantity" type="number" min="1" max="${held}" step="1" required></label>
     <label>Opening bid for lot<input id="lotPrice" type="number" min="1" max="${maxBid}" step="1" required></label></div>
     <input type="range" aria-label="Shares to auction" id="lotSlider" min="1" max="${held}" step="1">
     <div class="lot-output market-output" id="lotOutput" aria-live="polite"></div>
     <small class="pool-explain">Your shares go to the highest bidder. The pool stays unchanged. If nobody bids, you keep the shares. One ICO per turn.</small>
     ${btn('ipo','Open ICO','gavel','primary wide',`data-id="${id}" disabled`)}
     ${btn('tile','Back to '+html(t.name),'chevron-left','wide quiet',`data-id="${id}"`)}`, 'ipo')
  const qty=$('#quantity'), slider=$('#lotSlider'), price=$('#lotPrice')
  const output=$('#lotOutput'), submit=dialog.querySelector('[data-do=ipo]')
  let manual=initial?.price!=null
  function update() {
    submit.disabled=true
    const shares=qty.valueAsNumber
    if (!qty.validity.valid || !Number.isSafeInteger(shares)) {
      output.textContent='Choose 1–'+held+' whole shares.'
      return
    }
    slider.value=shares
    const pool=marketProceeds(p,id,shares)
    if (!manual) price.value=Math.min(maxBid,pool+1)
    const amount=price.valueAsNumber
    if (!price.validity.valid || !Number.isSafeInteger(amount)) {
      output.textContent='Choose an opening bid of ◈ 1–'+num(maxBid)+' that another player can afford.'
      return
    }
    const retained=held-shares, threshold=buildThreshold(p)
    const buyers=bidders.filter(i=>p.players[i].balance>=amount)
    const control=buyers.filter(i=>sharesOf(p,id,i)+shares>=threshold)
    const operator=retained===0 ? 'Largest holder' : !control.length ? 'You' :
      control.length===buyers.length ? 'Winning bidder' : 'Depends on winner'
    const warning=held>=threshold && retained<threshold ?
      warn('Below '+threshold+' shares, you cannot build across this color set.') : ''
    output.innerHTML=
      row('Sell to pool now',pool?money(pool):'No quote for this lot')+
      row('ICO opening bid',money(amount))+
      (pool?row('Difference vs pool','◈ '+(amount>pool?'+':'')+num(amount-pool)):'')+
      row('Opening price per share',money(amount/shares))+
      row('Your shares if sold',held+' → '+retained)+
      row('Operator if sold',operator)+warning
    submit.disabled=false
  }
  qty.oninput=update
  slider.oninput=()=>{qty.value=slider.value; update()}
  price.oninput=()=>{manual=true; update()}
  qty.value=initial?.shares??Math.min(held,25)
  if (manual) price.value=initial.price
  update()
}
function lotForm(id, action, initial) {
  if (mine() && awaitingRoll(view)) throw Error('Roll the dice before trading.')
  if (view.route && action==='ipo') return icoForm(id,initial)
  const t = boardFor(view)[id],
    me = session.me,
    ipo = action === 'ipo',
    buy = action === 'buyShares'
  const privateDeal = initial && !ipo && !session.local && session.sendDeal
  const moves = legalActions(privateDeal?{...view,actor:me,phase:'end',managed:0}:view).filter((a) => a.id === id && a.type === action)
  if ((!mine() && !privateDeal) || !moves.length) throw Error('This action is unavailable.')
  const selection = ipo
    ? ''
    : `<label>${buy ? 'Seller' : 'Buyer'}<select id="counterparty">${moves.map((a) => `<option value="${a.to}">${name(a.to)} · ${sharesOf(view, id, a.to)} shares · ◈ ${view.players[a.to].balance}</option>`).join('')}</select></label>`
  modal(
    'lot',
    ipo ? 'Initial public offering' : buy ? 'Buy shares' : 'Sell shares',
    `<div class="feature">${glyph(id, 56)}<div><h3>${t.name}</h3><span>${setsFor(view)[t.group].name} · ◈ ${rent(view, id)} rent</span></div></div>
 ${selection}
 <div class="fields"><label>Shares (1% each)<input id="quantity" type="number" min="1" step="1"></label><label>${ipo ? 'Opening bid' : 'Offer price'} for lot<input min="1" type="number" id="lotPrice" step="1"></label></div>
 <input type="range" aria-label="Share percentage" id="lotSlider" min="1" step="1">
 <div class="lot-output" id="lotOutput"></div>
 <p>${view.route ? 'The other player must accept. Payment and ownership change together. Holding 80 or more shares gives control. You need 80 shares in every active network in the set to build.' : (ipo ? 'You keep the proceeds and remain the operator. A winning bid locks construction across this color until you buy back all shares. If nobody bids, no shares are issued.' : 'The other player must accept. Payment and ownership change together. You need 100% of the entire set to build.')+' Only a 100% holder can unstake or sell the entire network.'}</p>
 ${btn(action, ipo ? 'Open auction' : buy ? 'Send buy offer' : 'Send sale offer', ipo ? 'gavel' : 'arrow-left-right', 'primary wide', `data-id="${id}"`)}
 ${btn('tile', 'Back to ' + t.name, 'chevron-left', 'wide quiet', `data-id="${id}"`)}`,
    ipo ? 'ipo' : 'market',
  )
  const counter = $('#counterparty'),
    qty = $('#quantity'),
    slider = $('#lotSlider'),
    price = $('#lotPrice')
  const submit = $('dialog [data-do="' + action + '"]')
  if (privateDeal) submit.dataset.deal='1'
  let manual = false
  function update(reset = false) {
    const other = ipo ? -1 : Number(counter.value)
    const seller = buy ? other : me
    const buyer = buy ? me : other
    const max = ipo ? 99 : sharesOf(view, id, seller)
    const limit = ipo ? view.players.length * 1000 : view.players[buyer].balance
    if (reset) {
      qty.value = Math.min(25, max)
      manual = false
    }
    slider.max = qty.max = max
    price.max = limit
    const number = Number(qty.value)
    slider.value = number
    if (!manual)
      price.value = Math.max(1, Math.min(limit, Math.ceil((sellValue(view, id) * number) / 100)))
    const ok = qty.value && price.value && qty.validity.valid && price.validity.valid
    submit.disabled = !ok
    if (!ok) {
      $('#lotOutput').textContent =
        `Choose 1–${max} whole shares and a total price of ◈ 1–${limit}.`
      return
    }
    const amount = Number(price.value)
    const after = sharesOf(view, id, me) + (buy ? number : -number)
    const intro = ipo
      ? 'Opening bid for ' + number + '%'
      : (buy ? 'You pay for ' : 'You receive for ') + number + '%'
    $('#lotOutput').innerHTML =
      row(intro, money(amount)) +
      row('Your ownership after sale', after + '%') +
      `<div class="allocation"><span style="flex:${after};background:${colors[me]}"></span><span style="flex:${100 - after};background:#514d76"></span></div>` +
      row('Your approximate rent share', money(Math.round((rent(view, id) * after) / 100))) +
      (!buy && view.route && sharesOf(view,id,me)>=80 && after<80 ? warn('Below 80 shares, you cannot build across this color set.') : '')
  }
  if (counter) counter.onchange = () => update(true)
  slider.oninput = () => {
    qty.value = slider.value
    update()
  }
  qty.oninput = () => update()
  price.oninput = () => {
    manual = true
    update()
  }
  if (initial?.to!=null && counter) {
    if (!moves.some(a=>a.to===initial.to)) {closeDialog();throw Error('That player cannot trade this lot.')}
    counter.value=initial.to
  }
  update(true)
  if (initial?.shares) { qty.value=initial.shares; update() }
  if (initial?.price) { price.value=initial.price; price.oninput() }
}

function tileButton(t, txt, slot) {
  const number=slot===undefined?'':'<small>#'+slot+'</small>'
  return `<button class="tile-link" data-do="tile" data-id="${t.id}">${number}${glyph(t.id, 32)} <strong>${t.name}</strong>${t.kind === 'property' ? `<i class="set-dot" style="background:${setsFor(view)[t.group].color}"></i>` : ''}<span>${txt}</span>${I('chevron-right', 16)}</button>`
}
// Auction prices are bound to what was actually displayed on the button.
// A stale click cannot bid the next increment after another player wins a race.
let closingLot, bidTimer, scheduledLot
function updateAuctionClock(s) {
  const state=view
  if (state!==s.state || !state.auction?.live || s.finished || s.recovery || s.deadline) return
  const seconds=s.auctionRemaining()
  const clock=$('[data-auction-clock]')
  const watchingPaused=watch && !watch.moves
  if(clock) {
    clock.textContent = s.paused || watchingPaused ? 'Paused' : seconds ? seconds+'s' : 'Closing'
    clock.classList.toggle('urgent',seconds<=2)
  }
  const bar=$('.auction-time')
  if(bar)bar.style.setProperty('--left',Math.max(0,seconds)/7)
  const button=$('[data-do="raise"]')
  if(button) button.disabled=!!(s.bidPending || s.busy || s.paused || !seconds)
  if (s.paused || watchingPaused || s.busy || closingLot || moving || working || s.exitVotes?.some(Boolean)) return
  if (!seconds && (s.local || s.me===state.actor)) {
    closingLot=state
    Promise.resolve(s.closeAuction()).catch(error).finally(()=>{closingLot=undefined})
  }
}
function scheduleBidding(s,state) {
  if(!s.local || !state.auction?.live || s.finished || s.paused || (watch && !watch.moves)) return
  if (scheduledLot===state) return
  clearTimeout(bidTimer)
  scheduledLot=state
  const seats=state.order.filter(i=>(watch||i!==s.me)&&auctionCanBid(state,i)&&botAuctionBid(state,i))
  if(!seats.length) return
  // Rotate equal bidders to avoid handing every tied price to seat zero.
  const price=auctionAsk(state)
  const bidder=seats[(state.auction.bidder+1+state.round)%seats.length]
  bidTimer=setTimeout(async()=>{
    scheduledLot=undefined
    if(s!==session || state!==s.state || s.paused || s.finished || (watch && !watch.moves) || !s.auctionRemaining())return
    try {
      if (!await s.raise(bidder,price) && state===s.state) scheduleBidding(s,state)
    }catch(e){if(s===session)error(e)}
  }, fast ? 420 : 1050 + (bidder*157)%450)
}
function liveLot(s,p,watchActions) {
  const BOARD=boardFor(p)
  const a=p.auction, price=auctionAsk(p)
  const canRaise=!watch && auctionCanBid(p,s.me)
  const next=nextNoBidPrice(p)
  const lead=a.bidder<0 ? (a.kind==='asset' && a.price<BOARD[a.id].price/2 ? 'Price dropped to '+money(price) : 'No bids yet') :
    '<span class="leader">'+name(a.bidder)+'</span> leads at '+money(a.bid)
  const clockHint=next ? 'No bid → ◈ '+num(next) : a.bidder<0 ? 'Closes without a bid' : '7 seconds after the last bid'
  const caption=a.bidder===s.me?'You have the high bid':a.seller===s.me?(p.route?'Your ICO':'Your share lot'):
    p.players[s.me].out?'Watching':'Insufficient balance'
  const choice=watch ? watchActions : canRaise ?
    btn('raise','Raise hand · ◈ '+num(price),'gavel','primary',`data-id="${price}"${s.bidPending?' disabled':''}`) :
    '<strong class="bid-status">'+caption+'</strong>'
  return `<div class="auction-time"></div><footer class="auction-floor"><div class="bid-info"><b>${lead}</b><span>${clockHint}</span></div><div class="actions">${choice}</div><b role="timer" data-auction-clock>7s</b></footer>`
}
function assetRate(terms) {
  return terms.pool && terms.actual ? terms.actual+'× roll' : money(terms.actual)
}
const rateStat=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`
function setMembers(p,t,terms,interactive) {
  const items=terms.members.map(other=>{
    const item=p.tiles[other.id]
    const marked=other.id===t.id
    const active=terms.active.includes(other)
    const label=other.kind==='property'?other.symbol:other.name
    const held=item.mortgaged?'Mortgaged':item.owner<0?'Available':item.owner===session.me&&!watch?'You':name(item.owner)
    const css=[marked?'selected':'',active?'set-active':''].join(' ')
    if(interactive) return btn('tile',glyph(other.id,24)+'<strong>'+html(label)+'</strong><small>'+held+'</small>','',css,
      `data-id="${other.id}" title="${html(other.name)} · ${held}"${marked?' aria-current="true"':''}`)
    return `<span class="${css}" title="${html(other.name)} · ${held}">${html(label)}</span>`
  })
  return `<div class="set-members ${interactive?'related':''}" aria-label="Connected properties">${items.join('')}</div>`
}
function decisionCard(p,actions,status) {
  const BOARD=boardFor(p), GROUPS=setsFor(p)
  const a=p.auction, purchase=p.phase==='buy'
  const t=BOARD[purchase?p.players[p.actor].position:a.id], group=GROUPS[t.group]
  const ipo=!purchase && a.kind==='ipo'
  const ico=ipo && p.route
  const bidder=!purchase && a.live && !watch?session.me:p.actor
  const terms=assetTerms(p,t.id,ipo?undefined:bidder)
  const kind=group?'rent':'fee'
  const networkIPO=p.route && group && !ipo
  const label=ipo||networkIPO?'Network rent':purchase?'Your '+kind:!watch&&bidder===session.me?(group?'Rent if won':'Fee if won'):'Bidder’s '+kind
  const left=p.players[bidder].balance-t.price
  const price=purchase ? rateStat(left<0?'Short by':'Cash left',money(Math.abs(left))) :
    rateStat(a.live?'Asking price':a.bidder<0?'Opening bid':'Next bid',money(minBid(p)))
  const title=networkIPO?(purchase?'IPO · Buy 80 shares':'IPO auction · 80 shares'):purchase?'Available to buy':ico?`ICO · ${a.shares} of 100 shares`:ipo?`IPO · ${a.shares}% share lot`:'Property auction'
  const set=group?group.name:terms.pool?'Mining pools':'1–4 exchanges'
  const hot=terms.hot?'<span class="rate-boost">Base ◈ '+t.rent+' · +50%</span>':''
  const lot=networkIPO
    ? `<p class="lot-details ipo-split"><b>80 shares to buyer · 20 to pool</b> · ${money((purchase?t.price:minBid(p))/80)}/share${purchase?'':' at ask'}</p>`
    : ico?`<p class="lot-details"><b>${name(a.seller)}</b> · ${a.shares}% of rent · ◈ ${num(minBid(p)/a.shares)}/share at ask</p>`:
      ipo?`<p class="lot-details"><b>${name(a.seller)}</b> · ${a.shares} of 100 shares · ${a.shares}% of rent and liquidation</p>`:''
  const footer=purchase?`<footer><div class="actions">${actions}</div></footer>`:
    a.live?liveLot(session,p,actions):
    `<footer><p>${a.bidder<0?'No bids yet':'<b>'+name(a.bidder)+'</b> leads at '+money(a.bid)} · ${status || '<b>'+name(p.actor)+'</b> to bid'}</p><div class="actions">${actions}</div></footer>`
  return `<section class="property-card ${purchase?'purchase-card':'auction-card'}" aria-label="${title}" style="--lot-color:${group?.color || '#8ee4d3'}">
    <div class="lot-head">${glyph(t.id,42)}<div><small>${title}</small><h3>${html(t.name)}</h3></div>
      <div class="set-count"><b>${set} · ${terms.count}/${terms.members.length}</b>${hot}</div></div>
    <dl class="lot-stats">${ico?rateStat('Pool spot',money(marketUnit(p,t.id))):rateStat(ipo?'Network price':'List price',money(t.price))}${rateStat(label,assetRate(terms))}${price}</dl>
    ${setMembers(p,t,terms,false)}${rateTable(terms)}${lot}${footer}
  </section>`
}
function decision() {
  const s = session,
    p = view,
    area = $('#decision'),
    mineNow = mine(),
    can = (t) => legalActions(p).some((a) => a.type === t)
  let output = '',
    extra = '',
    choices = '',
    title = ''
  area.dataset.phase=p.phase
  if ((p.phase!=='end' && !awaitingRoll(p)) || !mineNow) turnClock=undefined
  const onTurn = mineNow ? 'Your turn' : name(p.actor) + '’s turn'
  const act = (t, label, ic, cls = 'primary') => btn(t, label, ic, cls, can(t) ? '' : 'disabled')
  // Hide the intermediate Roll dice button while the table collects signatures.
  if (moving || (working && mineNow && p.phase === 'roll' && p.doubles && awaitingRoll(p))) {
    area.innerHTML = `<div class="turn quiet-turn"><span>Rolling…</span><b>Rocket to the Moon</b></div>`
    return
  }
  if (s.finished || p.phase === 'over' || s.deadline || s.recovery || !s.state) {
    title =
      s.room?.status === 'lobby'
        ? 'Waiting for the other player'
        : s.deadline
          ? 'Respond before time runs out'
          : p.phase === 'over'
            ? p.winner === null
              ? 'Tie game'
              : !watch && s.me === p.winner
                ? 'You won!'
                : name(p.winner) + ' won!'
            : s.recovery
              ? 'Settlement only'
              : !s.state
                ? 'Waiting for signatures'
                : 'Match complete'
    output = btn('exit', 'View settlement', 'trophy', 'primary')
  } else if (!s.local && !s.connected) {
    title = 'Peer disconnected'
    output = btn('exit', 'Review exit', 'shield-alert', 'primary')
  } else if (s.exitVotes?.some(Boolean)) {
    title = s.exitVotes[s.me] ? 'Exit requested' : 'Peer requested exit'
    output = btn('exit', 'Review payouts', 'hand-coins', 'primary')
  } else if (s.paused) {
    title='Game paused'
    output='<div class="waiting">Clocks are stopped</div>'
  } else if (watch) {
    const event = { order:'opening roll', buy: 'purchase', auction: 'auction', offer: 'offer', end: 'manage', roll: 'roll' }[p.phase]
    title = (watch.moves ? '' : 'Paused · ') + name(p.actor) + ' · ' + event
    output = watch.moves
      ? btn('ai-pause', 'Pause', 'pause', 'secondary')
      : btn('ai-step', 'Step', 'step-forward', 'secondary') + btn('ai-round', 'Run round', 'play', 'primary')
  } else if (!mineNow) {
    title = onTurn
    const activity = !s.local && p.phase==='end'
      ? `<span data-peer-activity aria-live="polite">${turnActivity(p===s.state ? s.activity : '',p)}</span>`
      : html({ order:'Rolling for order', buy: 'Considering a purchase', auction: 'Considering bid', offer: 'Reviewing an offer', roll: 'Preparing to roll', end: 'Finishing turn' }[p.phase])
    output = `<div class="waiting">${s.local ? I('bot', 19) : I('radio', 18)} ${activity} <b>•••</b></div>`
    if (s.local)
      output += ctrl(
        'fast',
        fast ? 'Normal computer turns' : 'Quick computer turns',
        fast ? 'play' : 'fast-forward',
      )
  } else if (p.phase === 'order') {
    title = p.openingRolls[p.actor].length ? 'Tie · roll again' : 'Roll for order · highest starts'
    output = act('roll', 'Roll dice', 'dices', 'primary roll')
  } else if (p.phase === 'roll') {
    title = p.doubles ? (p.doubles===2?'Two doubles · one more sends you to Cold Storage':'Doubles · roll again') : p.players[p.turn].locked ? 'Locked · roll even to move' : onTurn
    output = act('roll', 'Roll dice', 'dices', 'primary roll')
    const ready = legalActions(p).find((a) => a.type === 'ipo')
    if (ready && !can('bail')) output += btn('readyIPOs', 'Start IPO', 'gavel', 'secondary')
    if (can('bail')) output += act('bail', 'Unlock ◈ 25', 'lock-keyhole-open', 'secondary')
  } else if (p.phase === 'buy') {
    const t = boardFor(p)[p.players[p.actor].position]
    output =
      act('buy', 'Buy ◈ ' + t.price, 'shopping-cart') +
      act('auction', 'Auction', 'gavel', 'secondary')
    area.innerHTML=decisionCard(p,output)
    return
  } else if (p.phase === 'auction') {
    if (can('bid'))
      output +=
        `<input aria-label="Bid amount" id="bid" type="number" min="${minBid(p)}" max="${p.players[p.actor].balance}" value="${minBid(p)}">` +
        act('bid', 'Bid', 'gavel')
    output += act('pass', 'Pass', '', 'secondary')
  } else if (p.phase === 'offer') {
    const request=p.offer.type==='request'
    output = (request?'':act('accept','Accept','handshake')) +
      (request||((p.order||!p.maxRounds) && p.managed<8) ? btn('counter',request?'Make offer':'Counter','','secondary') : '') +
      act('decline',p.tradeQueue?'Pass':'Decline','','secondary')
  } else {
    title = p.card ? html(p.card.title) : html(p.log.at(-1))
    if (p.card) extra = btn('card', 'View card', 'sparkles', 'secondary')
    const here = p.players[p.actor].position
    if (
      !extra &&
      boardFor(p)[here].kind === 'property' &&
      p.tiles[here].owner === s.me &&
      !p.tiles[here].mortgaged
    )
      extra = btn('tile', 'View set', 'coins', 'secondary', `data-id="${here}"`)
    choices = endChoices(p)
    if (rollsOnEnd(p)) {
      if (p.doubles === 2) title = 'Two doubles · one more sends you to Cold Storage'
      output = act('end', 'Roll again', 'dices', 'primary roll') + extra
    } else {
      output = act('end', p.doubles ? 'Take extra turn' : 'End turn', 'arrow-right') + extra
    }
  }
  if (p.phase==='offer' && p.offer && s.state && !s.paused && !s.finished && !s.deadline && !s.recovery &&
      (s.local || s.connected) && !s.exitVotes?.some(Boolean)) {
    area.innerHTML=offerCard(p,output)
    tick()
    return
  }
  if (!s.paused && p.phase === 'auction' && p.auction && s.state && !s.finished && !s.deadline && !s.recovery &&
      (s.local || s.connected) && !s.exitVotes?.some(Boolean)) {
    area.innerHTML = decisionCard(p, output, watch && !watch.moves ? 'Paused' : '')
    if(p.auction.live)updateAuctionClock(s)
    return
  }
  const turn = ['order','roll'].includes(p.phase) && !s.finished && !s.deadline && !s.recovery
  area.innerHTML = `<div class="turn ${turn ? 'is-turn' : ''}" style="--turn:${colors[p.actor]}">${title}</div><div class="actions">${output}</div>${choices}`
  syncTurnClock()
}

function draw() {
  if (!view) return
  board.refresh(view, session.pieces)
  panels()
  decision()
}
function pauseWatch() {
  if (!watch?.moves) return
  clearTimeout(botTimer)
  watch.moves = 0
  decision()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseWatch()
})

function mayRun() {
  return session?.local && !session.paused && !session.finished && !session.deadline && !session.busy &&
    (!page || marketOpen()) && !moving && !working && view === session.state && view.phase !== 'over' && !mine() &&
    (!watch || (watch.moves > 0 && !document.hidden))
}
function schedule() {
  clearTimeout(botTimer)
  if (view?.auction?.live) {
    if(session.paused || (watch&&!watch.moves)) {
      clearTimeout(bidTimer)
      scheduledLot=undefined
    }
    scheduleBidding(session,view)
    return
  }
  if (!mayRun() || (botTask && !botTask.action)) return
  const s = session, move = view
  botTimer = setTimeout(async () => {
    if (s !== session || view !== move || !mayRun()) return
    try {
      // The actor can differ from the player whose turn it is, notably
      // in auctions and trades. A paused move retains its answer so
      // resuming never issues a second paid request for that choice.
      if (!botTask) {
        const task = botTask = { state:move }
        const bot = opponents[move.actor]
        const action = bot
          ? await selectBot(move, botAction, bot, 45000)
          : await selectBot(move, botAction, opponents.length ? null : undefined)
        if (task !== botTask) return
        task.action = action
        // A live fill may have advanced the signed head while a shared
        // model was thinking. Never strand a turn waiting on the old head.
        if (view !== move || s.state !== move) {
          schedule()
          return
        }
      }
      if (s !== session || view !== move || !mayRun()) return
      let action = botTask.action
      if (botTask.state !== move) {
        // Use a pending response only if its original choice is still
        // offered. Never send the same turn to a paid model twice.
        const prior = botTask.state
        if (prior.actor !== move.actor || prior.phase !== move.phase ||
            prior.turn !== move.turn || prior.round !== move.round ||
            !legalActions(move).some(m=>JSON.stringify(m)===JSON.stringify(action)))
          action = botAction(move)
      }
      if (action?.type === 'accept') {
        const wait = Math.max(0,...marketSeats(move,action).map(seat=>s.marketRemaining(seat)))
        if (wait) {
          botTimer = setTimeout(schedule, wait)
          return
        }
      }
      botTask = undefined
      if (watch && (watch.moves===1 || move.phase!=='order')) watch.moves--
      if (action) await play(action)
    } catch (e) {
      if (s === session) {
        botTask = undefined
        pauseWatch()
        error(e)
      }
    }
  }, fast ? 95 : view.phase === 'buy' ? 720 : 400)
}
function closeOpponents() {
  banter?.disable()
  banter = undefined
  for (const bot of opponents) bot?.close()
  opponents = []
  botTask = undefined
}
function replace(s, models, strategy = s.tournament ? 'learned' : 'offline', localReplies=false) {
  if (!board) {
    $('#landing').hidden = true
    $('main').hidden = false
    board = createBoard($('#board'), (i) => { if (view && session) tilePage(i) })
    $('#landing').replaceChildren()
    window.scrollTo(0,0)
  }
  clearTimeout(bidTimer)
  scheduledLot=undefined
  closeOpponents()
  watch = strategy === 'watch' && s.local ? { moves: 0 } : undefined
  if (strategy === 'learned' && s.local) {
    opponents = s.names.map((_, i) => i === s.me ? undefined : learnedBot)
  } else if (models && s.local && hasHomeAI()) {
    opponents = models.map((model, i) => model ? homeOpponent(model, reason => {
      if (session !== s) return
      panels()
      toast((reason === 'context' ? 'Full history exceeds the model limit. ' : 'AI unavailable. ') + s.names[i] + ' will use the built-in strategy.')
    }, undefined, i) : undefined)
  }
  clearTimeout(botTimer)
  if (session && session !== s) session.close()
  if (lobby === s) lobby = null
  if (lobby) {
    lobby.close()
    lobby = null
  }
  board.clearTrades()
  session = s
  offers = tableOffers({html,money,btn})
  if (s.local && !watch) banter = tableBanter(s,models,strategy==='ai' && !!$('#live-banter')?.checked,i=>opponents[i]?.active,localReplies)
  unread=false
  moving = false
  working = false
  queued = Promise.resolve()
  board.reset?.()
  tab = s.social ? 'chat' : s.preset === 'ipo' ? 'holdings' : 'activity'

  view = s.state || createGame(s.names, s.maxRounds, {openingRoll:!s.earn,ranked:!!s.earn})
  closeDialog()
  draw()
  schedule()
}
// Release an idle data channel promptly when this tab is leaving.
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) {
    closeLocalSetup()
    lobby?.close()
    closeOpponents()
    session?.close()
    invites?.close()
    groups?.close()
  } else {
    lobby?.social?.leave()
    session?.social?.leave()
  }
})
function changed(s, event) {
  if (event==='activity') {
    const hint=$('[data-peer-activity]')
    if (hint && s===session && s.state===view) hint.textContent=turnActivity(s.activity)
    return
  }
  if (s === session && page === 'mining' && (event === 'work' || event === 'status')) updateMining()
  if (event === 'work') {
    if (s === session) {
      powerStatus()
      if (page === 'exit' && !moving) rewardSettlement()
    }
    return
  }
  if (event === 'error') {
    if (s === connecting) return failIntroduction(s.error)
    error(s.error)
    return
  }
  if (s === lobby) {
    if (event === 'start') {
      replace(s)
      sound('turn')
    } else if (
      (page === 'lobby' || page === 'connect') &&
      (s.ready || s.connectionLost || s.accepted[s.me])
    )
      lobbyPage()
    else if (page === 'lobby' && $('#connection')) $('#connection').textContent = s.status
    return
  }
  if (s !== session) return
  if(event==='deals'){
    refreshChat(s)
    if (s.social) refreshSocial(s)
    if (!desktop.matches && tab!=='chat' && s.deals?.some(q=>q.to===s.me)) toast('New trade offer · Open table chat')
    return
  }
  if (event==='clock'||event==='chat') {
    if(event==='chat'){
      const last=s.messages.at(-1)
      if(page==='chat'||desktop.matches)chatLog(true)
      else if(last?.seat!==s.me){unread=true;toast('New table message')}
    }
    tableTools()
    if(s.paused)clearTimeout(botTimer)
    if(s.paused || !$('#bid')) decision()
    schedule()
    return
  }
  const state = s.state,
    action = s.lastAction,
    moveHash = s.stateHash
  const fill = event === 'move' && ['buyMarket','sellMarket'].includes(action?.type)
  if (event === 'move' && marketOpen()) refreshMarketDialog(s,state,action)
  queued = queued
    .then(async () => {
      if (s !== session) return
      if (event === 'move') {
        if (!fill && ['trade','resign','ipo'].includes(page)) closeDialog()
        if(!fill && !marketOpen() && state.phase==='offer' && state.actor===s.me && !watch && !['chat','exit','dispute','new'].includes(page) && dialog.open) closeDialog()
        previous = view
        if (action.type === 'roll') {
          moving = true
          decision()
          await board.roll(
            previous,
            state,
            speed * (s.local && (watch || previous.actor !== s.me) ? (fast ? 0.14 : 0.67) : 1),
            moveHash,
          )
          if (s !== session) return
          moving = false
        } else if (['buy', 'buyMarket', 'sellMarket', 'accept', 'settleTrade', 'stake', 'unstake', 'bid', 'raise', 'ipo'].includes(action.type))
          sound('buy')
        // A fill changes the portfolio, never the turn or its deadline.
        if (fill && turnClock?.state === previous) turnClock.state = state
        view = state
        if(!fill && previous.auction?.live && watch?.moves)watch.moves--
        if(!marketOpen() && state.auction?.live && !previous.auction && dialog.open && ['trade','tile','lot','profile','chat','bank','card'].includes(page)) closeDialog()
        if (watch && previous.round!==state.round) watch.moves=0
        if (action.type === 'roll' && previous.phase!=='order' && state.card?.title!=='Double Spend Attack') {
          const mined = state.log
            .slice(-5)
            .find((line) => line.includes(' mined a block and earned '))
          if (
            mined &&
            boardSlot(previous,previous.players[previous.turn].position) + state.dice[0] + state.dice[1] >= previous.tiles.length
          )
            toast(mined)
        }
        if (previous.auction?.kind === 'ipo' && !state.auction) {
          const { id, seller, shares } = previous.auction
          const d = state.tiles[id]
          if (state.route) {
            const sold=sharesOf(previous,id,seller)-sharesOf(state,id,seller)===shares
            toast(sold ? boardFor(state)[id].name+' ICO · '+shares+' shares sold' : 'ICO closed without a sale')
          } else toast(
            d.shares
              ? boardFor(state)[id].name + ' IPO complete · ' + (100 - d.shares[d.owner]) + ' shares sold'
              : 'IPO closed with no bids',
          )
          tab = 'holdings'
        }
        draw()
        if (fill && (action.seat ?? previous.actor)===s.me && !watch) {
          const paid=Math.abs(previous.players[s.me].balance-state.players[s.me].balance)
          toast((action.type==='buyMarket'?'Bought ':'Sold ')+action.shares+' '+boardFor(state)[action.id].name+' share'+(action.shares===1?'':'s')+' · ◈ '+num(paid))
        }
        if(action.type==='settleTrade' && [action.from,action.to].includes(s.me)) toast('Trade accepted · Portfolio updated')
        board.trades(view, watch ? -1 : s.me)
        if (view.phase === 'over') {
          if (s.local) await s.exit()
          else settlement()
        } else if (view.card && action.type === 'roll' && mine() && !marketOpen()) showCard()
        else if (view.actor !== previous.actor && mine()) sound('turn')
        if (marketOpen()) {
          if (state === s.state) refreshMarketDialog(s,state,action)
        } else if (!fill && ['profile','tile','lot','listings','turnMarket','turnStake'].includes(page))
          closeDialog()
      } else {
        if (state && !moving) view = state
        draw()
        if (event === 'exit') sound('exit')
        if (event === 'start') closeDialog()
        else if (['exit', 'exit-request', 'dispute'].includes(event) || page === 'exit')
          settlement()
        else if (page === 'proof') proof()
      }
      schedule()
    })
    .catch((e) => {
      moving = false
      error(e)
      draw()
    })
}
async function play(action) {
  if (moving || working || session.busy) return
  const s = session
  const again = action.type === 'end' && mine() && view === s.state && rollsOnEnd(view)
  working = true
  try {
    await s.play(action)
    if (!again || session !== s) return
    // Keep both signed moves in the replay. Only the player who ended the
    // turn may request dice, after all peers have confirmed the extra roll.
    await queued
    if (s !== session || view !== s.state || !mine() || view.phase !== 'roll' ||
        !view.doubles || !awaitingRoll(view) || moving || page || dialog.open ||
        s.busy || s.paused || s.deadline || (!s.local && !s.connected) ||
        s.exitVotes?.some(Boolean) || s.pauseVotes?.some(Boolean) || oplyPending()) return
    await s.play({type:'roll'})
  } finally {
    if (s === session) {
      working = false
      if (again && !moving && view.phase === 'roll') decision()
      schedule()
    }
  }
}
const homeCopy = {
  ready: inOfflineFrame,
  failed: false,
  standalone: true,
  async check() {
    this.failed = false
    paintOffline()
    this.ready = await prepareHomeCopy().catch(() => false)
    this.failed = !this.ready
    paintOffline()
  },
}
const screenMode = homeFrame
  ? mountScreen($('#screenMode'), (active) => {
      const button = $('#screenMode')
      button.setAttribute('aria-pressed', String(active))
      button.title = active ? 'Exit full screen' : 'Request full screen'
      button.setAttribute('aria-label', button.title)
      button.innerHTML = I(active ? 'minimize' : 'maximize', 18)
    })
  : null
const offline = homeFrame ? homeCopy : offlineApp ? offlineController(paintOffline) : null
let saveProblem = ''
function saveFailed(message) {
  saveProblem = message
  paintOffline()
  toast(message)
}
function paintOffline() {
  const button = $('#offlineButton')
  if (!button || !offline) return
  button.dataset.ready = String(offline.ready)
  const alert = saveProblem || offline.failed
  const text = saveProblem
    ? 'Save unavailable'
    : offline.failed
      ? 'Check offline play'
      : !offline.ready
        ? 'Preparing…'
        : offline.waiting
          ? 'Update ready'
          : 'Offline ready'
  const offer = !homeFrame && !offline.standalone && offline.ready && !alert
  button.innerHTML =
    I(
      alert ? 'shield-alert' : offer ? 'download' : offline.ready ? 'badge-check' : 'loader-circle',
      17,
    ) +
    '<span>' +
    text +
    '</span>' +
    (offer ? '<b>Install</b>' : '')
  button.classList.toggle('problem', !!alert)
  button.title = text + (offer ? ' · Install Coinopoly' : '')
  button.setAttribute('aria-label', button.title)
  if (page === 'offline') offlineInfo()
}
function offlineInfo() {
  if (!offline) return
  if (homeFrame) {
    const status = offline.ready
      ? 'Offline ready'
      : offline.failed
        ? 'Offline setup incomplete'
        : 'Preparing offline play…'
    const guide = inOfflineFrame
      ? 'You’re playing in Home without a network connection. Return to Home when connected to use your account.'
      : 'Install Home from its browser menu. Open Coinopoly inside the installed Home app once while connected. When you are offline, open Home and choose Play Coinopoly.'
    modal(
      'offline',
      'Play offline in Home',
      `<div class="connected">${I(offline.ready ? 'badge-check' : 'info')}${status}</div><p>${guide}</p>` +
        (offline.failed ? btn('retryOffline', 'Retry setup', 'rotate-ccw', 'wide') : '') +
        (saveProblem
          ? warn(html(saveProblem))
          : '<p>Home can reopen your last solo match on this device. Starting another solo game replaces it. Settling clears it.</p>') +
        '<p>Play solo or choose New game → Host LAN or Join LAN for 2–4 people on your network. Offline tables use simulated credits. Wallets, account invitations and rewards require a connection.</p>' +
        btn('close', session ? 'Back to game' : 'Back to menu', 'arrow-right', 'primary wide'),
    )
    return
  }
  const status = offline.ready
    ? 'Offline ready'
    : offline.failed
      ? 'Offline setup incomplete'
      : 'Preparing offline play…'
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const safari =
    /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent)
  const instructions = ios
    ? 'In Safari, choose Share → Add to Home Screen. Open the new app once while connected.'
    : safari
      ? 'In Safari, choose File → Add to Dock. Open the new app once while connected.'
      : 'Choose Install Coinopoly in the address bar or open your browser’s install menu.'
  const installation = offline.canInstall
    ? btn('install', 'Install Coinopoly', 'download', 'primary wide')
    : offline.standalone
      ? ''
      : '<p>' + instructions + '</p>'
  modal(
    'offline',
    'Offline play',
    `<div class="connected">${I(offline.ready ? 'badge-check' : 'info')}${status}</div>` +
      (offline.ready
        ? '<p>The board, all seven pieces, both decks, sounds and computer players are saved here. You can close the server and keep playing.</p>' +
          installation
        : offline.failed
          ? warn(
              'Unable to save the full game. Open this page directly over HTTPS or localhost, allow site storage and retry while connected.',
            ) + btn('retryOffline', 'Retry setup', 'rotate-ccw', 'wide')
          : '<p>Keep this window open while the game checks its files.</p>') +
      (offline.waiting
        ? '<p>Close all Coinopoly practice windows and reopen the app to use the new version.</p>'
        : '') +
      '<h4>Saved on this device</h4>' +
      (saveProblem
        ? warn(html(saveProblem))
        : '<p>Your current solo match saves after each signed move. Choose Resume solo game here to continue. Starting a new game replaces it. Finishing or settling clears the save.</p>') +
      '<p>Practice uses simulated tokens. Account invitations, voice, Wallet and PoWeR Play require the connected table.</p>' +
      btn('close', session ? 'Back to game' : 'Back to menu', 'arrow-right', 'wide'),
  )
}
function paintWelcome() {
  const modes = $('#launch-modes')
  if (!modes || session) return
  const online = !practiceOnly()
  modes.innerHTML = gameModes({
    connected:online && !!invites && !!hall,
    ranked:powerAvailable,
    oply:oplyAvailable,
    local:homeFrame,
    manual:online && (!homeFrame || !invites),
  })
  const user = profile || invites?.account
  $('#mode').textContent = user ? '@'+user : offlineApp ? 'Offline play' : ''
}

// Only inspect the slot on launch. Replaying a signed game, enabling timers,
// creating keys and replacing a save all require an explicit player action.
async function findSave() {
  const ticket = ++checkingSave
  const target = $('#launch-save')
  if (!offline || session || !target) return
  saveAvailable = false
  target.replaceChildren()
  let store
  try {
    store = await openSolo()
    const record = await store.preview()
    if (ticket !== checkingSave || session || !record) return
    saveAvailable = true
    const players = record.players
    target.innerHTML = choice('resumeSolo','history','Resume solo game',
      [2,3,4].includes(players) ? players+' players · Saved on this device' : 'Saved on this device')
  } catch {
    if (ticket === checkingSave && !session) saveFailed('Local storage is unavailable. Solo play may not be saved.')
  } finally { store?.close() }
}
async function resumeSolo() {
  if (!offline || session || resuming || page || !saveAvailable) return
  resuming = true
  const ticket = checkingSave
  try {
    const restored = await protocol.restorePractice({ onChange: changed, onSaveError: saveFailed })
    if (ticket !== checkingSave || session || page) { restored?.close(); return }
    if (!restored) { await findSave(); toast('This saved game is no longer available.'); return }
    if (!restored.state?.route) {
      restored.close()
      saveFailed('This save uses an older board. Open it in the earlier version or start a new game.')
      return
    }
    piece = restored.pieces[0]
    replace(restored)
    if (view.phase === 'over') await restored.exit()
    else if (view.card && mine()) showCard()
    else toast('Resumed your saved game · Round ' + view.round)
  } catch {
    if (ticket === checkingSave && !session)
      saveFailed('Could not verify this game. Your save is untouched. Starting a new solo game will replace it.')
  } finally { resuming = false }
}
async function solo(
  count = 4,
  rounds = 0,
  ante = 1000,
  token = 'OPLY',
  preset,
  autoSave = offlineApp || homeFrame,
  models, strategy, idleSeconds = savedIdle, localReplies = false,
) {
  if (offline) saveProblem = ''
  const s = await protocol.practice(
    {
      names: castNames().slice(0,count).map((n,i)=>i||strategy==='watch'?n:'You'),
      openingRoll:true, idleSeconds, tournament:strategy==='learned',
      maxRounds: rounds,
      ...(preset ? { preset } : {}),
      token,
      ante,
      piece,
      autoSave,
    },
    { onChange: changed, onSaveError: saveFailed },
  )
  replace(s,models,strategy,localReplies)
  if (offline) paintOffline()
}

function marketList() {
  const BOARD=boardFor(view), GROUPS=setsFor(view)
  const ordered = BOARD.filter((t) => t.kind === 'property').sort((a, b) => a.rank - b.rank)
  const sources=ordered.some(t=>t.source==='CoinPaprika')?'CoinGecko, with Namecoin from CoinPaprika':'CoinGecko'
  let output = `<p class="intro">The ${ordered.length} networks are ranked by market cap. Board prices rise clockwise through ${GROUPS.length} color sets, from ${GROUPS[0].name} to ${GROUPS.at(-1).name}.</p><p>USD · ${SNAPSHOT} · ${sources}</p>`
  output += `<section class="market-group" style="--tint:#bcadff"><div><b>Network</b><small>Market cap</small><small>Price</small></div>${ordered.map((t) => `<button class="market-row" data-do="tile" data-id="${t.id}" style="--color:${GROUPS[t.group].color}"><div><b>#${t.rank}</b>${glyph(t.id, 28)}<strong>${t.name}</strong></div><span>${capLabel(t.cap)}</span>${money(t.price)}</button>`).join('')}</section>`
  output +=
    '<p>Exchanges and mining pools have their own fee schedules and do not count toward color sets.</p>' +
    btn('tiles', 'View all 40 spaces', 'layout-grid', 'wide')
  modal('markets', 'Market caps', output)
}
function tilePage(id, activity = 'review') {
  const BOARD=boardFor(view), GROUPS=setsFor(view)
  const s = session,
    t = BOARD[id],
    p = view,
    d = p.tiles[id],
    group = GROUPS[t.group],
    owned = d.owner >= 0
  const moves = mine() && !s.paused && p===s.state ? legalActions(p).filter((a) => a.id === id) : []
  const pools = !marketUnavailable(s) ? marketActions(s.state,s.me).filter(a=>a.id===id) : []
  const can = (x) => (x==='buyMarket' || x==='sellMarket' ? pools : moves).some(a=>a.type===x)
  let content = `<div class="feature">${glyph(id, 65)}<div><h3>${t.name}</h3><span style="color:${group?.color || '#ad9cff'}">${group ? group.name + ' · ' + t.symbol : t.kind === 'exchange' ? 'Exchange' : t.kind === 'pool' ? 'Mining pool' : 'Special space'}</span></div></div>`
  if (isAsset(t)) {
    const terms=assetTerms(p,id,owned?undefined:watch?p.actor:s.me)
    const set=group?group.name+' set':terms.pool?'Mining pools':'4 exchanges'
    const who=owned?name(d.owner):'Available'
    const earning=group?rateStat(owned?'Current rent':'Rent if bought',assetRate(terms)):
      terms.pool?rateStat('Roll of 7',money(terms.actual*7)):rateStat('Full set',money(t.fees.at(-1)))
    const bonus=terms.hot?'<span class="rate-boost">Base rent ◈ '+t.rent+' · +50% this round</span>':''
    const note=d.mortgaged?'Mortgaged · no charge until redeemed':
      terms.pool?'The multiplier applies to the visitor’s dice total.':
      group ? p.route && !owned ? 'IPO · Buyer receives 80 shares. The other 20 open the trading pool.' :
        'Staked rents assume a full set.' : 'The same fee applies at every active exchange you own.'
    content+=row(d.shares?'Operator':'Owner',who)+
      (group?'':row(owned?'Visitor fee':'Visitor fee if bought',assetRate(terms)))+
      `<section class="property-sheet" style="--lot-color:${group?.color || '#8ee4d3'}">
       <dl class="lot-stats">${rateStat('List price',money(t.price))}${earning}${rateStat(owned?'Active in set':'With purchase',terms.count+' / '+terms.members.length)}</dl>
       <div class="set-caption"><strong>${set}</strong>${bonus}</div>
       ${setMembers(p,t,terms,true)}${rateTable(terms)}<small>${note}</small>
       </section>`
    if (owned) {
      if (group)
        content +=
          (d.shares ? equityPanel(t, d, can) : '') +
          stakingPanel(t, d, can) +
          (!d.shares ? equityPanel(t, d, can) : '')
      content += row(d.shares ? 'Total liquidation value' : 'Sale value', money(sellValue(p, id)))
      if (d.shares)
        content += row('Your liquidation share', money(splitShares(p, id, sellValue(p, id))[s.me]))
      if (d.mortgaged) content += row('Redemption cost', money(redeemCost(p, id)))
      if (can('mortgage'))
        content += btn(
          'mortgage',
          'Mortgage · receive ◈ ' + mortgageValue(p, id),
          'landmark',
          'wide',
          `data-id="${id}"`,
        )
      if (can('redeem'))
        content += btn(
          'redeem',
          'Redeem · pay ◈ ' + redeemCost(p, id),
          'lock-keyhole-open',
          'wide',
          `data-id="${id}"`,
        )
      if (mine() && !awaitingRoll(p) && !s.paused && (p.order || !p.maxRounds) && !d.mortgaged && ['roll','buy','end'].includes(p.phase) && p.managed < 8)
        content += btn('trade','Build a trade','arrow-left-right','wide',`data-id="${id}"`)
      if (can('sell'))
        content += btn(
          'sell',
          'Sell to bank · ◈ ' + splitShares(p,id,sellValue(p,id))[s.me],
          'hand-coins',
          'wide',
          `data-id="${id}"`,
        )
      if (can('offer')) {
        content +=
          `<h4>Offer to a player</h4><div class="fields"><label>Buyer<select id="buyer">${moves
            .filter((a) => a.type === 'offer')
            .map(
              (a) =>
                `<option value="${a.to}">${name(a.to)} · ◈ ${p.players[a.to].balance}</option>`,
            )
            .join(
              '',
            )}</select></label><label>Price<input type="number" id="ask" min="1" value="${moves.find((a) => a.type === 'offer').price}"></label></div>` +
          btn('offer', 'Send offer', 'arrow-left-right', 'wide', `data-id="${id}"`)
      } else if (!moves.length && s.me === d.owner)
        content +=
          '<p>Build, mortgage or sell to the bank on your turn after rolling. Pool trades are separate.</p>'
    } else if (mine() && p.phase === 'buy' && p.players[s.me].position === id)
      content += btn('close', 'Review purchase', 'shopping-cart', 'wide primary')
    else
      content += group
        ? '<p>Land here to buy or auction this network. '+
          (terms.members.length===3?'Two of three active networks add 25% of base rent. ':'')+
          'A complete set doubles base rent. Hold '+buildThreshold(p)+'% of each unmortgaged network in the set to build nodes or a Validator Hub.</p>'
        : '<p>Land here to buy or auction this property. You can sell or trade it. Only networks can issue shares.</p>'
    if (group) {
      content += `<button data-do="markets" class="cap-stat"><span>Cap rank #${t.rank} · ${capLabel(t.cap)} USD</span>${I('chevron-right', 16)}</button><small class="source">${t.source} #${t.globalRank} worldwide · ${SNAPSHOT}${t.symbol === 'EOS' ? '<br>EOS uses the current network token, Vaulta (A).' : t.symbol === 'BTS' ? '<br>Latest BitShares quote on file · 2026-12-23' : ''}</small>`
    }
  } else {
    content += '<p>' + html(t.description) + '</p>'
    if (t.kind==='tax') content += row(watch?'Current player would pay':'You would pay now',money(feeDue(p,id,watch?p.turn:(s?.me ?? 0))))
  }
  if (t.cards) content += deckButton(t, 'See all ' + t.cards.length + ' ' + t.name + ' cards')
  modal('tile', 'Board space', content, activity)
  marketReviews.set($('#heading'),{s,state:p,id,activity})
  tickMarket()
}
function cardLibrary() {
  // Several spaces draw from the same deck. Use the current match edition
  // so a historical replay also previews the original set of cards.
  const decks = [...new Map(boardFor(view).filter(t=>t.cards).map(t=>[t.name,t])).values()]
  return {decks,events:decks.flatMap(t=>t.cards.map((_,index)=>({t,index})))}
}
function deckButton(t, label) {
  const {events}=cardLibrary()
  return btn(
    'historyCards',
    label,
    'history',
    'wide',
    'data-id="' + events.findIndex((e) => e.t.name === t.name) + '"',
  )
}
function cardArt(card) {
  if (card.effect === 'moon')
    return (
      '<div class="flight-art"><i></i><img src="' +
      pawnPictures()[3] +
      '" width="106" height="106" alt="Rocket"></div>'
    )
  const figure = { crash: 6, 'chart-no-axes-column-increasing': 5 }[card.icon]
  if (figure != null) return '<img class="event-figure" src="' + pawnPictures()[figure] + '" alt="">'
  const pizza =
    '<svg width="43" height="43" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11Q24 -1 41 11L24 43ZM11 17Q24 8 37 17"/><circle cx="20" cy="21" r="2"/><circle cx="27" cy="27" r="2"/></svg>'
  return '<div class="event-badge">' + (card.icon === 'pizza' ? pizza : I(card.icon, 42)) + '</div>'
}
function cardFace(t, index, result) {
  const card = t.cards[index]
  const rule = cardRule(card)
  const tone = ['loss', 'give', 'crash', 'lock'].includes(card.effect)
    ? 'down'
    : card.effect === 'moon'
      ? 'lunar'
      : 'up'
  const variable = ['staking', 'crash', 'block'].includes(card.effect)
  return `<article class="signal-card ${tone}-card">
    <div class="card-line"><span>${t.name} · ${String(index + 1).padStart(2, '0')}/${String(t.cards.length).padStart(2, '0')}</span><span>${card.year}</span></div>
    ${cardArt(card)}
    <h3>${html(card.title)}</h3>
    <p>${html(card.fact)}</p>
    <div class="card-effect">${html(result || rule)}${result && variable ? '<small>' + html(rule) + '</small>' : ''}</div>
  </article>`
}
function showCard() {
  const c = view.card
  if (!c) return
  if(c.title==='Double Spend Attack') return modal('card','Cold Storage',
    '<h3>Double Spend Attack</h3><p>'+html(c.text)+'</p>'+btn('close','Continue','arrow-right','primary wide'))
  const t = boardFor(view)[c.space]
  modal(
    'card',
    t.name + ' card',
    cardFace(t, c.index, c.text) + btn('close', 'Continue', 'arrow-right', 'primary wide'),
  )
}
function historyCards(id) {
  const {decks,events}=cardLibrary()
  const { t, index } = events[id]
  const start = id - index
  const nav = (d, label, icon) =>
    btn(
      'historyCards',
      label,
      icon,
      '',
      `data-id="${start + ((index + d + t.cards.length) % t.cards.length)}"`,
    )
  const select = decks
    .map((deck) =>
      btn(
        'historyCards',
        deck.name,
        deck.name === 'Chance' ? 'sparkles' : 'users-round',
        deck === t ? 'current' : '',
        `aria-pressed="${deck === t}" data-id="${events.findIndex((e) => e.t === deck)}"`,
      ),
    )
    .join('')
  modal(
    'historyCards',
    'Crypto history',
    `<div class="card-nav deck-select">${select}</div>${cardFace(t, index)}<div class="card-nav">${nav(-1, 'Previous', 'chevron-left')}${nav(1, 'Next', 'chevron-right')}</div><p class="deck-note">Card preview · Credits are for gameplay. Bank rewards depend on available funds.</p>`,
  )
}

function help() {
  // Read-only sample for rent tables and the card library before the first game.
  if (!view) view = createGame(['You','Guest'],0,{history:false,openingRoll:true,liveMarket:true})
  const networks=boardFor(view).filter(t=>t.kind==='property')
  modal(
    'help',
    'How to play',
    `
 ${satoshi('“I wrote the white paper. You roll the dice.”')}
 <p class="intro">${view.maxRounds?'Finish with the most credits. The bank buys back all assets after round '+view.maxRounds+'.':'Last player standing wins. Bankrupt players and players who resign leave the game.'} Each player starts with ◈ 1,000.</p>
 ${view.ranked ? '<h4>OPLY turns</h4><p>Play in seat order, one roll per seat each round. Doubles do not grant another turn.' + (powered(session) ? ' Every seat mines each signed roll.' : '') + '</p>' : view.order ? '<h4>Turn order & doubles</h4><p>Roll for the highest total. Tied players reroll. The first player gets a slight disadvantage on card draws and the last gets a slight advantage. Doubles grant another turn. Three in a row send you straight to Cold Storage for a Double Spend Attack.</p><h4>Trading and pauses</h4><p>Trade cash, properties and shares on both sides. Ask the table for offers or pick a player. Accept, counter or pass within 30 seconds. Mortgaged holdings must be redeemed first. Pause solo play instantly or request a unanimous pause at a shared table.</p>' : ''}
 ${session?.idleSeconds && !session.funded && !session.earn ? '<p>After a minute without a move, chat or proposal, the turn clock appears. Idle limit · '+idleLabel(session.idleSeconds)+'.</p>' : ''}
 <h4>Table commands</h4>
 <p>Press / or type /help in chat to see shortcuts. Your portfolio above chat shows cash and the value of your holdings at bank sale prices.</p>
 <p>Send a private offer with /offer @name Hive:5 20 for EOS:4 BTC:3. This offers five Hive shares and 20 credits for four EOS shares and three Bitcoin shares. Choose Yes, No or Counter. A quote expires after 30 seconds. A change to the assets or available funds can invalidate it sooner. Finish opening rolls, the auction or an active turn offer before accepting.</p>
 ${btn('commands','See table commands',null,'wide')}
 <h4>On your turn</h4>
 <p>Roll both dice and move clockwise. ${view.route?'Roll before managing properties or negotiating a turn offer. You may trade pool shares before rolling. The dice roll automatically after seven idle seconds. ':''}End turn shows the actions available now. Open Trade, Buy / sell or Stake to review your options. Other players can see which activity you’re considering, while draft terms stay private. ${view.route && !view.ranked ? 'After doubles, Roll again ends the turn and rolls in one tap. ' : ''}Tap to act now or wait seven seconds for the countdown. Opening a panel or pausing the game stops this countdown. Buy an available property or send it to auction. The highest bidder pays the bank. Visiting a rival’s active network costs you rent.</p>
 <h4>Market caps</h4>
 <p>${view.route?'Eight color sets run clockwise. Copper and Cobalt each have two networks. The other six colors have three each.':'Every color has three adjacent networks.'} Small numbers show market cap rank among the ${networks.length} networks as of ${SNAPSHOT}. Prices are in game credits.</p>
 ${btn('markets', 'See ranked networks', 'chart-no-axes-column-increasing', 'wide')}
 <h4>Exchanges and mining pools</h4>
 <p>Collect ${boardFor(view).filter(t=>t.kind==='exchange').map(t=>t.name).join(', ')}. ${view.route?'The cyan track connects all four exchanges. ':''} Visitors pay 20, 45, 80 or 125 credits for one through four active exchanges. Each mining pool earns three times the visitor’s roll. With both Foundry USA and AntPool active, the multiplier rises to eight.</p>
 <h4>Build nodes and a Validator Hub</h4>
 <p>Hold ${buildThreshold(view)}% of every network in a color set and redeem any mortgages before you build. Open a network in Portfolio and stake half the list price to build a node. Each of four nodes adds 75% of base rent. Stake once more to replace them with one Validator Hub. That last step adds 175% of base rent. Unstaking one step refunds 80% of its cost.${view.route?' The other 20% goes into that network’s trading pool when you stake and stays there when you unstake.':''}</p>
 <p>A full set doubles base rent. ${view.route?'A pair gets the full bonus as soon as both networks are active. ':''}Two active networks in a set of three add 25% of base rent. The featured color earns another 50% of base rent for the round.</p>
 ${view.order ? `<h4>Live auctions</h4><p>Tap Raise hand to bid the asking price${view.route?'':' for a property or an IPO lot'}. Anyone eligible can bid at once. Each accepted bid raises the asking price and restarts the seven-second timer. The high bidder wins when time runs out or nobody can bid higher. ${view.fallingAsk?'When a bank property gets no bid, the bank halves the price every seven seconds, rounding down to one credit. If the final price gets no bid, the lot closes unsold.':'With no bid, the asset stays put.'}</p>` : "<h4>Scheduled auctions</h4><p>Bid or pass in turn. Passing ends your participation in this auction.</p>"}
 ${view.route ? `<h4>Network IPOs and trading pools</h4>
 <p>The first purchase or winning auction is the IPO. The buyer gets 80 shares and controls the network. The pool opens with 20 shares and one quarter of the price paid. A sale for ◈ 80 opens with 20 shares and ◈ 20, or ◈ 1 per share.</p>
 <p>Select a network on the board or in Portfolio. Trade with its pool on anyone’s turn, even during a roll or auction. A bid or offer can reserve credits and shares. Each Buy adds one share and each Sell subtracts one. Press Send to confirm the quote. If the total changes, review it first. After a share purchase or sale, wait five seconds before trading again on any network. You can prepare the next order during the countdown. Try /market ETH 3 or /cashout ETH 3 to review a quote. Spot price is pool credits divided by pool shares. Buying pushes the price up. Selling pushes it down. Each trade preserves the product of the two reserves before rounding. Total cost rounds up and proceeds round down to whole credits. At least one share stays in the pool and one with a player.</p>
 <h4>ICO · Auction your shares</h4>
 <p>As operator you can sell some shares to the pool, then offer any of your remaining shares to players in an ICO. Choose ICO from the network card after rolling. Compare the opening bid with what the pool would pay for that lot. You can earn more from bidders without moving the pool price.</p>
 <p>One ICO per turn. The highest bidder pays you directly for existing shares. No new shares are issued. If nobody meets your opening bid, you keep them. Selling below 80% blocks new construction across the set.</p>
 <p>Each share earns 1% of rent and liquidation. The bank takes the pool’s share. Rent does not change the pool price. Holding 80 shares gives control. If the operator leaves with no shares, the largest holder takes over. Mortgage or sell to the bank only when you hold at least 80 shares and no other player owns any. Mortgages pause trading.</p>` :
 `<h4>Issue and trade shares</h4>
 <p>Operate a full color set and build at least one node on each network. In Portfolio, choose an eligible network. Auction 1–99% of it as a single lot. One IPO attempt is allowed per turn. The issuer cannot bid.</p>
 <p>A successful IPO creates exactly 100 shares. You keep the unsold shares and receive the winning bid. Selling even one share pauses construction across the set. Existing buildings stay. You can unstake or sell an individual network if you own it outright. Use Portfolio to buy back shares.</p>
 <p>The price is the last cash trade per share. A package swap leaves that price unchanged. Rent and final liquidation go to shareholders in proportion to their holdings.</p>`}
 <p>Green shows shares bought and red shows shares sold. Other seats see the side that initiated the trade. Whole credits left over go to the largest fractional remainders. You keep your own share of rent when you visit.</p>
 <h4>Chance and Community</h4>
 <p>Chance holds ${view.order?'ten':'nine'} cards. Community holds nine. The year and headline come from crypto history. The result affects your game credits and position. Every player can replay the draw from the signed rolls.</p>
 ${deckButton(boardFor(view).find(t=>t.cards), 'Browse both decks')}
 <h4>Special spaces</h4>
 ${view.route?'<p>Income Tax Due costs 10% of your cash, rounded up and capped at 100 credits. The Gas Fee costs 75 credits. Both payments go to the bank.</p>':''}
 <p>The Moon is a safe stop. The Rocket to the Moon card flies you straight there, with no mining reward. The SEC sends you to Cold Storage. So can Exchange Freeze${view.order?" and Lose Keys":""}. ${view.route?'Roll an even total to leave.':'Pay 25 to leave or roll an even total.'} An odd total costs one move. Pass or land on Block Reward to find a block and mine up to 45 credits from bank surplus.</p>
 <h4>Player pictures</h4>
 <p>Accounts supplies the robot and frame for each named player. Your public profile photo appears inside the frame. Guests use a silhouette. Robots are based on <a href="https://robohash.org/" target="_blank" rel="noopener noreferrer">Robohash Classic by Zikri Kader</a>, redrawn as vectors with changes and new parts under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>.</p>
 <h4>3D camera</h4>
 <p>Drag to orbit. Scroll or pinch to zoom. Shift-drag or move two fingers to pan. Reset view returns to the table. The angle button toggles overhead view. When WebGL 2 is unavailable, a 2D version of the same game opens.</p>
 ${
   practiceOnly()
     ? `<h4>Offline practice</h4>
 ${homeFrame ? '<p>Use New game → Host LAN or Join LAN to play with two to four people on your network. Share the connection files privately. LAN tables use nicknames and earn no rewards.</p>' : ''}
 <p>Play against up to three local computer players with simulated balances. Choose Resume solo game on this device to continue a saved match.</p>
 ${btn('offline', homeFrame ? 'Play offline in Home' : 'Offline play and installation', 'download', 'wide')}`
     : `<h4>Private tables</h4>
 <p>In Home, use Invite up to three other accounts by name or open Contacts. Practice is unlimited. For a wallet game, choose any eligible token and set the ante. The assigned pieces, round count and token terms lock when you enter the waiting room. To change them, leave and invite again.</p>
 ${window.cryptopolyEscrow?.oply ? `<h4>OPLY ranks &amp; inbox</h4>
 <p>In a free OPLY game, Coinopoly supplies 1,000 play credits per seat. Join without a deposit or Wallet approval. Everyone must finish and verify at least 10 fixed rounds, with one turn per player each round, lasting at least 10 minutes by chain time. Short games return all play credits and earn nothing.</p>
 <p>The pool of 1,000 OPLY per seat is divided in proportion to final net worth. There is no winner bonus. Your share goes straight to your personal inbox at @oply. Open OPLY ranks to check the amount. You only need to agree to the play rules and approve a Wallet transfer if you want to withdraw OPLY, give it as a gift or use your own OPLY for a game. Transfers to and from @ex are blocked.</p>
 <p>Only PoWeR Play games that meet these requirements count toward the leaderboard. Scores and game counts are public. Withdrawals, gifts, practice, solo, wallet games and early exits never affect your rank.</p>` : ''}
 <p>Everyone chooses Ready up before confirming the terms. Text chat stays on the table. Join voice shares your mic only when a peer joins. Use Mute to pause or Leave voice to release the mic. Connection codes are available for standalone practice.</p>
 <h4>Wallet game settlement</h4>
 <p>Game credits are separate from the ante. In a normal finish, properties sell automatically. Early exits use cash on hand. Trade shares and sell any remaining holdings first to realize their value. All players sign the closing state to split the entire pot in proportion to final balances.</p>
 <p>In a dispute, confirm the submitted balances or submit a newer checkpoint. Every replacement resets confirmations and starts a new five-minute window. Unconfirmed seats at expiry are abandoned and lose their shares.</p>
 <p>Solo and WebRTC practice use simulated tokens. ${TEST_NETWORK ? 'The PsiDE sandbox uses disposable test tokens.' : 'A live wallet table uses real funds and spending requires wallet approval.'}</p>`
 }
 ${btn('tiles', 'Explore all 40 spaces', 'layout-grid', 'wide')}${btn('close', session ? 'Back to game' : 'Back to menu', 'arrow-right', 'primary wide')}`,
  )
}
let saveChatPreferences
function settings() {
  modal(
    'settings',
    'Game settings',
    `
 ${idleSelect('idle-pref')}
 <label>Animation speed<select id="speed"><option value="1" ${speed === 1 ? 'selected' : ''}>Normal</option><option value=".45" ${speed === 0.45 ? 'selected' : ''}>Fast</option><option value="0" ${speed === 0 ? 'selected' : ''}>Instant</option></select></label>
 <label class="check"><input type="checkbox" id="fast" ${fast ? 'checked' : ''}>Quick computer turns</label>
 <label class="check"><input type="checkbox" id="sounds" ${!mute ? 'checked' : ''}>Sound effects</label>
 <section id="chat-safety"></section>
 ${session?.earn && !powered(session) ? '' : btn('mining', powered(session) ? 'Your mining details' : 'How mining works', 'cpu', 'wide')}
 ${offline ? btn('offline', homeFrame ? 'Play offline in Home' : 'Offline play and installation', 'download', 'wide') : globalThis.psiPreview && self === top && /^\/(alice|bob|carol|door)$/.test(location.pathname) ? '<p><a class="offline-link" target="_blank" rel="noopener" href="/play/">Open offline solo play</a> to install Coinopoly. This table stays here.</p>' : ''}
 <p>Space rolls the dice or ends your turn. Escape closes an open panel.</p>
 ${mine() && !session.paused && !view.maxRounds && !['over','order'].includes(view.phase) ? btn('resign','Resign game','flag','wide') : ''}
 ${btn('saveSettings', 'Save settings', 'check', 'primary wide')}${session ? btn('proof', 'Inspect signed game', 'shield-check', 'wide')+btn('exit', 'Exit and settle', 'log-out', 'wide') : ''}`,
  )
  saveChatPreferences=chatPreferences($('#chat-safety'))
}
let hall, groups,
  oplyAvailable = false,
  powerAvailable = false,
  invites,
  incoming,
  connecting,
  expireUI,
  selectedUser = ''
const met = new Set()
function contactButton(s) {
  if (!s?.introduction || !s.connected || !s.ready || s.recovery) return ''
  const people = s.introduction.accounts.map((user, i) => ({ user, i })).filter((x) => x.i !== s.me)
  return (
    '<div class="contact-list">' +
    people
      .map(({ user, i }) => {
        const yes = met.has(user)
        return btn(
          'contact',
          people.length === 1 ? (yes ? 'In contacts' : 'Add contact') : '@' + html(user),
          yes ? 'user-round-check' : 'user-round-plus',
          'contact-button',
          `data-id="${i}" title="Add @${html(user)} to Contacts" ${yes ? 'disabled' : ''}`,
        )
      })
      .join('') +
    '</div>'
  )
}
function connectionStatus(text) {
  const target = $('#introWait')
  if (target) target.textContent = text
}
function cancelPending() {
  clearTimeout(expireUI)
  if (connecting || incoming) {
    invites?.cancel()
    groups?.cancel()
  }
  connecting = null
  incoming = null
}
function failIntroduction(reason) {
  if (page === 'invite' || page === 'connect' || connecting || incoming) {
    const table = lobby
    if (table && !table.ready && !table.accepted[table.me]) {
      lobby = null
      table.close()
    }
    cancelPending()
    if (page === 'connect' || page === 'invite') closeDialog()
  }
  toast(reason)
}
function rewardPending(s) {
  return (
    s?.earn &&
    s.work.status !== 'ineligible' &&
    !['settled','cancelled'].includes(s.room?.status)
  )
}
async function startDock() {
  const wallet = window.cryptopolyEscrow
  oplyAvailable = !!(wallet?.enroll && wallet.attest)
  powerAvailable = !!(
    oplyAvailable &&
    (TEST_NETWORK || (NATIVE_POWER && wallet.prove && wallet.workRound && (await wallet.workRound().catch(() => null))))
  )
  const callbacks = {
    onChatWarning: (user,n) => {
      if(!chatBlocks.blocked('@'+user))toast('@'+user+' · '+warningText(n))
    },
    onSeat: (user,code,expires) => hall?.request(user,code,expires),
    onInvite: (offer) => {
      if (
        practiceOnly() ||
        localLink ||
        (localSetup(setupMode) && page === 'new') ||
        lobby ||
        incoming ||
        (!offer.earn && !offer.openingRoll) ||
        (offer.earn && (!oplyAvailable || (powered(offer) && !powerAvailable))) ||
        connecting ||
        resuming ||
        moving ||
        working ||
        oplyPending() ||
        (page && page !== 'new' && !(page==='hall' && !hall?.stakeBusy?.() && (offer.stakeId || hall?.expects(offer.from)))) ||
        (session && !session.local && !session.finished) ||
        rewardPending(session) ||
        (session?.funded &&
          !(session.room?.claimed & (1 << session.me)) &&
          Number(session.room?.payouts?.[session.me]) !== 0)
      )
        return false
      incoming = offer
      if (offer.stakeId) {
        // A public invite addresses a paid roster. Verify it before changing
        // the current view, then verify it again on explicit acceptance.
        paidTable(wallet, invites.account, offer.stakeId, offer.accounts || [offer.from,invites.account], offer)
          .then(()=>{
            if(incoming!==offer)return
            if(page && page!=='new' && (page!=='hall' || hall?.stakeBusy?.())) throw Error('Finish the current action and reconnect.')
            showInvitation()
          }).catch(()=>{if(incoming===offer)cancelPending()})
      } else {
        hall?.invited()
        showInvitation()
      }
    },
    onStatus: connectionStatus,
    onDecline: (account, why) => failIntroduction(why || 'Invitation ended.'),
    onError: (e) => failIntroduction(e.message),
    onMesh: async (mesh) => {
      const pending = connecting
      if (!pending?.group || page !== 'connect') return mesh.close()
      try {
        const game = await groupTable(mesh, {
          piece,
          callbacks: peerCallbacks,
          rewards: mesh.config.earn ? wallet : undefined,
          escrow: mesh.config.funded ? pending.paidWallet || wallet : undefined,
        })
        if (pending !== connecting || page !== 'connect') return game.close()
        lobby = game
        connecting = game
        if (game.ready) lobbyPage()
      } catch (e) {
        mesh.close()
        failIntroduction(e.message)
      }
    },
  }
  invites = await invitations(callbacks)
  if(!chatSync.managed && invites?.account)chatBlocks.scope(invites.account)
  groups = await groupInvites(callbacks)
  const canPlay=()=>!resuming && !lobby && !incoming && !connecting && !localLink && !moving && !working && !oplyPending() &&
    (!session || session.local || session.finished) && !rewardPending(session) && (!session?.funded ||
      (['settled','cancelled'].includes(session.room?.status) && (session.room.claimed & (1 << session.me) || Number(session.room.payouts?.[session.me])===0)))
  hall=publicLobby({
    inbox:invites, wallet, html, modal, notify:toast, canPlay,
    async connectStake(row,asset) {
      if(!canPlay() || practiceOnly() || row.accounts[0]!==invites.account || page!=='hall')
        throw Error('Open your paid table through Lobby.')
      const names=row.accounts.slice(1)
      const opts=paidOptions(row)
      const paidWallet=await paidTable(wallet,invites.account,row.id,row.accounts,opts)
      if(!canPlay() || page!=='hall' || practiceOnly())return
      if(names.length>1){
        connectingPage({...opts,group:true,accounts:row.accounts,stakeId:row.id,asset,paidWallet},names.join(', @'),false)
        try { await groups.send(names,opts,row.id) } catch(e){failIntroduction(e.message)}
      } else {
        const target=lobby=protocol.peer({...opts,name:'@'+invites.account,piece,escrow:paidWallet},peerCallbacks)
        target.asset=asset
        connectingPage(target,names[0],false)
        try { await invites.send(names[0],target,row.id) } catch(e){failIntroduction(e.message)}
      }
    },
    async recoverStake(id){
      if(!id || practiceOnly())throw Error('Connect through Home to recover a table.')
      if(session?.sessionId===id && session.funded){await session.refresh();settlement();return}
      if(!canPlay())throw Error('Finish your current table first.')
      const found=protocol.backups().find(item=>item.session===id)
      if(found) await recover(found.bundle)
      else recoveryMenu()
    },
    accountChanged(count){
      const badge=$('#hall-open em')
      badge.hidden=!count
      badge.textContent=count
    },
    manual:()=>newTable('host'),
    play:async players=>{
      if(!canPlay() || practiceOnly()) throw Error('Close the current table before inviting players.')
      newTable('account')
      if(!$('#opponent') || page!=='new' || payment!=='practice') throw Error('Open a practice game to invite players.')
      $('#opponent').value=players.join(', ')
      await setup()
    },
  })
  refreshSocial(session)
  const route = path=>{
    if(!['','hall','new'].includes(page))return
    hall.route(path)
  }
  window.cryptopolyDock?.onRoute?.(route)
  window.addEventListener('hashchange',()=>route(location.hash))
  route(location.hash)
}
function piecesMarkup() {
  return `<div class="piece-picker"><strong>Choose your piece</strong><div class="piece-row" role="group" aria-label="Game piece">${pieces.map((name, i) => btn('piece', `<img src="${pawnPictures()[i]}" width="65" height="65" alt="">${name}`, '', 'piece-choice' + (i === piece ? ' selected' : ''), `data-id="${i}" aria-pressed="${i === piece}"`)).join('')}</div></div>`
}
function powered(s) { return !!s?.earn && s.power !== false && s.allSeatBits !== 0 }
function oplyNotice(power, rounds) {
  return `<section class="power-notice"><div>${oplyIcon}<strong>${power ? 'PoWeR Play · Ranked OPLY' : 'Free OPLY'}</strong></div>
    <p>1,000 play credits per seat. No deposit or Wallet approval. Your share of the pool goes to your OPLY inbox in proportion to final net worth.</p>
    <p>Play for at least 10 minutes by chain time. Complete at least 10 fixed rounds with a turn for each player, then sign the result. ${power ? 'Eligible games count toward the leaderboard.' : 'Leaderboard scores require a separate PoWeR Play game.'}</p>
    <p class="oply-short" role="status" ${rounds >= 10 ? 'hidden' : ''}>Short game · No OPLY or score. Play credits return to the game.</p>
    ${power ? `<p>Everyone mines every roll in parallel. Up to 6 CPU workers per player can increase heat and battery use. Pause or stop anytime. ${TEST_NETWORK ? 'Test ledger only. No real PSI is mined.' : 'You keep your own PSI. Each roll submits a proof per account. Network costs may apply.'}</p>` : ''}
  </section>`
}
function oplyTime(s) {
  if (s.shortGame || s.maxRounds < 10) return 'Short game · No OPLY'
  const left = s.rewardRemaining?.()
  if (left == null) return '10 min required'
  const sec = Math.max(0, Math.ceil(left/1000))
  return sec ? `${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')} to 10 min` : '10 min reached'
}
function updateOplyClocks(s) {
  const clocks = document.querySelectorAll('[data-oply-clock]')
  if (!clocks.length) return
  const text = oplyTime(s)
  for (const clock of clocks) if (clock.textContent !== text) clock.textContent = text
}
function updateMining() {
  const target = $('#minerReceipt')
  if (target && session && page === 'mining')
    target.innerHTML = miningView({ ...session, earn: powered(session), paused: session.powerPaused }, TEST_NETWORK, { html, row, num, short })
}
async function showMining() {
  const s = session
  modal('mining', 'Mining & game security',
    '<div id="minerReceipt"></div>' + miningGuide +
    (powered(s) && !TEST_NETWORK ? btn('mining', 'Refresh credited work', 'refresh-cw', 'wide') : '') +
    btn('close', session ? 'Return to table' : 'Back to menu', 'arrow-right', 'wide'))
  updateMining()
  if (powered(s) && !TEST_NETWORK && !s.finished) {
    try {
      await s.refresh(true)
      if (session === s) updateMining()
    } catch {
      if (session === s && page === 'mining') toast('Could not refresh mining details. Showing the latest available record.')
    }
  }
}
function powerStatus() {
  const s = session,
    el = $('#powerStatus')
  el.hidden = !s?.earn
  if (el.hidden) return
  const w = s.work,
    ongoing = ['active', 'finishing'].includes(w.status)
  const stamp = [s.sessionId, w.status, w.verified, w.total, s.powerPaused, s.shortGame].join('/')
  if (stamp === el.dataset.stamp) return
  el.dataset.stamp = stamp
  if (!powered(s)) {
    el.innerHTML = `<button class="quiet miner-open" data-do="exit" title="View OPLY eligibility">${oplyIcon}<b>OPLY</b><span data-oply-clock>${oplyTime(s)}</span></button>`
    return
  }
  el.innerHTML = `<button class="quiet miner-open" data-do="mining" title="View mining and game security">${I('cpu',16)}<b>${w.status === 'ineligible' ? 'Stopped' : s.powerPaused && ongoing ? 'Paused' : 'PoWeR Play'}</b> · ${w.verified}/${w.total} proofs ${I('chevron-right',14)}</button>${ongoing ? btn('pauseWork', s.powerPaused ? 'Resume' : 'Pause', '', 'quiet') : btn('exit', 'Details', '', 'quiet')}`
}
function rewardSettlement() {
  const s = session,
    w = s.work,
    room = s.room
  const settled = room?.status === 'settled'
  const closed = s.evidence?.final
  const complete = view.phase === 'over',
    vote = s.exitVotes[s.me],
    other = s.exitVotes.some((v, i) => v && i !== s.me)
  const power = powered(s)
  const amounts = settled ? room.payouts ?? s.payoutUnits : s.payoutUnits
  const shortGame = s.shortGame || s.maxRounds < 10 || (settled && amounts?.every(n => BigInt(n) === 0n))
  const amount = i => shortGame ? '0.00' : amounts?.[i] !== undefined ? formatUnits(amounts[i], 2) : '—'
  const current = w.status
  const labels = {
    waiting: 'Waiting for players',
    active: power ? 'Collecting roll proofs' : complete ? 'Waiting for signatures' : 'In play',
    finishing: 'Verifying completion',
    ready: 'All players signed',
    settling: 'Submitting proofs',
    settled: 'Proofs verified',
    ineligible: 'No OPLY issued',
    error: 'Submission failed',
  }
  const heading = settled ? 'Final payouts' : complete ? 'Game over' : power ? 'PoWeR Play' : 'Free OPLY'
  let content = `<div class="connected">${oplyIcon} ${power ? 'Ranked OPLY' : 'OPLY'} · Free entry</div>`
  if (complete)
    content += `<h3>${view.winner === null ? 'Tie game' : view.winner === s.me ? 'You win!' : name(view.winner) + ' wins!'}</h3>`
  if (shortGame)
    content += '<p class="oply-short">Short game · No OPLY or score. A full game takes at least 10 fixed rounds and 10 minutes by chain time. All play credits return to the game.</p>'
  else if (!complete && !settled)
    content += `<p>Finish every round together. The chain confirms game length. <strong data-oply-clock>${oplyTime(s)}</strong></p>`
  content +=
    (power ? row(labels[current] || 'Roll proofs', w.verified + ' / ' + w.total) : row('Game status', labels[current] || 'Checking result')) +
    `<div class="pay-header"><span>Player</span><span>${complete ? 'Net worth' : 'Cash'}</span><span>${settled ? 'Inbox' : 'Estimate'} · OPLY</span></div>` +
    view.players
      .map(
        (p, i) =>
          `<div class="payout"><span>${avatar(i, 34)}${name(i)}</span><span>${num(p.balance)}</span><b>${current === 'ineligible' ? '0' : amount(i)}</b></div>`,
      )
      .join('')
  if (w.error) content += warn(html(w.error))
  if (settled) {
    if (!shortGame && amounts?.[s.me] !== undefined) {
      if (power) {
        const net = BigInt(amounts[s.me]) - BigInt(s.anteUnits)
        const sign = net > 0n ? '+' : net < 0n ? '−' : ''
        content += row('Your match net', sign + formatUnits(net < 0n ? -net : net, 2) + ' OPLY')
      }
      content += Number(amounts[s.me]) > 0
        ? `<p class="oply-award"><strong>${amount(s.me)} OPLY added to your inbox.</strong> Withdraw any time from OPLY ranks.</p>`
        : '<p>No OPLY earned this match.</p>'
    }
    if (power) content += `<p>${TEST_NETWORK ? 'This test ledger uses disposable OPLY. No real PSI is mined.' : 'Your mining credit follows your own work. Collect any PSI due in PoWeR Play after the round closes.'}</p>`
    content += btn('new', 'New game', 'plus', 'primary wide') + btn('leaders', 'OPLY ranks', 'trophy', 'wide')
  } else {
    if (!closed) {
      if (!complete && current !== 'ineligible')
        content += warn('Ending early cancels the game payout. There is no ante to lose.')
      if (vote) content += warn('Waiting for all players to sign.')
      else if (s.connected) {
        content += btn(
          'agree',
          other ? 'Agree to exit' : complete ? 'Sign final result' : 'Request joint exit',
          'handshake',
          'primary wide',
        )
        if (other && !complete) content += btn('declineExit', 'Keep playing', 'play', 'wide')
      }
    } else if (current === 'ready' || current === 'error')
      content += btn('settle', power ? 'Submit roll proofs' : 'Submit result', 'file-check-2', 'primary wide')
    if (power && ['active', 'finishing'].includes(current)) {
      content +=
        `<p>${s.powerPaused ? 'Your mining is paused.' : closed ? 'Keep this tab open while everyone finishes mining and signs the proofs.' : 'Everyone mines each roll while play continues.'} Stopping cancels the table’s OPLY reward. You keep any native work already credited.</p>` +
        btn('pauseWork', s.powerPaused ? 'Resume CPU work' : 'Pause CPU work', '', 'wide') +
        btn('stopWork', 'Stop work & forfeit OPLY', 'x', 'wide')
    }
    if (current === 'ineligible' && (closed || !s.connected))
      content += btn('new', 'New game', 'plus', 'primary wide')
    else if (current !== 'ineligible')
      content += btn('refresh', 'Refresh result', 'refresh-cw', 'wide')
  }
  if (power) content += btn('mining', 'Your mining details', 'cpu', 'wide')
  content += btn('download', 'Export proof', 'download', 'wide')
  if (page === 'exit' && dialog.open) {
    const el = $('.modal-body'),
      pos = el.scrollTop
    const key = `${current}-${w.verified}-${vote}-${other}-${settled}-${s.powerPaused}-${closed}-${complete}-${s.connected}-${shortGame}-${amounts}`
    if (el.dataset.key === key) return
    el.dataset.key = key
    $('#heading').textContent = heading
    el.innerHTML = content
    el.scrollTop = pos
  } else modal('exit', heading, content)
}

function showInvitation() {
  const offer = incoming
  if (!offer) return
  const funding = offer.funded
  const muted=(offer.accounts || [offer.from]).map(n=>'@'+n).filter(chatBlocks.blocked)
  modal(
    'invite',
    offer.stakeId ? 'Your paid table is ready' : 'Game invitation',
    `
    <div class="invited"><i>${I('mail', 25)}</i><div><strong>@${html(offer.from)}</strong><small>${offer.stakeId ? 'Paid table' : 'Private table'} · ${lengthText(offer.maxRounds)} · ${offer.accounts?.length || 2} seats</small></div></div>
    ${offer.group ? row('Invited', offer.accounts.map((n) => '@' + html(n)).join(' · ')) : ''}
    ${offer.earn ? oplyNotice(powered(offer),offer.maxRounds) : row(funding ? (TEST_NETWORK ? 'Test ante' : 'Ante') : 'Practice ante', `<span id="offerCost">${funding ? 'Checking token #' + offer.tokenId : html(anteText(offer))}</span>`)}
    ${muted.length?warn('Chat and voice blocked for '+html(muted.join(', '))+'. You can still play together.'):''}
    <p id="offerDetails">Only join if you recognize the host. Joining starts a direct connection and may share network details.</p>
    ${piecesMarkup()}
    <p>${offer.stakeId ? 'Your deposit is in escrow. Confirming this roster uses the same ante. No further payment is required.' : 'Joining reserves your seat. All players review the terms before the game starts.'+(funding ? ' You approve your transfer separately.' : '')}</p>
    ${session?.evidence?.sequence && !session.finished ? warn('Joining replaces your local practice match.') : ''}
    <div class="join-actions">${btn('declineInvite', 'Decline', 'x')}${btn('joinInvite', 'Join room', 'arrow-right', 'primary', funding ? 'disabled' : '')}</div>
  `,
  )
  if (funding)
    window.cryptopolyEscrow
      .token(offer.tokenId)
      .then((t) => {
        if (incoming !== offer || page !== 'invite') return
        if (!t.eligible) throw Error(t.reason || 'This token cannot be used.')
        $('#offerCost').textContent = anteText({ ...offer, asset: t }) + ' · #' + t.id
        if (isOply(t)) $('#offerCost').insertAdjacentHTML('afterbegin', oplyIcon)
        $('#offerDetails').textContent =
          'Issuer @' +
          t.issuer +
          ' · ' +
          t.precision +
          ' decimals. ' +
          (isOply(t) ? 'OPLY transfers do not affect your rank. ' : '') +
          'Joining shares WebRTC network details with the players.'
        $('[data-do=joinInvite]').disabled = false
      })
      .catch((e) => {
        if (incoming === offer && page === 'invite') $('#offerCost').textContent = e.message
      })
}
function connectingPage(s, account, guest) {
  connecting = s
  const timeout = guest && !s.group ? 35000 : 120000
  expireUI = setTimeout(() => {
    if (
      (connecting === s || (s.group && connecting === lobby && lobby?.group)) &&
      !connecting?.ready
    )
      failIntroduction('Connection timed out. Try a new invitation.')
  }, timeout)
  modal(
    'connect',
    guest ? 'Joining room' : 'Private invitation',
    `
    <div class="invited"><i>${I('radio', 26)}</i><div><strong>@${html(account)}</strong><small id="introWait" role="status">${guest ? 'Accepting invitation…' : 'Sending invitation…'}</small></div></div>
    ${row('Seats', (s.accounts?.length || 2) + ' · invite only')}${row('Game length', lengthText(s.maxRounds))}${row(s.earn ? (powered(s) ? 'PoWeR Play' : 'OPLY') : s.funded ? 'Ante' : 'Practice ante', html(anteText(s)))}
    <p>${guest ? 'Checking the account, game keys and WebRTC connection.' : 'Ask each player to open Coinopoly in Home. The invitation expires after 90 seconds.'} ${s.stakeId ? 'Your ante is already in escrow.' : 'No funds have moved.'}</p>
    ${btn('close', guest ? 'Leave room' : 'Cancel invite', 'x', 'wide')}`,
  )
}
const peerCallbacks = {
  createPower,
  verifyPower,
  onChange: changed,
  createSocial: (pc, s, send) =>
    createSocial(pc, s, send, {
      notice: toast, changed: () => refreshSocial(s),
      handleCommand: (text,input) => runInput(s,text,input),
      badge: i => playerBadge(i, s.pieces[i], seatIcon(s, i, !practiceOnly()), chatBadgeSize),
    }),
}
async function joinInvite() {
  const offer = incoming
  if (!offer || !invites) return
  const asset = offer.funded ? await window.cryptopolyEscrow.token(offer.tokenId) : null
  const paidWallet=offer.stakeId ? await paidTable(window.cryptopolyEscrow,invites.account,offer.stakeId,
    offer.accounts || [offer.from,invites.account],offer) : undefined
  if (incoming !== offer || page !== 'invite') return
  incoming = null
  if (offer.group) {
    connectingPage({ ...offer, asset, paidWallet }, offer.from, true)
    try {
      await groups.accept(offer)
    } catch (e) {
      failIntroduction(e.message)
    }
    return
  }
  const table = (lobby = protocol.peer(
    {
      name: '@' + invites.account,
      piece,
      maxRounds: offer.maxRounds,
      ...(offer.openingRoll ? {openingRoll:true,idleSeconds:offer.idleSeconds}:{}),
      ante: offer.ante,
      token: offer.token,
      tokenId: offer.tokenId,
      earn: offer.earn,
      ...(offer.earn ? { power: powered(offer) } : {}),
      rewards: offer.earn ? window.cryptopolyEscrow : undefined,
      escrow: offer.funded ? paidWallet || window.cryptopolyEscrow : undefined,
    },
    peerCallbacks,
  ))
  if (asset) table.asset = asset
  connectingPage(table, offer.from, true)
  try {
    await invites.accept(offer, table)
  } catch (e) {
    failIntroduction(e.message)
  }
}
let localLink
let profile = ''
const practiceOnly = () => offlineApp || inOfflineFrame || (homeFrame && !navigator.onLine)
const localSetup = (mode) => mode === 'lanHost' || mode === 'lanJoin'
function closeLocalSetup() {
  const link = localLink
  localLink = undefined
  link?.close()
}
function localFileInput(id, title) {
  return `<label>${title}<textarea id="${id}" placeholder="Paste a local code or open a file" maxlength="64000" spellcheck="false"></textarea></label>
    <label class="lan-file">${I('file-check-2', 16)} Open code file<input type="file" accept="text/plain,.txt" data-local-code="${id}" aria-label="Open code file"></label>`
}
const lengthText = n => n ? n+(n === 1 ? ' round' : ' rounds') : 'Last player standing'
function finishOptions(old,earn=false){
  if (earn) return `<label>Rounds<input type="number" id="rounds" min="1" max="32" value="${html(old.rounds || 12)}"></label>`
  return `<label>Game length<select id="finish"><option value="last">Last player standing</option><option value="limit" ${old.rounds?'selected':''}>Fixed rounds</option></select></label>`
}
function gameRules(old){
  return `<div class="fields">${idleSelect()}<label id="limit" ${old.rounds?'':'hidden'}>Rounds<input type="number" id="rounds" min="1" max="32" value="${html(old.rounds||'')}"></label></div>
    <p class="clock-help">The countdown appears after one minute without a move, chat or proposal. Offers expire in 30 seconds.</p>`
}
function bindLength(){
  const finish = $('#finish')
  if(finish) finish.onchange=()=>{
    const fixed=finish.value==='limit'
    $('#limit').hidden=!fixed
    $('#rounds').value=fixed?'12':''
  }
}
function chooseLocal(mode, old) {
  const guest = mode === 'lanJoin'
  const button = (value, label) => btn('mode-' + value, label, '', mode === value ? 'selected' : '')
  modal(
    'new',
    'Local network game',
    `
    <div class="segments">${button('solo', 'Solo')}${button('lanHost', 'Host LAN')}${button('lanJoin', 'Join LAN')}</div>
    <p>Use the same Wi-Fi or Ethernet network. Share one invite and answer per guest by file or clipboard. Setup expires in 15 minutes.</p>
    <div class="connected">${I('users-round')} Practice only · No wallet, points or mining</div>
    ${piecesMarkup()}
    <label>Nickname<input id="name" maxlength="26" autocomplete="off" value="${html(old.name ?? (keyname === 'You' ? profile : keyname))}" placeholder="${guest ? 'Guest' : 'Host'}"></label>
    <p>Other players see this nickname. It’s unverified, even if you use your Home name.</p>
    ${guest ? localFileInput('lanInvite', 'Invite from host') : `<div class="fields"><label>Players<select id="lanCount"><option>2</option><option>3</option><option>4</option></select></label>${finishOptions(old)}</div>${gameRules(old)}`}
    ${btn('lanStart', guest ? 'Create answer' : 'Create invites', 'radio', 'primary wide')}
    <p>Everyone starts with 1,000 simulated credits. Keep the table open while playing. Your saved solo game is separate.</p>`,
  )
  bindLength()
}
function showConnections(link) {
  const node = $('#lanStatus')
  if (link !== localLink || !node) return
  node.innerHTML = link.names
    .map((name, i) =>
      row(
        html(name || 'Seat ' + (i + 1)),
        i === link.me ? 'You' : link.connected[i] ? 'Connected' : name ? 'Connecting…' : 'Waiting',
      ),
    )
    .join('')
}
async function startLocal() {
  if (page !== 'new' || !homeFrame || !localSetup(setupMode) || localLink) return
  const guest = setupMode === 'lanJoin'
  const link = lan(
    {
      name: $('#name').value.trim() || (guest ? 'Guest' : 'Host'),
      piece,
      count: Number($('#lanCount')?.value || 2),
      requireCircuit:true,
      maxRounds: Number($('#rounds')?.value || 0),
      ...(!guest ? {openingRoll:true,idleSeconds:rememberIdle(Number($('#idleSeconds').value))}:{}),
    },
    {
      ...peerCallbacks,
      onStatus: showConnections,
      onTable(game) {
        if (localLink !== link) return game.close()
        localLink = undefined
        lobby = game
        if (game.ready) lobbyPage()
        else modal('lobby', 'Checking connections', '<p>Confirming each player’s signed table…</p>')
      },
      onError(e) {
        if (localLink === link || lobby?.lan) {
          closeDialog()
          error(e)
        }
      },
    },
  )
  localLink = link
  const submit = $('[data-do=lanStart]')
  submit.textContent = 'Preparing connection…'
  let codes
  try {
    const raw = guest ? [await link.join(await expandManual($('#lanInvite').value))] : await link.host()
    codes = await Promise.all(raw.map(compressManual))
  } catch (e) {
    if (link === localLink) {
      closeLocalSetup()
      submit.textContent = 'Try again'
      throw e
    }
    return
  }
  if (link !== localLink) return
  modal(
    'lan',
    guest ? 'Return your answer' : 'Invite local players',
    `
    <div class="connected">${I('radio')} LAN practice · ${link.count} players · ${lengthText(link.maxRounds)}</div>
    <div id="lanStatus" aria-live="polite"></div>
    <p>${guest ? 'Send your answer back to the host and keep this screen open.' : 'Give each guest a different invite. Ask them to choose Join LAN and send their answer back.'}</p>
    ${codes
      .map(
        (
          code,
          i,
        ) => `<div class="lan-code"><label>${guest ? 'Your answer' : 'Invite for seat ' + (i + 2)}
      <textarea id="localCode${i}" readonly spellcheck="false">${html(code)}</textarea></label>
      ${btn('copyLan', 'Copy', 'copy', 'quiet', 'data-id="' + i + '"')}${btn('fileLan', 'Save file', 'download', 'quiet', 'data-id="' + i + '"')}</div>`,
      )
      .join('')}
    ${guest ? '' : localFileInput('lanAnswer', 'Answer from a guest') + btn('applyLan', 'Connect guest', 'link-2', 'primary wide')}
    <p>Only share codes privately. Your browser may ask for local network access.</p>`,
  )
  showConnections(link)
}
async function shareLocal(id, save) {
  const field = $('#localCode' + id)
  if (!field || !localLink) return
  if (!save) {
    field.select()
    try {
      await navigator.clipboard.writeText(field.value)
      toast('Copied')
    } catch {
      toast('Code selected. Use Copy or save a file.')
    }
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([field.value], { type: 'text/plain' }))
  a.download =
    'Coinopoly-' + (localLink.me ? 'answer-' + (localLink.me + 1) : 'invite-' + (id + 2)) + '.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
async function applyLocal() {
  const field = $('#lanAnswer')
  const link = localLink
  if (!link || !field) return
  const seat = await link.connect(await expandManual(field.value))
  if (link === localLink) {
    field.value = ''
    toast('Received seat ' + (seat + 1) + ' · Checking local connections')
  }
}
document.addEventListener('change', async (e) => {
  const input = e.target
  if (!input.dataset.localCode) return
  const file = input.files?.[0],
    field = document.getElementById(input.dataset.localCode)
  if (!file || !field) return
  input.value = ''
  try {
    if (file.size > 64000) throw Error('Choose a local code file smaller than 64 KB.')
    field.value = await file.text()
    field.focus()
  } catch (e) {
    error(e)
  }
})

function newTable(mode = 'solo') {
  if (localSetup(mode) ? !homeFrame : practiceOnly() && mode !== 'solo') return
  if (
    session?.funded &&
    (!session.finished ||
      !['settled', 'cancelled'].includes(session.room?.status) ||
      (!(session.room?.claimed & (1 << session.me)) &&
        Number(session.room?.payouts?.[session.me]) > 0))
  ) {
    settlement()
    toast('Resolve this escrow before starting another game.')
    return
  }
  if (rewardPending(session)) {
    settlement()
    toast('Finish or exit your OPLY game first.')
    return
  }
  if (
    session && !session.local &&
    !session.finished &&
    !session.recovery &&
    !(session.earn && session.work.status === 'ineligible' && !session.connected)
  ) {
    settlement()
    toast('Exit the current match before starting another table.')
    return
  }
  if (lobby?.accepted[lobby.me] || lobby?.busy) {
    lobbyPage()
    return
  }
  if (lobby) {
    lobby.close()
    lobby = null
  }
  cancelPending()
  signal = ''
  if ($('input#opponent')) selectedUser = $('#opponent').value
  const old = { rounds: $('#rounds')?.value, name: $('#name')?.value }
  if (page !== 'new' || (setupMode === 'solo' && mode !== 'solo')) payment = 'practice'
  if (mode !== 'account' && ['oply','earn'].includes(payment)) payment = 'practice'
  closeLocalSetup()
  setupMode = mode
  if (localSetup(mode)) {
    payment = 'practice'
    return chooseLocal(mode, old)
  }
  const online = mode !== 'solo',
    named = mode === 'account',
    earn = named && ['oply','earn'].includes(payment),
    guest = mode === 'join',
    funded = online && payment === 'sandbox',
    escrow = practiceOnly() ? null : window.cryptopolyEscrow
  const label = (id, t, ic) => btn('mode-' + id, t, ic, mode === id ? 'selected' : '')
  modal(
    'new',
    named ? 'Invite players' : 'New game',
    `
    ${
      practiceOnly() && homeFrame
        ? `<div class="segments">${label('solo', 'Solo', 'bot')}${label('lanHost', 'Host LAN', '')}${label('lanJoin', 'Join LAN', '')}</div>
      <div class="connected">${I('user-round')} ${profile ? '@' + html(profile) : 'Guest'} · Offline practice</div>`
        : offlineApp
          ? '<div class="connected">' + I('bot') + ' Offline solo · Local computer players</div>'
          : `<div class="segments ${invites ? 'with-dock' : ''}">${label('solo', 'Solo', 'bot')}${invites ? label('account', 'Invite', 'user-round-plus') : ''}${label('host', invites ? 'Manual host' : 'Host', 'radio')}${label('join', invites ? 'Manual join' : 'Join', 'link-2')}</div>`
    }
    ${invites && !practiceOnly() ? btn('hall','Lobby · Post an ante or join a game','users-round','wide lobby-shortcut') : ''}
    ${homeFrame && !practiceOnly() && mode === 'solo' ? btn('mode-lanHost', 'Play on the local network', 'radio', 'wide lan-open') : ''}
    ${
      named
        ? `<div class="host-identity">${I('shield-check', 16)} Signed in as <strong>@${html(invites.account)}</strong><span>Private table</span></div>
     <label>Invite 1–3 accounts · separate with commas</label><div class="address"><span>@</span><input id="opponent" placeholder="bob, carol, door" autocomplete="off" maxlength="81" aria-label="Account name" value="${html(selectedUser)}">${btn('chooseContact', 'Contacts', 'contact-round')}</div><div id="contactChoices"></div>`
        : ''
    }
    ${piecesMarkup()}
    ${
      online
        ? `${named ? '' : `<p>Share your WebRTC codes privately. A display name is unverified.</p><label>Display name<input id="name" maxlength="24" value="${html(old.name ?? (keyname === 'You' ? '' : keyname))}" placeholder="${guest ? 'Player 2' : 'Player 1'}"></label>`}
      <div class="fields"><label>Table type<select id="payment"><option value="practice">Free practice</option>${named && oplyAvailable ? `<option value="oply" ${payment === 'oply' ? 'selected' : ''}>Free OPLY</option>` : ''}${named && powerAvailable ? `<option value="earn" ${payment === 'earn' ? 'selected' : ''}>Ranked OPLY · PoWeR Play</option>` : ''}<option value="sandbox" ${funded ? 'selected' : ''} ${escrow ? '' : 'disabled'}>${TEST_NETWORK ? 'PsiDE test wallet' : 'Wallet'}${escrow ? '' : ' · Home only'}</option></select></label>${guest ? '' : finishOptions(old,earn)}</div>`
        : `<label>Starting position<select id="preset"><option value="">Standard game</option><option value="ipo">Shares practice · BitShares, Hive and EOS</option></select></label><div class="fields"><label>Computer players<select id="count"><option value="2">1 opponent</option><option value="3">2 opponents</option><option value="4" selected>3 opponents</option></select></label>${finishOptions(old)}</div>
 <label>Strategy<select id="opponent"><option value="offline">Built-in · offline</option><option value="learned">${learnedBot.label}</option>${hasHomeAI() ? '<option value="ai">AI via Home</option><option value="watch">Watch AI vs AI</option>' : ''}</select></label>
 <p id="learned-note" hidden>Trained on 1,412 games played by three AI strategies. Runs entirely on this device.</p>
 ${localChatModel() ? '<div id="local-chat-option"><label class="chat-permission"><input type="checkbox" id="local-banter">Let local AI reply in table chat</label><p class="clock-help">'+localChatNote+'</p></div>' : ''}
 <h4>Choose your rivals</h4>
 <div id="lineup"></div>
 <p class="clock-help">Tap a portrait to browse all rivals. Open a bio for the story behind each character.</p>
 <div id="ai-picker" hidden>
 <div id="seat-choices"></div>
 <button id="ai-refresh" type="button" class="quiet">Share models</button>
 <p id="ai-note" role="status"></p>
 <div id="banter-option">
 <label class="chat-permission"><input type="checkbox" id="live-banter">Let selected models reply to table chat</label>
 <p class="clock-help">If enabled, the responding model can receive your message and the character’s nickname and position. Provider fees may apply. Otherwise replies run offline.</p>
 </div>
 </div>`
    }
    ${!guest&&!earn?gameRules(old):''}
    ${
      guest
        ? `<label>Invite from host<textarea id="invite" placeholder="Paste a manual invitation" spellcheck="false"></textarea></label>`
        : earn
          ? oplyNotice(payment === 'earn', Number(old.rounds || 12))
          : `<div class="fields stakes-fields"><label>${funded ? 'Settlement token' : 'Practice token'}${funded ? '<select id="token" disabled><option>Reading Wallet…</option></select>' : '<input maxlength="16" id="token" value="OPLY" placeholder="Token ticker">'} </label><label>${funded ? 'Ante per player' : 'Practice ante'}<input id="ante" inputmode="decimal" value="${funded ? '1' : '1000'}" maxlength="24"></label></div>
      ${funded ? `<label id="idField" hidden>Wallet token ID<input id="assetId" type="number" min="1" max="4294967295" step="1" placeholder="Token number"></label><div class="asset-details"><small id="assetHint"></small>${btn('balances', 'Show balances', 'wallet', 'quiet')}</div>` : ''}`
    }
    ${earn ? '' : funded ? (TEST_NETWORK ? '<div class="test-note">Test tokens only · Use the same ledger for all seats.</div>' : warn('Verify the issuer and amount. Playing risks your entire ante.')) : online ? '<p>Free practice uses simulated tokens and no CPU mining.</p>' : '<p>Solo uses simulated tokens. Shares practice starts with 80 shares and one node in each light-blue network, plus 595 credits.</p>'}
    ${session?.evidence?.sequence && !session.finished ? warn('A new game replaces this practice match. Export your proof first if you want a record.') : ''}
    ${!online && !session && saveAvailable ? warn('Starting a new solo game replaces the game saved on this device.') : ''}
    <div class="setup-buttons">${btn('start', named ? 'Send invitation' : online ? (guest ? 'Create answer' : 'Create invite') : 'Start game', named ? 'send-horizontal' : online ? 'link-2' : 'play', 'primary wide')}
    ${escrow ? btn('recover', 'Recover ' + testLabel + 'escrow', 'history', 'wide') : ''}</div>`,
  )
  if (funded && !guest) {
    void assetOptions($('#token')).catch(error)
  }
  if (earn) $('#rounds').oninput = e => {
    $('.oply-short').hidden = Number(e.target.value) >= 10
  }
  if (named && !old.rounds) $('#opponent').focus()
  bindLength()
  const strategy = $('select#opponent')
  if (strategy) {
    const updateModels = () => {
      if (!$('#ai-picker').hidden && !$('#ai-refresh').disabled) renderChoices()
    }
    const renderCast = () => lineup(updateModels, castBadge)
    $('#count').value=String(playerCount)
    renderCast()
    strategy.onchange = () => { renderCast(); refreshModels(false) }
    $('#count').onchange = () => {
      playerCount = Number($('#count').value)
      syncSelection()
      renderCast()
      updateModels()
    }
    $('#ai-refresh').onclick = () => refreshModels(true)
  }
}

let tableModels = [], discovery = 0
const seatPicker = i => i === 1 ? 'ai-model' : 'ai-model-' + i
function chosenModels() {
  return castNames().slice(0, Number($('#count').value)).map((_, i) =>
    tableModels.find(model => model.connection === $('#' + seatPicker(i))?.value))
}
function renderChoices() {
  const slots = $('#seat-choices'), start = dialog.querySelector('[data-do="start"]')
  const watching = $('select#opponent').value === 'watch'
  const old = new Map([...slots.querySelectorAll('select')].map(el => [el.id, el.value]))
  slots.replaceChildren()
  function update() {
    const models = chosenModels()
    start.disabled = !models.some(Boolean)
    for (const item of slots.querySelectorAll('small')) {
      item.textContent = modelTerms(models[Number(item.dataset.seat)])
    }
  }
  if (tableModels.length) {
    for (let i = watching ? 0 : 1; i < Number($('#count').value); i++) {
      const label = document.createElement('label')
      const select = document.createElement('select')
      const details = document.createElement('small')
      details.dataset.seat = i
      select.id = seatPicker(i)
      select.add(new Option('Built-in · offline', 'offline'))
      for (const m of tableModels) select.add(new Option(m.label, m.connection))
      const previous = old.get(select.id)
      if (tableModels.some(m => m.connection === previous)) select.value = previous
      select.onchange = update
      label.style.setProperty('--seat-color', colors[i])
      label.append('Seat ' + (i+1) + ' · ' + castNames()[i], select, details)
      slots.append(label)
    }
  }
  update()
}

async function refreshModels(request) {
  const epoch = ++discovery
  const picker = $('#ai-picker'), note = $('#ai-note')
  const button = $('#ai-refresh'), start = dialog.querySelector('[data-do="start"]')
  const strategy = $('select#opponent').value, watching = strategy === 'watch'
  const useAI = strategy === 'ai' || watching
  if ($('#local-chat-option')) {
    $('#local-chat-option').hidden=useAI
    if (useAI) $('#local-banter').checked=false
  }
  $('#learned-note').hidden = strategy !== 'learned'
  $('#banter-option').hidden = strategy !== 'ai'
  if (strategy !== 'ai') $('#live-banter').checked=false
  $('.piece-picker').hidden = watching
  for (const option of $('#count').options) {
    const n = Number(option.value)
    option.textContent = watching ? n + ' computer players' : (n - 1) + (n === 2 ? ' opponent' : ' opponents')
  }
  tableModels = []
  picker.hidden = !useAI
  start.disabled = useAI
  if (!useAI) {
    $('#seat-choices').replaceChildren()
    return
  }
  button.disabled = true
  for (const field of picker.querySelectorAll('select')) field.disabled = true
  note.textContent = request ? 'Waiting for Home…' : 'Looking for shared models…'
  try {
    const list = await homeModels(request)
    if (epoch !== discovery || !picker.isConnected) return
    tableModels = list
    renderChoices()
    note.textContent = list.length
      ? 'Assign at least one model. Each seat gets its own approval. Models receive the rules, all anonymous plays, current board and legal moves. Calls may cost money.' +
        (watching ? ' Start paused. Step once or run the current round for up to ' + watchLimit + ' moves.' : '')
      : 'Choose Share models to let Coinopoly see a chat model. Manage existing shares in AI.'
  } catch {
    if (epoch === discovery && picker.isConnected) {
      renderChoices()
      note.textContent = 'No model available. Sign in to Home, check your AI connections or play offline.'
    }
  } finally {
    if (epoch === discovery && picker.isConnected) {
      button.disabled = false
      button.textContent = tableModels.length ? 'Refresh models' : 'Share models'
    }
  }
}
function showProfile(user) {
  profile = validAccount(user) ? user : ''
  if(!chatSync.managed)chatBlocks.scope(profile)
  document.documentElement.dataset.homeProfile = profile
  void setPlayerIcon(profile, homeFrame && !inOfflineFrame && navigator.onLine)
}
chatGuard.subscribe(()=>{
  if(chatGuard.failed)toast('AI review paused. Unchecked chat stays hidden. Check Game settings.')
  if(!session)return
  for(const label of document.querySelectorAll('[data-chat-status]'))
    label.textContent=chatGuard.status
  for(const input of document.querySelectorAll('#chat-text,.writechat input'))
    input.placeholder=chatGuard.failed?'AI review paused · Settings':chatGuard.model?'AI checks text · /help':'Message the table or type /help'
})
onHomeAccountChange((user) => {
  if ($('#local-banter')) $('#local-banter').checked=false
  if (banter?.localAI) {
    banter.disable()
    if (session && page==='chat') openChat()
    else if (session) mountChat(session)
  }
  if(!chatSync.managed){
    chatGuard.configure(null)
    chatBlocks.scope(user)
  }
  if(page==='settings')closeDialog()
  if (homeFrame && !inOfflineFrame && user !== profile) {
    showProfile(user)
    if (!session) { paintWelcome(); void findSave() }
  }
  ++discovery
  tableModels = []
  if ($('select#opponent') && $('select#opponent').value !== 'learned') {
    $('select#opponent').value = 'offline'
    refreshModels(false)
  }
  if (opponents.length && !opponents.includes(learnedBot)) {
    pauseWatch()
    closeOpponents()
    if (session.local && !watch) banter=tableBanter(session,null,false,()=>false)
    panels()
    decision()
    schedule()
    toast('Home account changed. Model players have switched to built-in strategies.')
  }
})

async function setup() {
  if (localSetup(setupMode) || (practiceOnly() && setupMode !== 'solo')) return
  const maxRounds = Number($('#rounds')?.value ?? 12)
  const named = setupMode === 'account',
    guest = setupMode === 'join',
    online = setupMode !== 'solo',
    funded = online && payment === 'sandbox',
    earn = named && ['oply','earn'].includes(payment)
  if (earn && (!oplyAvailable || (payment === 'earn' && !powerAvailable)))
    throw Error('This OPLY table is unavailable on the current network.')
  const idleSeconds = $('#idleSeconds') ? rememberIdle(Number($('#idleSeconds').value)) : 0
  const rules = earn ? {} : {openingRoll:true, idleSeconds}
  const first = $('#token')
  const stake = guest
    ? {}
    : earn
      ? protocol.tableOptions({ earn: true, power:payment === 'earn', maxRounds })
      : await selectedStake(dialog, funded)
  if (first !== $('#token') || page !== 'new') return
  if (
    funded &&
    !guest &&
    isOply(stake.asset) &&
    stake.asset.balance !== null &&
    BigInt(stake.asset.balance.replace('.', '')) < BigInt(stake.anteUnits)
  )
    throw Error('Your Wallet needs more OPLY for this ante. Withdraw pending OPLY from OPLY ranks or choose a free game.')
  if (!online) {
    const strategy=$('select#opponent').value
    const models=['ai','watch'].includes(strategy)?chosenModels():null
    if(models&&!models.some(Boolean))throw Error('Share a model with Coinopoly first.')
    await solo(Number($('#count').value), maxRounds, stake.ante, stake.token, $('#preset').value,
      strategy!=='watch'&&(offlineApp||homeFrame), models,strategy,idleSeconds,!models && !!$('#local-banter')?.checked)
    return
  }
  const names = named
    ? $('#opponent')
        .value.toLowerCase()
        .split(/[,\s]+/)
        .filter(Boolean)
        .map((n) => n.replace(/^@/, ''))
    : []
  if (
    named &&
    (!names.length ||
      names.length > 3 ||
      new Set([...names, invites.account]).size !== names.length + 1)
  )
    throw Error('Invite one to three distinct accounts other than your own.')
  const recipient = names[0]
  if (!named) keyname = $('#name').value.trim()
  if (lobby) lobby.close()
  if (names.length > 1) {
    const cfg = protocol.tableOptions({
      ...stake,
      ...rules,
      maxRounds,
      escrow: funded ? window.cryptopolyEscrow : undefined,
    })
    selectedUser = names.join(', ')
    connectingPage(
      { ...cfg, group: true, accounts: [invites.account, ...names], asset: stake.asset },
      names.join(', @'),
      false,
    )
    try {
      await groups.send(names, cfg)
    } catch (e) {
      failIntroduction(e.message)
    }
    return
  }
  const target = (lobby = protocol.peer(
    {
      ...stake,
      ...rules,
      rewards: earn ? window.cryptopolyEscrow : undefined,
      name: named ? '@' + invites.account : keyname,
      piece,
      maxRounds,
      escrow: funded ? window.cryptopolyEscrow : undefined,
    },
    peerCallbacks,
  ))
  if (named) {
    selectedUser = recipient
    if (stake.asset) target.asset = stake.asset
    connectingPage(target, recipient, false)
    try {
      await invites.send(recipient, target)
    } catch (e) {
      failIntroduction(e.message)
    }
    return
  }
  const msg = await compressManual(await (guest ? target.join(await expandManual($('#invite').value)) : target.invite()))
  if (target !== lobby || page !== 'new') {
    target.close()
    return
  }
  signal = msg
  lobbyPage()
}
function drawRoom(l) {
  const named = !!l.introduction
  const mine = l.me
  const agreed = l.accepted[mine],
    all = l.checkedIn.every(Boolean),
    ready = l.checkedIn[mine]
  if (page !== 'lobby' || !$('#roster')) {
    modal(
      'lobby',
      l.lan ? 'Local waiting room' : named ? 'Waiting room' : 'Confirm table',
      `<div class="room-grid">
      <div class="room-info"><div class="room-banner">${I('shield-check', 17)}<span>WebRTC verified</span><small>${l.stakeId ? 'Paid seats' : l.lan ? 'Local' : named ? 'Private' : 'Invite codes'} · ${l.names.length} / ${l.names.length}</small></div>
      <div id="roster"></div>
      <div class="room-terms"><div><small>${l.earn ? 'Entry' : 'Each ante'}</small><b>${html(anteText(l))}</b></div><div><small>Pot</small><b>${html(anteText(l, l.names.length))}</b></div><div><small>Game length</small><b>${lengthText(l.maxRounds)}</b></div></div>
      <div class="smallprint">${l.earn ? (powered(l) ? 'PoWeR Play · No deposit' : 'Free OPLY · No deposit') : l.funded ? (TEST_NETWORK ? 'Test ledger · token #' : 'Wallet · token #') + l.tokenId + (l.asset ? ' · issuer @' + html(l.asset.issuer) : '') : l.lan ? 'LAN practice · Unverified names · No earnings' : 'Practice · simulated funds'}</div>
      ${l.funded ? '<p class="smallprint">The pot is split by final cash. A sole survivor gets the full pot. If all eligible players have zero cash, they split it equally. Respond to disputes within five minutes to remain eligible.</p>' : ''}
      ${l.earn ? oplyNotice(powered(l),l.maxRounds) : isOply(l.asset) && !l.stakeId ? oplyCard() : ''}
      <details class="terms-detail"><summary>Table ID and verification</summary>
        ${row('Players', l.names.map(html).join(' · '))}${l.funded ? row('Account IDs', l.terms.accounts.map(html).join(' · ')) + row('Network', short(CHAIN_ID)) + row('Minimum units', html(l.terms.ante)) : ''}
        <code class="hash">${[l.sessionId, ...l.terms.commitments].map(html).join('<br>')}</code>
        <p>${named ? 'Account and device confirmed via Home.' : 'Names are unverified. Compare IDs with your opponent.'} Every device signed this connection. A replacement claim clears confirmations and gives everyone five minutes to review it again.</p></details>
        <div id="roomControls"></div></div>
      <section class="room-social"><div class="chathead"><b>${I('messages-square', 18)} Table chat</b>${contactButton(l)}</div><div id="waitingChat"></div></section></div>`,
    )
    if (isOply(l.asset) && !l.stakeId) void mountOply($('.room-info [data-free]'), { fail: error }).catch(error)
    l.social?.mount($('#waitingChat'))
  }
  $('#roster').innerHTML = l.names
    .map((n, i) => {
      const p = l.pieces[i]
      const status = l.accepted[i]
        ? l.funded
          ? l.stakeId ? 'Confirmed' : 'Funded'
          : 'Accepted'
        : l.checkedIn[i]
          ? 'Ready'
          : 'Connected'
      return `<div class="room-player" style="--player:${colors[i]}">${playerBadge(i, p, seatIcon(l, i, !practiceOnly()), 46)}<div><b>${html(n)}</b>${i === mine ? '<em>You</em>' : ''}<small>${i === 0 ? 'Host' : 'Guest'} · ${pieces[p]}</small></div><span class="${l.checkedIn[i] || l.accepted[i] ? 'green' : ''}">${status}</span></div>`
    })
    .join('')
  const action = agreed
    ? `<p class="room-status">${l.accepted.every(Boolean) ? 'Signing the opening position…' : 'Waiting for everyone to confirm…'}</p>`
    : (named || l.lan) && !all
      ? ready
        ? '<p class="room-status">Ready · Waiting for all players…</p>'
        : btn('ready', 'Ready up', 'check', 'primary wide')
      : btn(
          'ante',
          l.earn
            ? powered(l) ? 'Enable PoWeR Play' : 'Join free game'
            : l.funded
              ? l.stakeId ? 'Confirm paid seat' : 'Approve ' + testLabel + 'ante'
              : 'Accept practice ante',
          'shield-check',
          'primary wide',
          !l.connected || l.busy ? 'disabled' : '',
        )
  if ($('.room-info [data-free]')) $('.room-info [data-free]').hidden = agreed
  $('#roomControls').innerHTML =
    (named && !agreed
      ? `<small>${l.stakeId ? 'Deposit received. Confirming uses that deposit without a second transfer.' : !all ? 'Ready locks your choice. No payment yet.' : l.earn ? (powered(l) ? 'Ready. Enable CPU work to start.' : 'Ready. No deposit or Wallet approval.') : 'All players are ready. Confirm your own ante.'}</small>`
      : '') +
    action +
    (l.funded
      ? `<div class="escrow-actions">${btn('backupLobby', 'Backup', 'download', 'quiet')}${btn('refreshLobby', 'Refresh', 'refresh-cw', 'quiet')}${agreed && !l.stakeId ? btn('manageLobby', 'Manage escrow', 'wallet', 'quiet') : ''}</div>`
      : '')
}

function lobbyPage() {
  const l = lobby
  if (!l) return
  if (connecting === l && l.ready) {
    connecting = null
    clearTimeout(expireUI)
  }
  const me = l.me,
    ok = l.accepted[me],
    guest = me === 1
  if (l.connectionLost && !ok) {
    modal(
      'lobby',
      'Peer disconnected',
      warn('The other browser is no longer connected. The ante is disabled.') +
        (l.funded
          ? '<p>Check the test escrow before starting another table if either player approved a deposit.</p>' +
            btn('refreshLobby', 'Refresh escrow', 'refresh-cw', 'wide')
          : '<p>Start a new table and exchange fresh codes with your opponent.</p>') +
        btn('close', 'Close table', 'x', 'wide'),
    )
    return
  }
  if (!l.ready && !ok) {
    modal(
      'lobby',
      guest ? 'Return the answer' : 'Invite a player',
      `
 <p>${guest ? 'Send this answer back to the host. Keep this tab open.' : 'Send this code privately. Your opponent should select New game → Join and send you an answer.'}</p>
 <label>${guest ? 'Your answer' : 'Private invite'}<textarea id="signal" readonly>${html(signal)}</textarea></label>
 ${btn('copy', 'Copy ' + (guest ? 'answer' : 'invite'), 'copy', 'primary wide')}
 ${guest ? '' : `<label>Peer answer<textarea id="answer" placeholder="Paste a manual answer"></textarea></label>${btn('connect', 'Check connection', 'radio', 'wide')}`}
 <p id="connection">${html(l.status)}</p><p>Connection codes may include local network details. Share only with the intended player.</p>`,
    )
    return
  }
  if (l.ready && l.connected) drawRoom(l)
  else
    modal(
      'lobby',
      'Peer disconnected',
      warn('Keep the backup. You can manage or recover this escrow.') +
        btn('manageLobby', 'Manage escrow', 'wallet', 'wide') +
        btn('backupLobby', 'Backup', 'download', 'wide'),
    )
}
function exportProof(s = session) {
  const data = s.export()
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download =
    'Coinopoly-' + s.sessionId.slice(0, 10) + '-' + (s.evidence?.sequence ?? 'lobby') + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
function proof() {
  const s = session,
    p = s.evidence
  modal(
    'proof',
    'Signed game state',
    `
 <div class="connected">${I('shield-check')}${p ? `${p.signatures.length} / ${s.names.length} signatures · state #${p.sequence}` : 'Awaiting confirmations'}</div>
 ${row('Mode', statusLine(s))}${row('Table', short(s.sessionId))}${row('Ante', html(anteText(s)))}
 ${p ? row('Latest roll', view.dice[0] ? view.dice.join(' + ') : 'No roll yet') + row('Type', p.final ? 'Signed exit' : 'Checkpoint') : ''}
 ${p ? `<h4>State hash</h4><code class="hash">${html(p.hash)}</code>` : ''}
 ${s.legacyBoard ? warn('This game started on the original board. In its signed log, Coinbase is now Mt. Gox (5), OKX is now Bullish (19), and Binance is now Coinbase (35). Positions and fees are unchanged.') : ''}
 <p>Every move is signed. Each die uses a new contribution from every seat and the previous roll digest. The exported proof contains the full public transcript.</p>
 ${s.local ? warn(offline ? 'Practice keys stay in this browser for local play. These signatures cannot withdraw funds.' : 'All practice keys are held in this tab. These signatures test the rules and cannot withdraw funds.') : ''}
 ${s.lan ? warn('These signatures verify local game keys. Player nicknames are unverified. No transaction or reward is possible.') : ''}
 ${s.backupError ? warn(html(s.backupError)) : ''}
 ${p ? btn('verify', 'Verify this game', 'badge-check', 'primary wide') : ''}
 ${btn('download', 'Export proof', 'download', 'wide')}${btn('verifyFile', 'Verify saved proof', 'file-check-2', 'wide')}
 ${btn('exit', 'Review settlement', 'scale', 'wide')}`,
  )
}
function updateClock() {
  const node = $('#countdown')
  if (!node) return
  const secs = Math.max(0, Math.ceil((session.deadline - Date.now()) / 1000))
  node.textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0')
  const b = $('[data-do="finalize"]') || $('[data-do="cancel"]')
  if (b) b.disabled = secs > 0
  if(session.funded && session.room?.status==='disputed') {
    if(secs===0 && node.dataset.running==='yes' && page==='exit') {
      node.dataset.running='done'
      settlement()
    } else if(secs>0) node.dataset.running='yes'
  }
}
function settlement() {
  if (session.earn) return rewardSettlement()
  const s = session,
    p = view,
    paid = s.funded,
    room = s.room,
    waiting = room?.status === 'lobby'
  const settled = paid ? ['settled', 'cancelled'].includes(room?.status) : s.finished
  const vote = s.exitVotes[s.me],
    other = s.exitVotes.some((vote, i) => i !== s.me && vote),
    closing = s.evidence?.final
  const disputed = s.deadline && !settled && !waiting
  const claimed = (room?.claimed || 0) & (1 << s.me)
  const status = settled
    ? 'Final payouts'
    : disputed
      ? 'Disputed exit'
      : waiting
        ? 'Waiting for ante'
        : p.phase === 'over'
          ? 'Game over'
          : 'Exit game'
  const unit = html(symbol(s))
  const value = (i) => {
    if (paid && s.payoutUnits?.[i] !== undefined) {
      const v = BigInt(s.payoutUnits[i])
      return s.asset
        ? formatUnits(v, s.asset.precision)
        : s.token === 'PSI'
          ? (v / 10000n).toString() + '.' + String(v % 10000n).padStart(4, '0')
          : v.toString()
    }
    return s.payouts?.[i] === undefined ? '—' : num(s.payouts[i])
  }
  let content = `<div class="connected">${I(settled ? 'trophy' : 'scale')}${paid ? escrowTitle : 'Practice'} · ${html(anteText(s, s.names.length))} pot</div>`
  if (p.phase === 'over')
    content += `<h3>${p.winner === null ? 'Tie game' : s.me === p.winner ? 'You win!' : name(p.winner) + ' wins!'}</h3>`
  if (waiting) {
    content +=
      warn('One or more seats are still unpaid. Cancel after the lobby timer to refund the ante.') +
      row('Lobby time left', '<span id="countdown"></span>') +
      btn('cancel', 'Cancel lobby', 'clock', 'wide')
  } else {
    const review = paid && ['disputed','settled'].includes(room?.status)
      ? claimReview(s,{html,btn,format:units=>formatUnits(units,s.asset?.precision??(s.token==='PSI'?4:0))})
      : ''
    content += review ||
      `<div class="pay-header"><span>Player</span><span>Cash</span><span>${settled ? 'Payout' : 'Estimate'} · ${unit}</span></div>` +
      p.players
        .map(
          (v, i) =>
            `<div class="payout"><span>${avatar(i, 34)}${name(i)}${disputed && s.responded[i] ? I('check', 17) : ''}</span><span>${num(s.settlementBalances?.[i] ?? v.balance)}</span><b>${value(i)}</b></div>`,
        )
        .join('')
    if (settled && paid && room?.status==='settled')
      content += '<p>The full pot follows eligible players’ final cash balances. When every eligible balance is zero, the split is equal. Each player claims their own payout.</p>'
    if (!settled && !review)
      content += `<p>All funds, including the bank’s share, follow eligible players’ final cash balances. ${p.phase === 'over' ? 'Properties have been sold.' : 'For an early exit, sell your properties first to include their value.'}</p>`
    if (disputed) {
      if(!review) content += row('Time to respond', '<span id="countdown"></span>') +
        row('Your response',s.responded[s.me]?'Recorded':'Required')
      if(Date.now()<s.deadline) {
        if ((!paid && !s.responded[s.me]) || s.evidence?.sequence > room?.sequence)
          content += btn('dispute',paid?'Submit my newer checkpoint':'Submit latest state','upload','primary wide')
        content += btn('evidence','Submit saved proof','file-check-2','wide')
      }
      content += btn('finalize','Finalize after deadline','clock','wide')
    } else if (!settled && !closing) {
      if ((s.local || s.connected) && !s.recovery && s.evidence) {
        if (vote) content += warn('Waiting for everyone to agree.')
        else
          content += btn(
            'agree',
            s.local ? 'Settle practice game' : other ? 'Agree to exit' : 'Request joint exit',
            'handshake',
            'primary wide',
          )
        if (other && !vote) content += btn('declineExit', 'Keep playing', 'play', 'wide')
      }
      if (!s.local) content += btn('explainDispute', 'Start a dispute', 'shield-alert', 'wide')
    }
    if (paid && closing && !settled)
      content += btn('settle', 'Submit signed exit', 'file-check-2', 'primary wide')
  }
  if (paid) {
    if (settled)
      content += claimed
        ? warn('Your ' + testLabel + 'payout has been claimed.')
        : Number(s.payoutUnits?.[s.me]) > 0
          ? btn('claim', 'Claim ' + value(s.me) + ' ' + testLabel + unit, 'wallet', 'primary wide')
          : warn('No payout due.')
    content += btn('refresh', 'Refresh escrow', 'refresh-cw', 'wide')
  }
  if (settled && !paid) content += warn('This practice match used simulated funds.')
  content += btn('download', 'Export proof', 'download', 'wide')
  if (settled && (!paid || claimed || Number(s.payoutUnits?.[s.me]) === 0))
    content += btn('new', 'New game', 'plus', 'primary wide')
  modal('exit', status, content)
  clearInterval(repaintTimer)
  if (disputed || waiting) {
    updateClock()
    repaintTimer = setInterval(updateClock, 1000)
  }
}
function recoveryMenu() {
  const saved = protocol.backups()
  modal(
    'recover',
    'Recover ' + testLabel + 'escrow',
    `<p>Open the last signed state to settle or dispute a match. Your wallet must match a seat. Reloaded backups cannot sign new moves.</p>` +
      saved
        .map((item, i) =>
          btn(
            'restore',
            html(short(item.session)) + ' · ' + new Date(item.savedAt).toLocaleString(),
            'history',
            'wide',
            `data-id="${i}"`,
          ),
        )
        .join('') +
      btn('restoreFile', 'Import backup', 'upload', 'primary wide'),
  )
}
async function recover(bundle) {
  const s = await protocol.recover(bundle, window.cryptopolyEscrow, { onChange: changed })
  replace(s)
  settlement()
}
async function verify(bundle) {
  const p = await protocol.verifyProof(bundle)
  modal(
    'verified',
    'Proof verified',
    `<div class="connected">${I('badge-check')}All signatures and moves verified</div>${row('Table', short(p.session))}${row('State', '#' + p.sequence)}${row('Type', p.final ? 'Final' : 'Checkpoint')}<p>Replay matched the signed balances. ${bundle.meta.earn ? (bundle.completion ? (powered(bundle.meta) ? 'Every seat signed the work record for all scheduled rolls. The ledger verifies proofs and game duration.' : 'Every seat signed the completed game. The ledger verifies eligibility and game duration.') : 'This export has no signed completion certificate. It cannot establish reward eligibility.') : 'Check the escrow for settlement and response status.'}</p>${btn('close', 'Done', 'check', 'primary wide')}`,
  )
}
function fromFile(consume) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.onchange = async () => {
    try {
      const file = input.files[0]
      if (!file) return
      if (file.size > 12 * 1024 * 1024) throw Error('Select a game proof smaller than 12 MB.')
      await consume(JSON.parse(await file.text()))
    } catch (e) {
      error(e)
    }
  }
  input.click()
}
function setSound(on) {
  mute = !on
  enableAudio(on)
  $('#volume').innerHTML = ctrl(
    'sound',
    on ? 'Mute sound' : 'Enable sound',
    on ? 'volume-2' : 'volume-x',
  )
}
const moves = new Set([
  'roll',
  'buy',
  'auction',
  'bid',
  'pass',
  'end',
  'accept',
  'decline',
  'bail',
  'stake',
  'mortgage', 'redeem',
  'unstake',
  'offer',
  'sell',
  'ipo',
  'sellShares',
  'buyShares',
])
function commandList() {
  modal('commands','Table commands',
    '<p>Press <kbd>/</kbd> to focus chat. Enter sends a move to the game. Other players never receive the command as a chat message.</p>'+
    '<p>Use a ticker, property name or #space. Address a player by @name or @seat. Only offer items you are willing to exchange.</p>'+
    '<dl class="command-list">'+commandHelp.map(([usage,explanation])=>
      '<dt>'+html(usage)+'</dt><dd>'+html(explanation)+'</dd>').join('')+'</dl>')
}
function checkMove(s) {
  if (s!==session || view!==s.state || moving || working || s.busy) throw Error('Wait for the current move to finish.')
  if (s.paused) throw Error('Resume the game first.')
  if (s.deadline || s.exitVotes?.some(Boolean) || s.finished || s.recovery || watch || oplyPending())
    throw Error('This game is not accepting moves.')
}
async function respond(kind,id) {
  const s=session
  checkMove(s)
  const q=offers.pick(s,id,kind!=='no')
  if (kind==='yes' && tradeWait(s,q)) throw Error('Wait '+tradeWait(s,q)+'s before accepting this share trade.')
  if (kind==='counter') {
    if (!q.incoming) throw Error('Wait for a reply.')
    return openDeal(true,undefined,q.terms.from,q.signed?undefined:q)
  }
  if (q.signed) {
    if (!q.incoming || !mine()) throw Error('Waiting for the other player.')
    if (kind==='yes' && q.terms.type==='request') return openDeal(true)
    await play({type:kind==='yes'?'accept':'decline'})
  } else {
    s.answerDeal(q.key,kind==='yes')
  }
  if (s===session && page==='offers' && !offers.list(s).length) closeDialog()
}

// Only the two local composers call this. Never parse chatLog or incoming RTC.
const submitting = new WeakSet()
const draftReplies = new WeakMap()
// If a new quote replaces the one visible when someone started typing
// /yes, require a fresh response. Numbered replies already name one quote.
document.addEventListener('input',({target})=>{
  if (!target.matches('#chat-text,.writechat input') || !session?.state) return
  if (!/^\s*\/(?:y|a|c|n|d)/i.test(target.value)) draftReplies.delete(target)
  else if (!draftReplies.has(target)) draftReplies.set(target,offers.list(session).map(q=>q.number))
})
function runInput(s,text,input) {
  if (submitting.has(input)) return true
  const original=input.value
  let parsed
  try {
    if (session!==s || !s.state || s.finished || s.recovery || watch || oplyPending()) {
      if (text.trimStart().startsWith('/')) throw Error('Commands are available during play.')
      return false
    }
    let state=s.state
    if (/^\s*\/(counter|c)\s+\S/i.test(text)) {
      const q=offers.pick(s,undefined,true)
      state={...state,offer:q.terms}
    }
    parsed=parseCommand(text,state,s.me,s.introduction?.accounts || s.names)
    if (/^\s*\/cancel\b/i.test(text) && offers.pick(s,parsed.id).incoming)
      throw Error('Use /no to decline an incoming offer.')
    if (!parsed) return false
    const reply = parsed.ui || parsed.action?.type
    if (['yes','no','counter'].includes(reply) && parsed.id==null && draftReplies.has(input)) {
      const draft=draftReplies.get(input)
      const current=offers.pick(s,undefined,reply!=='no')
      if (!draft.includes(current.number)) throw Error('The offer changed. Review /offers and reply with its number.')
    }
  } catch (e) {
    toast(e.message)
    return true
  }
  submitting.add(input)
  executeInput(s,parsed).then(()=>{
    if (input.value===original) { input.value=''; draftReplies.delete(input) }
    if (!dialog.open && input.isConnected && !document.activeElement?.matches('input,textarea,select')) input.focus()
  }).catch(e=>toast(e.message)).finally(()=>submitting.delete(input))
  return true
}

async function executeInput(s,parsed) {
  const {action,ui,id}=parsed
  if (action) {
    checkMove(s)
    if (mine() && awaitingRoll(view) && !['roll','resign'].includes(action.type)) throw Error('Roll the dice first.')
    const peerTrade=!s.local && (view.order || !view.maxRounds) &&
      (['trade','buyShares','sellShares','offer'].includes(action.type) ||
        (action.type==='counter' && !offers.pick(s,undefined,true).signed))
    if (peerTrade) {
      s.sendDeal(packageOffer(action))
      return
    }
    if (!mine()) throw Error('Wait for your turn. You can still message the table.')
    if (page==='chat') closeDialog()
    return play(action)
  }
  if (ui==='help') return commandList()
  if (ui==='offers') {
    modal('offers','Trade offers','<p>Offers last 30 seconds. Accept when deciding to buy or before ending a turn. Changes to the offered assets can invalidate a trade.</p><div class="quote-tray full"></div>')
    return refreshChat(s)
  }
  if (['yes','no','counter'].includes(ui)) return respond(ui,id)
  if (ui==='marketBuy') return buyMarketForm(id,parsed.shares)
  if (ui==='marketSell') return marketForm(id,'sellMarket',parsed.shares)
  if (ui==='lot') {
    checkMove(s)
    return lotForm(id,parsed.type,parsed)
  }
  if (ui==='raise') {
    checkMove(s)
    if (s.bidPending || !s.auctionRemaining()) throw Error('Bidding has closed or a bid is pending.')
    return command('raise',id)
  }
  if (ui==='pass') {
    const next=nextNoBidPrice(view)
    return toast(next?'No bid placed. Without a bid, the price drops to '+num(next)+'.':'No bid placed. The auction closes after seven seconds without a raise.')
  }
  if (ui==='card' && !view.card) throw Error('No card to show yet.')
  if (ui==='resign' && (!mine() || view.maxRounds || ['order','over'].includes(view.phase))) throw Error('You can resign on your own turn after opening rolls.')
  if (ui==='portfolio' || ui==='who') return command('profile',id??s.me)
  if (ui==='inspect') return command('tile',id)
  if (page==='chat' && ['activity','shares','pause','denyPause','resume','camera','cameraReset'].includes(ui)) closeDialog()
  const dispatch={rules:'help',pause:'clock-pause',denyPause:'clock-cancel',resume:'clock-resume'}
  return command(dispatch[ui] || ui,id)
}

function syncSelection() {
  for (const b of document.querySelectorAll('#landing [data-id]')) {
    const selected = b.dataset.do==='pickPawn' ? piece : playerCount-1
    b.setAttribute('aria-pressed',String(Number(b.dataset.id)===selected))
  }
}
async function command(type, id) {
  if (resuming && !session) return
  if (
    practiceOnly() &&
    ([
      'leaders',
      'contact',
      'chooseContact',
      'joinInvite',
      'balances',
      'recover',
      'restore',
      'restoreFile',
      'refreshLobby',
      'claim',
      'settle',
      'cancel',
      'finalize',
    ].includes(type) ||
      (type === 'ante' && (lobby?.funded || lobby?.earn)))
  ) {
    toast('Reconnect through Home to use account features.')
    return
  }
  if (
    moving &&
    [
      'new',
      'exit',
      'agree',
      'dispute',
      'settings',
      'offline',
      'proof',
      'camera',
      'historyCards',
      'bank',
    ].includes(type)
  ) {
    toast('Wait for the dice to land.')
    return
  }
  if (type==='raise') {
    const s=session, state=view
    if(watch || s.paused || moving || !state.auction?.live || state!==s.state ||
      s.bidPending || auctionAsk(state)!==id || !auctionCanBid(state,s.me)) return
    if (!await s.raise(s.me,id) && s===session && state===view) toast('Price changed or bidding closed')
    return
  }
  if (moves.has(type)) {
    const privateDeal=page==='lot' && ['buyShares','sellShares'].includes(type) && $('dialog [data-deal]')
    if ((!mine() && !privateDeal) || moving || session.busy) return
    if (type==='accept' && tradeWait(session)) throw Error('Wait '+tradeWait(session)+'s before accepting this share trade.')
    if (page==='lot' || page==='tile') {
      const review=marketReviews.get($('#heading'))
      if (!review || review.s!==session || review.state!==session.state)
        throw Error('The position changed. Reopen the property to review the latest terms.')
    }
    const a = { type }
    if (id != null) a.id = id
    if (type === 'bid') a.amount = Number($('#bid').value)
    if (['ipo', 'sellShares', 'buyShares'].includes(type)) {
      a.shares = Number($('#quantity').value)
      a.price = Number($('#lotPrice').value)
      if (type !== 'ipo') a.to = Number($('#counterparty').value)
      if (privateDeal) session.sendDeal(packageOffer(a))
      else {
        tab = 'activity'
        await play(a)
        await queued
      }
      if (page === 'lot') closeDialog()
      return
    }
    if (type === 'offer') {
      a.to = Number($('#buyer').value)
      a.price = Number($('#ask').value)
    }
    if (page === 'tile' && (type === 'stake' || type === 'unstake')) {
      const scroll = dialog.scrollTop
      if (working) return
      const s = session
      await play(a)
      await queued
      if (s === session && !page && mine() && view.tiles[id].owner === s.me) {
        tilePage(id,'stake')
        dialog.scrollTop = scroll
      }
      return
    }
    if (page === 'tile') closeDialog()
    return play(a)
  }
  switch (type) {
    case 'close':
      closeDialog()
      return
    case 'leaders':
      modal('leaders', 'OPLY leaderboard', rankingPanel(powerAvailable))
      return mountOply($('.oply-panel'), { showRanks: true, fail: error })
    case 'sound':
      setSound(mute)
      return
    case 'fast':
      fast = !fast
      panels()
      decision()
      schedule()
      return
    case 'screen':
      return screenMode?.()
    case 'offline':
      offlineInfo()
      return
    case 'retryOffline':
      return offline?.check()
    case 'install':
      return offline?.install()
    case 'settings':
      settings()
      return
    case 'saveSettings':
      if(saveChatPreferences?.()===false)return
      saveChatPreferences=undefined
      rememberIdle(Number($('#idle-pref').value))
      speed = Number($('#speed').value)
      fast = $('#fast').checked
      setSound($('#sounds').checked)
      closeDialog()
      return
    case 'help':
      help()
      return
    case 'pickCount':
      playerCount = id+1
      syncSelection()
      return
    case 'resumeSolo':
      return resumeSolo()
    case 'playLocal':
      return newTable('lanHost')
    case 'playHost':
      return newTable('host')
    case 'playGuest':
      return newTable('join')
    case 'playFriends':
      return newTable('account')
    case 'findGame':
      if (!practiceOnly()) hall?.open()
      return
    case 'pickPawn':
    case 'piece':
      piece = id
      syncSelection()
      refreshLineupPieces(castBadge)
      for (const b of document.querySelectorAll('.piece-choice')) {
        const selected = Number(b.dataset.id) === piece
        b.setAttribute('aria-pressed', String(selected))
        b.classList.toggle('selected', selected)
      }
      return
    case 'tryIPO':
      newTable('solo')
      if ($('#preset')) $('#preset').value = 'ipo'
      return
    case 'hall':
      if (!practiceOnly()) hall?.open()
      return
    case 'new':
      newTable()
      return
    case 'lanStart':
      return startLocal()
    case 'copyLan':
    case 'fileLan':
      return shareLocal(id, type === 'fileLan')
    case 'applyLan':
      return applyLocal()
    case 'mode-lanHost':
    case 'mode-lanJoin':
    case 'mode-account':
    case 'mode-solo':
    case 'mode-host':
    case 'mode-join':
      newTable(type.slice(5))
      return
    case 'hangup':
      return session.social?.leave()
    case 'mining':
      return showMining()
    case 'pauseWork':
      if (!session.power) return
      session.powerPaused = !session.powerPaused
      session.power[session.powerPaused ? 'pause' : 'resume']()
      powerStatus()
      if (page === 'exit') rewardSettlement()
      return
    case 'stopWork':
      session.power?.stop()
      powerStatus()
      return
    case 'ready':
      return lobby.checkIn()
    case 'joinInvite':
      return joinInvite()
    case 'declineInvite': {
      const offer = incoming
      incoming = null
      closeDialog()
      return (offer.group ? groups : invites).decline(offer)
    }
    case 'contact': {
      const table = lobby || session
      if (id === null && table.names.length > 2) {
        modal('contacts', 'Add players to Contacts', contactButton(table))
        return
      }
      const seat = id ?? 1 - table.me
      const user = table.introduction?.accounts[seat]
      if (await addContact(table, seat)) {
        met.add(user)
        document.querySelectorAll(`[data-do=contact][data-id="${seat}"]`).forEach((b) => {
          b.textContent = 'In contacts'
          b.disabled = true
        })
        refreshSocial(session)
        toast('@' + user + ' added to ' + (globalThis.psiPreview ? 'test contacts.' : 'Contacts.'))
      } else toast('Contact request cancelled.')
      return
    }
    case 'balances':
      return assetOptions($('#token'), $('#token').value, true)
    case 'chooseContact':
      return selectContact($('#opponent'), $('#contactChoices'))
    case 'start':
      return setup()
    case 'copy':
      $('#signal').select()
      try {
        await navigator.clipboard.writeText($('#signal').value)
        toast('Copied')
      } catch {
        toast('Selected. Copy this text and share privately.')
      }
      return
    case 'connect':
      return lobby.connect(await expandManual($('#answer').value))
    case 'ante': {
      const room = lobby
      if (room.funded && !room.earn && !room.stakeId && isOply(room.asset)) {
        await agreeOply('Continue to review your game deposit.')
        if (lobby !== room || page !== 'lobby') return
      }
      return room.funded ? room.fund() : room.accept()
    }
    case 'refreshLobby':
      return lobby.refresh()
    case 'backupLobby':
      exportProof(lobby)
      return
    case 'manageLobby':
      replace(lobby)
      settlement()
      return
    case 'recover':
      recoveryMenu()
      return
    case 'restore':
      return recover(protocol.backups()[id].bundle)
    case 'restoreFile':
      fromFile(recover)
      return
    case 'historyCards':
      historyCards(id)
      return
    case 'card':
      showCard()
      return
    case 'profile':
      modal(
        'profile',
        name(id) + ' · Portfolio',
        bioPanel(character(session,id), avatar(id, 92)) +
        (view.order?.length ? row('Turn order', (view.order.indexOf(id)+1)+' of '+view.order.length) : '') +
        (view.openingRolls?.[id].length ? row('Opening rolls', view.openingRolls[id].join(' → ')) : '') +
        (opponents[id] ? row('Strategy', html(opponents[id].active ? opponents[id].label : 'Built-in · offline')) : '') +
          row('Balance', money(view.players[id].balance)) +
          row('Piece', character(session, id) ? pieces[session.pieces[id]] : '<span class="piece-name">'+avatar(id, 38)+pieces[session.pieces?.[id] ?? id]+'</span>') +
          row(
            'Share of staked credits',
            money(
              view.tiles.reduce(
                (sum, d, j) => sum + splitShares(view, j, totalStaked(view, j))[id],
                0,
              ),
            ),
          ) +
          row('Position', boardFor(view)[view.players[id].position].name) +
          (id !== session.me ? contactButton(session) : '') +
          holdings(id),
      )
      marketReviews.set($('#heading'),{s:session,state:view,id})
      return
    case 'readyIPOs':
      if (view.route) {
        if (!mine() || awaitingRoll(view)) throw Error('Roll the dice on your turn before opening an ICO.')
        const eligible=legalActions(view).filter(a=>a.type==='ipo')
        if (!eligible.length) throw Error(view.ipoUsed?'One ICO per turn.':'You need a network you operate with unmortgaged shares.')
        return modal('listings','Open an ICO',
          '<p>Auction some or all of your shares to other players. Compare your opening bid with the pool before deciding.</p>'+
          eligible.map(({id})=>btn('prepareIPO',
            glyph(id,31)+'<strong>'+html(boardFor(view)[id].name)+'</strong><span>'+sharesOf(view,id,session.me)+' held</span>'+I('chevron-right',16),
            null,'tile-link turn-item',`data-id="${id}"`)).join(''))
      }
      modal(
        'listings',
        'Choose a network',
        '<p>Auction a percentage of one network. You keep all remaining shares.</p>' +
          legalActions(view)
            .filter((a) => a.type === 'ipo')
            .map((a) =>
              btn(
                'prepareIPO',
                glyph(a.id, 31) + boardFor(view)[a.id].name + ' · ◈ ' + rent(view, a.id) + ' rent',
                'chevron-right',
                'wide',
                `data-id="${a.id}"`,
              ),
            )
            .join(''),
      )
      return
    case 'prepareIPO':
      lotForm(id, 'ipo')
      return
    case 'marketLot':
      return buyMarketForm(id)
    case 'cashoutLot':
      return marketForm(id,'sellMarket')
    case 'requestLot':
      lotForm(id, 'buyShares')
      return
    case 'offerLot':
      lotForm(id, 'sellShares')
      return
    case 'cameraReset':
      board.reset?.()
      return
    case 'markets':
      marketList()
      return
    case 'tiles':
      modal(
        'tiles',
        'Explore the board',
        btn('markets', 'Market cap rankings', 'chart-no-axes-column-increasing', 'wide') +
          (view.route?'<p>Clockwise from Block Reward. Taxes show what you would pay now.</p>':'')+
          boardFor(view).map((_,slot)=>{
            const t=boardFor(view)[tileAtSlot(view,slot)]
            const fee=t.kind==='tax'?money(feeDue(view,t.id,watch?view.turn:(session?.me ?? 0))):'Special'
            return tileButton(t,isAsset(t)?money(t.price):fee,slot)
          }).join(''),
      )
      return
    case 'tile':
      tilePage(id)
      return
    case 'camera':
      board.view()
      return
    case 'enable-local-chat':
    case 'local-chat': {
      const draft=$('#chat-text')?.value
      if (type==='local-chat') banter?.disable()
      else if (!banter?.enableLocal()) return toast('Local AI is unavailable.')
      openChat()
      if (draft && $('#chat-text')) $('#chat-text').value=draft
      return
    }
    case 'commands':
      return commandList()
    case 'deal-yes':
    case 'deal-no':
    case 'deal-counter':
      return respond(type.slice(5),id)
    case 'chat-send': {
      const current=session, input=$('#chat-text'), text=input.value
      if(input.readOnly || runInput(current,text,input))return
      input.readOnly=true
      try {
        if(!await current.chat(text) || current!==session)return
        if (banter) void banter.answer(text.trim()).catch(error)
        if(input.value===text)input.value=''
        if(input.isConnected)input.focus()
      } catch(e) { toast(e.message) }
      finally {input.readOnly=false}
      return
    }
    case 'clock-pause':
    case 'clock-agree':
      return session.requestPause()
    case 'clock-resume':
      return session.resume()
    case 'clock-cancel':
      return session.declinePause()
    case 'turnTrade':
      checkMove(session)
      if (mine() && view.phase==='end' && turnOptions(view).trade) openDeal()
      return
    case 'turnMarket':
    case 'turnStake':
      return chooseHolding(type)
    case 'turnBid':
      checkMove(session)
      return openDeal(false,id,view.tiles[id].owner)
    case 'turnBuild':
    case 'turnSale':
    case 'turnBank': {
      checkMove(session)
      const build=type==='turnBuild', bank=type==='turnBank'
      tilePage(id,build?'stake':bank?'bank':'market')
      const control=build ? '.stakes' : bank ? '[data-do=mortgage],[data-do=redeem]' : '[data-do=sell]'
      dialog.querySelector(control)?.scrollIntoView({block:'nearest'})
      return
    }
    case 'trade':
      return openDeal(false,id,id!=null?view.tiles[id].owner:undefined)
    case 'counter':
      return openDeal(true)
    case 'invite-offers':
      await play({type:'openTrade'})
      if(page==='trade')closeDialog()
      return
    case 'resign':
      return modal('resign','Resign this game?',warn('You give up all cash, property, shares and any claim to the pot. The remaining players continue.')+
        btn('resign-confirm','Resign now','log-out','primary wide')+btn('close','Keep playing','play','wide'))
    case 'resign-confirm':
      if(!mine()||session.paused||view.maxRounds!==0||view.phase==='over') throw Error('Wait for your move.')
      await play({type:'resign'})
      if(page==='resign')closeDialog()
      return
    case 'ai-pause':
      pauseWatch()
      return
    case 'ai-step':
    case 'ai-round':
      if (!watch || watch.moves || moving || working || page || session.finished || session.busy) return
      watch.moves = type === 'ai-step' ? 1 : watchLimit
      decision()
      schedule()
      return
    case 'chat':
      if(desktop.matches||!session.social)return openChat()
      tab = type
      panels()
      return
    case 'activity':
    case 'shares':
    case 'holdings':
      tab = type==='shares'?'holdings':type
      panels()
      return
    case 'bank':
      modal(
        'bank',
        'Bank',
        row('Total', money(view.bank)) +
          row(view.route?'Reserved for sales, stakes and pools':'Reserved for sales and stakes', money(view.bank - availableBank(view))) +
          row('Available rewards', money(availableBank(view))) +
          '<p>The bank reserves each property’s guaranteed value, '+(view.route?'refundable stakes and trading pool reserves':'including all staked credits')+'. Rewards come from the surplus. The full pot is shared at settlement.</p>' +
          btn('exit', 'Check payouts', 'scale', 'wide'),
      )
      return
    case 'proof':
      proof()
      return
    case 'download':
      exportProof()
      return
    case 'verify':
      return verify(session.export())
    case 'verifyFile':
      fromFile(verify)
      return
    case 'exit':
      settlement()
      return
    case 'agree':
      return session.exit()
    case 'declineExit':
      await session.declineExit()
      closeDialog()
      return
    case 'explainDispute':
      modal(
        'dispute',
        'Start a dispute?',
        warn(
          'A dispute ends play. Each player has five minutes to confirm the current claim. An unconfirmed seat is abandoned and forfeits its share.',
        ) +
          '<p>Your submission counts as your confirmation. A newer checkpoint clears earlier confirmations and restarts the timer. ' +
          (session.funded
            ? 'The ledger enforces the deadline.'
            : 'Practice uses a local timer. Keep this tab open.') +
          '</p>' +
          btn('dispute', 'Submit and start timer', 'clock', 'primary wide') +
          btn('close', 'Go back', '', 'wide'),
      )
      return
    case 'evidence':
      fromFile((data) => session.submit(data))
      return
    case 'dispute':
    case 'refresh':
    case 'claim':
    case 'settle':
    case 'cancel':
    case 'finalize':
      if (type === 'claim' && session.earn) return rewardSettlement()
      await session[type]()
      settlement()
      return
  }
}
document.addEventListener('change', (e) => {
  if (['token', 'assetId'].includes(e.target.id)) void revealToken(dialog).catch(error)
  if (e.target.id === 'payment') {
    payment = e.target.value
    if ($('#name')) keyname = $('#name').value.trim()
    newTable(setupMode)
  }
})
document.addEventListener('click', async (e) => {
  const el = e.target.closest('button[data-do]')
  if (!el || el.disabled) return
  if (oplyPending()) {
    toast('Finish the Wallet request first.')
    return
  }
  const type = el.dataset.do
  if (type==='deal-yes') {
    const area=el.closest('.quote-tray:not(.full)')
    if (area) {
      const card=el.closest('.chat-quote').getBoundingClientRect(), bounds=area.getBoundingClientRect()
      if (card.top < bounds.top-1 || card.bottom > bounds.bottom+1)
        return executeInput(session,{ui:'offers'})
    }
  }
  enableAudio(!mute)
  if (!['sound', 'roll'].includes(type)) sound('click')
  if (type === 'connect' && $('#connection')) $('#connection').textContent = 'Checking WebRTC…'
  if (type==='buyMarket'||type==='sellMarket') {
    const draft=marketTickets.get($('#poolSide'))
    if (page==='lot' && draft) {
      try { await draft.send() }
      catch (e) { toast(e.message || String(e)) }
    }
    return
  }
  const was = el.disabled
  el.disabled = true
  try {
    if(type==='confirmClaim'){
      const selected=session
      // Bind the request to the claim on the clicked button, never to a
      // fresh snapshot that may have changed in transit.
      const {session:id,sequence,hash}=el.dataset
      await selected.confirmClaim(id,Number(sequence),hash)
      if(session===selected)settlement()
    } else await command(type, el.dataset.id === undefined ? null : Number(el.dataset.id))
  } catch (e) {
    error(e)
  } finally {
    el.disabled = was
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key==='/' && !e.altKey && !e.ctrlKey && !e.metaKey && !dialog.open && !e.repeat &&
      !e.target.matches('input,textarea,select,[contenteditable]') && session?.state && !session.finished &&
      !session.recovery && !watch && !oplyPending()) {
    e.preventDefault()
    void command('chat').then(()=>{
      const input=$('#chat-text, .conversation .writechat input')
      if(!input) return
      input.focus()
      if(!input.value) input.value='/'
    }).catch(error)
    return
  }
  if (e.code === 'Escape' && root.classList.contains('offer-visible')) {
    closeDialog()
    return
  }
  if (
    !session ||
    e.code !== 'Space' ||
    dialog.open ||
    e.repeat ||
    moving ||
    !mine() ||
    e.target.matches('button,input,select,textarea')
  )
    return
  const a = ['order','roll'].includes(view.phase) ? 'roll' : view.phase === 'end' ? 'end' : ''
  if (a) {
    e.preventDefault()
    $('[data-do="' + a + '"]')?.click()
  }
})
if (homeFrame && !inOfflineFrame) {
  const connectionChange = () => {
    if (practiceOnly()) {
      if (page === 'new' && !localSetup(setupMode)) newTable('solo')
      if (['leaders', 'invite', 'connect', 'hall'].includes(page) && !oplyPending()) closeDialog()
      if (session?.power && !session.powerPaused) {
        session.powerPaused = true
        session.power.pause()
        powerStatus()
      }
      toast('Offline · Solo and local network games available')
    }
    refreshSocial(session)
  }
  window.addEventListener('offline', connectionChange)
  window.addEventListener('online', connectionChange)
}
async function boot() {
  if (!crypto?.subtle)
    throw Error('Open in a current browser using a local file, localhost or HTTPS.')
  await Promise.all(
    ['900 48px Display', '700 24px Space', '800 24px Body'].map((x) =>
      document.fonts.load(x).catch(() => {}),
    ),
  )
  welcome($('#landing'),piece)
  if (homeFrame) {
    const user = await homePlayer()
    showProfile(user || profile)
  }
  refreshSocial(session)
  await findSave()
  $('#loading').remove()
  if (inOfflineFrame) {
    paintOffline()
    notifyHome('psibase-offline-open')
  } else if (homeFrame) void homeCopy.check()
  if (!offlineApp)
    void startDock().catch((e) => toast('Account invitations unavailable. ' + e.message))
}
boot().catch((e) => {
  console.error(e)
  $('#loading').textContent = 'Could not open table. ' + e.message
})
