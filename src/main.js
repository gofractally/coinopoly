import { lan } from './lan.js'
import { auctionUI } from './auction-ui.js'
import {
  homePlayer,
  homeFrame,
  inOfflineFrame,
  mountScreen,
  notifyHome,
  prepareHomeCopy,
} from './home-frame.js'
import { offlineApp, offlineController } from './offline.js'
import { marketUi, marketOptions, marketHelp, tradeButton } from './market-ui.js'
import { cardRule, marketChance } from './events.js'
import { SNAPSHOT, capLabel } from './market.js'
import { CHAIN_ID, TEST_NETWORK, NATIVE_POWER } from './network.js'
const testLabel = TEST_NETWORK ? 'test ' : ''
const escrowTitle = TEST_NETWORK ? 'Test escrow' : 'Token escrow'
import './fonts.css'
import './style.css'
import './rooms.css'
import './oply.css'
import { oplyIcon, oplyCard, oplyPending, mountOply, rankingPanel } from './oply.js'
import { mark } from './mark.js'
import { groupInvites } from './mesh.js'
import { table as groupTable } from './table.js'
import { createPower, verifyPower } from './power.js'
import { invitations } from './invitations.js'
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
  BOARD,
  GROUPS,
  isAsset,
  botAction,
  auctionWinner,
  legalActions,
  minBid,
  rent,
  sharesOf,
  offerSeats,
  splitShares,
  canIPO,
  ownedInSet,
  stakeCost,
  unstakeValue,
  totalStaked,
  sellValue,
  availableBank,
  createGame,
  listPrice,
  marketScores,
  bidLimit,
  marketSpot,
  marketClaim,
} from './engine.js'
import * as protocol from './protocol.js'
import { colors, coin, canvas } from './art.js'
import { createBoard } from './board.js'
import { icon as I } from './icons.js'
import { sound, enableAudio } from './audio.js'
import { selectBot } from './strategy.js'
import { setAgents } from './agent-table.js'
import { miningGuide, miningView } from './mining.js'
import { signDeal } from './negotiation.js'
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
  coin(c, BOARD[id], 60, 60, 50)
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
let board,
  session,
  view,
  lobby,
  previous,
  botTimer,
  botRequest,
  modelTurns = false,
  toastTimer,
  repaintTimer,
  queued = Promise.resolve()
let page = '',
  tab = 'activity',
  moving = false,
  working = false,
  fast = false,
  mute = false
const pieces = ['Lambo', 'Anon', 'Doge', 'Rocket', 'Whale', 'Bull', 'Bear']
let piece = 0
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
  ${window.cryptopolyEscrow?.oply ? btn('leaders', I('trophy', 18) + '<span>OPLY ranks</span>', '', 'oply-open', 'aria-label="OPLY leaderboard and transfers" title="Get, send or collect OPLY and view the leaderboard"') : ''}
  <span id="peerHome" hidden></span><span id="voiceLive" hidden></span><span id="volume">${ctrl('sound', 'Mute sound', 'volume-2')}</span>
  ${ctrl('settings', 'Game settings', 'settings-2')}
  ${btn('new', '<span>New game</span>', 'plus', 'new', 'aria-label="New game"')}
 </div></header>
 <main>
  <section class="stage" aria-label="Coinopoly game board">
   <div id="board" aria-label="3D board. Select any space to inspect it."><div id="decision" aria-live="polite"></div></div>
   <div class="camera-tools">${btn('cameraReset', '<span>Reset view</span>', 'rotate-ccw', '', 'title="Reset view" aria-label="Reset view"')}<span>Drag to orbit · Scroll to zoom</span></div><div class="tools">${ctrl('camera', 'Toggle overhead view', 'move-3d')}${ctrl('tiles', 'Explore all spaces', 'layout-grid')}${btn('markets', '<span>Market caps</span>', 'chart-no-axes-column-increasing', 'market-open', 'title="Market caps" aria-label="Market caps"')}</div>
  </section>
  <aside>
   <section class="panel players"><div class="heading"><h2>Players</h2><span id="round"></span></div><div id="seats"></div><div id="bank"></div></section>
   <section class="panel feed"><div class="tabs"></div><div id="feed"></div></section>
   <div id="powerStatus" hidden></div><div id="receipt"></div>
  </aside>
 </main>
 <dialog aria-labelledby="heading"></dialog>
 <div id="toast" role="status"></div>
 <div id="loading">${logo} Opening table…</div>
`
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
  $('main').inert = false
  $('header').inert = false
  dialog.open = false
}
// Market inspection stays live during an opponent's turn. Other dialogs
// (settings, help, setup, etc.) can still pause a local game.
const liveMarketPage = (name = page) =>
  (view?.marketMode &&
    ['marketDesk', 'order', 'tile', 'tiles', 'markets', 'profile'].includes(name)) ||
  (session?.soloDeals &&
    !!session.social &&
    ['tile', 'tiles', 'profile', 'firmOffer'].includes(name))
function modal(name, title, body) {
  clearInvite()
  const paused = page && !liveMarketPage()
  page = name
  if (!liveMarketPage()) cancelBot()
  else if (paused) schedule()
  dialog.classList.toggle('room-panel', name === 'lobby' && body.includes('room-grid'))
  dialog.innerHTML = `<div class="modal-head"><h2 id="heading">${title}</h2>${ctrl('close', 'Close', 'x')}</div><div class="modal-body">${body}</div>`
  if (!dialog.open && name === 'invite' && window !== window.top) {
    $('main').inert = true
    $('header').inert = true
    root.classList.add('offer-visible')
    dialog.open = true
  } else if (!dialog.open) dialog.showModal()
  else dialog.scrollTop = 0
  dialog.append(toastNode)
  if (session?.auction) auctioneer.count()
}
function closeDialog() {
  if (oplyPending() || (page === 'lobby' && lobby?.busy)) {
    toast('Wait for the pending approval to finish.')
    return
  }
  if (page === 'lobby' && lobby?.funded && lobby.accepted[lobby.me]) {
    replace(lobby)
    settlement()
    return
  }
  closeLocalSetup()
  if (page === 'connect' || page === 'invite') cancelPending()
  clearInvite()
  if (dialog.open) dialog.close()
  page = ''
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

function avatar(i, size = 54) {
  const id = session.pieces?.[i] ?? i
  return `<img class="pilot" width="${size}" height="${size}" src="${board.avatars[id]}" alt="${pieces[id]}" title="${pieces[id]}">`
}
function name(i) {
  return html(view.players[i]?.name)
}
function mine() {
  return session && view.actor === session.me && !session.recovery && !session.finished
}
// The animation may still be showing an earlier move. Trade at the latest
// signed checkpoint, including rent and any price change from that roll.
const liveState = () =>
  (view?.marketMode || session?.soloDeals) && session?.state ? session.state : view
const auctioneer = auctionUI({ get: () => session, name, btn, num })
const mx = marketUi({
  get: () => ({ s: session, p: liveState() }),
  btn,
  row,
  glyph,
  money,
  name,
  modal,
  close: closeDialog,
  toast,
  escape: html,
})
function statusLine(s) {
  if (s.marketMode)
    return s.local ? 'Solo · Market Mode' : s.lan ? 'LAN · Market Mode' : 'WebRTC · Market Mode'
  return s.local
    ? s.preset === 'ipo'
      ? 'IPO practice'
      : 'Solo practice'
    : s.lan
      ? 'LAN practice'
      : s.earn
        ? TEST_NETWORK
          ? 'OPLY test game'
          : 'PoWeR Play'
        : s.funded
          ? TEST_NETWORK
            ? 'PsiDE test'
            : 'Live tokens'
          : 'WebRTC practice'
}
function refreshSocial(s) {
  if (!s || s !== session) return
  const user = s?.social
  const badge = $('#peerHome')
  const unavailable = practiceOnly() || (s.lan && !s.finished)
  if ($('.oply-open')) $('.oply-open').hidden = unavailable
  if (unavailable) {
    badge.hidden = true
    badge.replaceChildren()
  } else if (invites) {
    const inGame = !s.local && !s.finished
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
  if (b) {
    b.textContent = user?.unread ? 'Chat (' + user.unread + ')' : 'Chat'
    b.classList.toggle('pending-deal', !!user?.pendingDeal || !!user?.outgoing?.length)
    b.title = user?.pendingDeal
      ? 'You have an offer from ' + s.names[user.pendingDeal.seat]
      : user?.outgoing?.length
        ? 'Your offer is pending'
        : 'Chat'
  }
}
const satoshi = (message) =>
  `<div class="satoshi">${glyph(BOARD.find((t) => t.kind === 'event').id, 60)}<div><strong>Satoshi</strong><div>${message}</div></div></div>`
function playerPanels(s, p) {
  $('#seats').innerHTML = p.players
    .map((person, i) => {
      const sale = s.auction
      const active = i === (sale ? sale.high : p.actor) && !s.finished && p.phase !== 'over'
      const status = sale
        ? i === p.auction?.seller
          ? 'Issuer'
          : sale.eligible[i]
            ? 'Bid ◈ ' + num(sale.eligible[i])
            : sale.final[i]
              ? 'Passed'
              : 'Bidding'
        : active
          ? i === s.me
            ? 'Your turn'
            : 'Playing'
          : ''
      const holdings = p.tiles.filter((t, id) => sharesOf(p, id, i) > 0).length
      return `<button class="seat ${active ? 'active' : ''}" style="--player:${colors[i]}" data-do="profile" data-id="${i}" aria-label="${name(i)} portfolio">
    ${avatar(i)}<div class="who"><div><strong>${name(i)}</strong>${s.local && i !== s.me ? '<span class="bot">AI</span>' : !s.local && i === s.me ? '<span class="bot">YOU</span>' : ''}${person.locked ? I('lock-keyhole', 14) : ''}</div>
    <small>${I('layers', 14)} ${holdings} ${holdings === 1 ? 'property' : 'properties'}</small></div>
    <div class="amount">${money(person.balance)}${status ? '<small>' + status + '</small>' : ''}</div>
    </button>`
    })
    .join('')
}
function panels(animating = false) {
  powerStatus()
  const s = session,
    p = liveState(),
    g = GROUPS[p.hotGroup]
  const indicator = $('.market-open')
  indicator.dataset.do = p.marketMode ? 'marketDesk' : 'markets'
  indicator.title = p.marketMode ? 'Open market · Index ' + num(p.marketIndex * 100) : 'Market caps'
  indicator.setAttribute('aria-label', indicator.title)
  indicator.classList.toggle('mx-active', !!p.marketMode)
  indicator.querySelector('span').textContent = p.marketMode
    ? 'Market ' + (p.marketIndex * 100).toFixed(2)
    : 'Market caps'
  $('#mode').innerHTML =
    `<span class="light ${!s.local && !s.connected ? 'off' : ''}"></span>${statusLine(s)}${s.funded ? ' · ' + html(anteText(s, s.names.length)) + ' pot' : ''}`
  $('#round').innerHTML = `Round <b>${p.round}</b> / ${p.maxRounds}`
  playerPanels(s, p)
  $('#bank').classList.toggle('mx-bank', !!p.marketMode)
  $('#bank').innerHTML =
    `<button data-do="bank">${I('landmark', 18)}Bank<span class="grow"></span>${money(p.bank)}</button>` +
    (p.marketMode
      ? btn(
          'marketDesk',
          'Index ' + (p.marketIndex * 100).toFixed(2),
          'chart-no-axes-column-increasing',
          'mx-value ' + (p.marketIndex < 1 ? 'mx-minus' : ''),
        )
      : '')
  $('.tabs').classList.toggle('chat-enabled', !!s.social)
  $('.tabs').innerHTML = [
    ['activity', 'Activity', 'history'],
    ['holdings', 'Portfolio', 'wallet'],
    ['shares', p.marketMode ? 'Market' : 'Shares', 'chart-pie'],
    ...(s.social ? [['chat', 'Chat', 'messages-square']] : []),
  ]
    .map(([id, label, ic]) => btn(id, label, ic, tab === id ? 'chosen' : ''))
    .join('')
  const log = (animating ? view : p).log
    .slice(1)
    .reverse()
    .map((t) => {
      let symbol = t.includes('rolled')
        ? 'dices'
        : t.includes('auction') || t.includes(' bid ') || t.includes('IPO')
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
  let turns = animating
    ? name(view.turn) + ' · Rolling…'
    : p.phase === 'roll'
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
  $('#feed').classList.toggle('chats', tab === 'chat')
  if (tab === 'chat' && s.social) s.social.mount($('#feed'))
  else
    $('#feed').innerHTML =
      tab === 'activity'
        ? log
            .map(
              ([ic, t, col]) =>
                `<div class="log"><i style="--ink:${col || '#a79ed2'}">${I(ic, 16)}</i><span>${t}</span></div>`,
            )
            .join('')
        : tab === 'shares'
          ? sharesTab()
          : holdings(s.me, true)
  if (tab === 'activity' && s.local && !s.evidence?.sequence)
    $('#feed').insertAdjacentHTML(
      'afterbegin',
      satoshi(
        p.marketMode
          ? 'Trade in Market, even between turns. Hold 81 shares in each network of a color to stake.'
          : 'Roll the dice. Own all three networks of a color to stake.',
      ),
    )
  if (tab !== 'chat' && !(p.marketMode && (tab === 'shares' || tab === 'holdings')))
    $('#feed').scrollTop = 0
  refreshSocial(s)
  s.social?.refreshDeal?.()
  const st = s.marketForfeit
    ? 'Local forfeit'
    : s.orderPending
      ? 'Sealing orders'
      : s.room?.status === 'lobby'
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
function holdings(i, small = false) {
  if (view.marketMode) return mx.portfolio(i, small)
  const owns = BOARD.filter((t) => sharesOf(view, t.id, i) > 0)
  if (!owns.length)
    return `<div class="empty">${I('layers-3', 29)}<strong>No properties yet</strong><span>Buy an asset, win an auction or buy shares.</span></div>`
  return owns
    .map((t) => {
      const d = view.tiles[t.id]
      const earning = splitShares(view, t.id, rent(view, t.id))[i]
      const marker = d.level
        ? `<b class="stake-pill">${I(d.level === 5 ? 'building-2' : 'box', 14)}${d.level === 5 ? 'Hub' : d.level}</b>`
        : ''
      return tileButton(
        t,
        d.shares
          ? `<b>${d.shares[i]}%</b> · ${money(earning)}`
          : t.kind === 'property'
            ? marker + 'Rent ' + money(earning)
            : 'Fee ' + feeText(t, i),
      )
    })
    .join('')
}
function sharesTab() {
  if (view.marketMode) return mx.feed()
  const s = view,
    me = session.me
  const listed = BOARD.filter((t) => s.tiles[t.id].owner >= 0 && s.tiles[t.id].shares)
  const candidates = BOARD.filter(
    (t) => t.kind === 'property' && s.tiles[t.id].owner === me && !s.tiles[t.id].shares,
  )
  const ready = candidates.filter((t) => canIPO(s, t.id, me))
  const rest = candidates.filter((t) => !ready.includes(t))
  const section = (label, items, describe) =>
    items.length
      ? `<div class="list-name">${label}</div>` +
        items.map((t) => tileButton(t, describe(t))).join('')
      : ''
  let rows =
    section('Ready to list', ready, (t) => '<b class="eligible">Start IPO</b>') +
    section('Public networks', listed, (t) => sharesOf(s, t.id, me) + '% held')
  if (!listed.length && !ready.length)
    rows += `<div class="ipo-note">${I('chart-pie', 20)}<div><strong>Unlock an IPO</strong><p>Operate a complete color set and stake at least one node on each network.</p></div></div>`
  rows += section('Private networks', rest, (t) => `${developed(t, me)} of 3 built`)
  if (session.local && !s.ipoUsed && !candidates.length && !listed.length)
    rows += btn('tryIPO', 'Try IPO practice', 'play', 'wide')
  return rows
}
function developed(t, seat) {
  return BOARD.filter(
    (v) => v.group === t.group && view.tiles[v.id].owner === seat && view.tiles[v.id].level > 0,
  ).length
}
function stakingPanel(t, d, can) {
  const { id } = t,
    next = stakeCost(view, id, d.owner)
  const held = ownedInSet(view, id, d.owner)
  const missing = BOARD.filter((other) => other.group === t.group && !held.includes(other))
    .map((other) => other.name)
    .join(' and ')
  const hub = d.level === 5
  const rate = hub ? 0 : d.level === 4 ? 1.75 : 0.75
  let gain = rate * t.rent
  if (view.marketMode && !hub) {
    const raised = structuredClone(view)
    raised.tiles[id].level++
    gain = +(rent(raised, id) - rent(view, id)).toFixed(2)
  }
  const tier = hub ? 'Validator hub' : d.level + ' / 4 nodes'
  const slots = [1, 2, 3, 4, 5]
    .map(
      (i) =>
        `<i class="${i <= d.level ? 'full' : ''} ${i === 5 ? 'hub' : ''}">${I(i === 5 ? 'building-2' : 'box', 15)}</i>`,
    )
    .join('')
  const detail = hub
    ? 'Maximum level · Four nodes converted to one hub.'
    : missing
      ? `<div class="stake-lock">${I('lock-keyhole', 16)}<div><b>Building locked · ${held.length}/3 ${view.marketMode ? 'controlled' : 'fully owned'}</b><br>${session.me === d.owner ? 'You need' : 'The operator needs'} ${view.marketMode ? 'at least 81%' : '100%'} of ${missing} to build.</div></div>`
      : `${d.level === 4 ? 'Hub' : 'Next node'} raises rent to ${money(rent(view, id) + gain)} (+${money(gain)})`
  const locked = view.marketMode ? held.length < 3 : sharesOf(view, id, d.owner) < 100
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
 <small>${money(totalStaked(view, id))} staked · ${locked ? (view.marketMode ? 'Control all three networks to unstake.' : 'Only a 100% holder can unstake.') : 'Unstaking returns 80% of each stake.'}</small></section>`
}
function allocationBar(weights) {
  return `<div class="allocation">${weights.map((v, i) => (v ? `<span style="flex:${v};background:${colors[i]}"></span>` : '')).join('')}</div>`
}
function equityPanel(t, d, can) {
  const { id } = t,
    me = session.me
  if (!d.shares) {
    if (d.owner !== me) return ''
    const n = developed(t, me)
    const info =
      n < 3
        ? 'Operate all three networks and build a node on each.'
        : view.ipoUsed
          ? 'One IPO attempt per turn.'
          : can('ipo')
            ? 'Auction part of this network for credits.'
            : 'Open an IPO during your management phase.'
    return `<section class="equity"><div class="eq-title">${I('chart-pie', 17)}<b>Initial public offering</b><small>${n}/3 built</small></div><small>${info}</small>
  ${can('ipo') ? btn('prepareIPO', 'Start IPO', 'gavel', 'wide', `data-id="${id}"`) : ''}</section>`
  }
  const payouts = splitShares(view, id, rent(view, id))
  return `<section class="equity"><div class="eq-title">${I('chart-pie', 17)}<b>100 shares issued</b><small>1% per share</small></div>
 ${allocationBar(d.shares)}
 <div class="dividend labels"><span>Holder</span><span>Shares</span><span>Rent split</span></div>
 ${d.shares.map((q, i) => (q ? `<div class="dividend"><strong><i style="background:${colors[i]}"></i>${name(i)}</strong><b>${q}</b>${money(payouts[i])}</div>` : '')).join('')}
 <div class="trade-buttons">
 ${can('buyShares') ? btn('requestLot', 'Buy shares', '', '', `data-id="${id}"`) : ''}
 ${can('sellShares') ? btn('offerLot', 'Sell shares', '', '', `data-id="${id}"`) : ''}
 </div></section>`
}
// Firm offers are chat proposals until both parties consent. They do
// not borrow another seat's turn or reserve funds at the relay.
function canNegotiate(s = session) {
  return !!(
    s?.soloDeals &&
    s.social?.sendOffer &&
    !s.finished &&
    !s.deadline &&
    !s.recovery &&
    s.state?.phase !== 'over' &&
    globalThis.coinopolyChat?.decisions
  )
}
function partners(p, id, action) {
  const me = session.me
  const buy = action === 'buyShares' || action === 'buyAsset'
  return p.players.flatMap((player, i) => {
    const seller = buy ? i : me,
      buyer = buy ? me : i
    if (
      i === me ||
      p.players[buyer].balance <= 0 ||
      !sharesOf(p, id, seller) ||
      p.auction?.id === id ||
      p.offer?.id === id
    )
      return []
    return [{ type: action, id, to: i }]
  })
}
function firmTitle(id, buy) {
  const p = liveState(),
    action = buy ? 'buyAsset' : 'offer',
    list = partners(p, id, action)
  if (!canNegotiate() || !list.length || p.tiles[id].shares)
    throw Error('This title is no longer available.')
  modal(
    'firmOffer',
    buy ? 'Buy a title' : 'Sell a title',
    `<div class="feature">${glyph(id, 54)}<div><h3>${BOARD[id].name}</h3><span>Whole title · List price ◈ ${listPrice(p, id)}</span></div></div>
    <label>${buy ? 'Seller' : 'Buyer'}<select id="counterparty">${list.map((o) => '<option value="' + o.to + '">' + name(o.to) + ' · ◈ ' + p.players[o.to].balance + '</option>').join('')}</select></label>
    <label>Offer price<input type="number" id="lotPrice" min="${p.marketMode ? '0.01' : '1'}" step="${p.marketMode ? '0.01' : '1'}" value="${listPrice(p, id)}"></label>
    <p>If accepted, this transfers the title and any staking rights immediately. Retract in Chat until accepted.</p>
    ${btn(action, 'Send binding offer', 'arrow-left-right', 'primary wide', 'data-id="' + id + '"')}`,
  )
}
function lotForm(id, action) {
  const t = BOARD[id],
    me = session.me,
    ipo = action === 'ipo',
    buy = action === 'buyShares'
  const firm = !ipo && canNegotiate()
  const p = firm ? session.state : view
  const moves = firm
    ? partners(p, id, action)
    : legalActions(p).filter((a) => a.id === id && a.type === action)
  if ((!firm && !mine()) || !moves.length) throw Error('This action is unavailable.')
  const selection = ipo
    ? ''
    : `<label>${buy ? 'Seller' : 'Buyer'}<select id="counterparty">${moves.map((a) => `<option value="${a.to}">${name(a.to)} · ${sharesOf(p, id, a.to)} shares · ◈ ${p.players[a.to].balance}</option>`).join('')}</select></label>`
  modal(
    firm ? 'firmOffer' : 'lot',
    ipo ? 'Initial public offering' : buy ? 'Buy shares' : 'Sell shares',
    `<div class="feature">${glyph(id, 56)}<div><h3>${t.name}</h3><span>${GROUPS[t.group].name} · ◈ ${rent(p, id)} rent</span></div></div>
 ${selection}
 <div class="fields"><label>Shares (1% each)<input id="quantity" type="number" inputmode="numeric" min="1" step="1"></label><label>${ipo ? 'Opening bid' : 'Offer price'} for lot<input min="1" type="number" id="lotPrice" step="1"></label></div>
 <input type="range" aria-label="Share percentage" id="lotSlider" min="1" step="1">
 <div class="lot-output" id="lotOutput"></div>
 <p>${p.marketMode ? 'An existing lot changes hands. Each side pays 3%. Hold at least 81 shares in each of the three networks to build or unstake.' : `${ipo ? 'You keep the proceeds and remain the operator. A winning bid locks construction across this color until you buy back all shares. If nobody bids, no shares are issued.' : 'The other player must accept. Payment and ownership change together. You need 100% of the entire set to build.'} Only a 100% holder can unstake or sell the entire network.`}</p>
 ${firm ? '<p>Acceptance trades this lot immediately. Retract in Chat until accepted.</p>' : ''}
 ${btn(action, firm ? 'Send binding offer' : ipo ? 'Open auction' : buy ? 'Send buy offer' : 'Send sale offer', ipo ? 'gavel' : 'arrow-left-right', 'primary wide', `data-id="${id}"`)}
 ${btn('tile', 'Back to ' + t.name, 'chevron-left', 'wide quiet', `data-id="${id}"`)}`,
  )
  const counter = $('#counterparty'),
    qty = $('#quantity'),
    slider = $('#lotSlider'),
    price = $('#lotPrice')
  const submit = $('dialog [data-do="' + action + '"]')
  const label = submit.innerHTML
  let manual = false
  function update(reset = false) {
    const other = ipo ? -1 : Number(counter.value)
    const seller = buy ? other : me
    const buyer = buy ? me : other
    const max = ipo
      ? p.marketMode
        ? Math.min(80, sharesOf(p, id, seller))
        : 99
      : Math.min(p.marketMode ? 99 : 100, sharesOf(p, id, seller))
    const limit = ipo
      ? p.players.length * 1000
      : p.marketMode
        ? Math.floor((Math.round(p.players[buyer].balance * 100) * 100) / 103) / 100
        : p.players[buyer].balance
    if (p.marketMode) {
      price.step = '0.01'
      price.min = '0.02'
    }
    if (reset) {
      qty.value = Math.min(25, max)
      manual = false
    }
    slider.max = qty.max = max
    price.max = limit
    const number = Number(qty.value)
    slider.value = number
    if (!manual)
      price.value = p.marketMode
        ? Math.max(0.02, Math.min(limit, +(marketSpot(p, id) * number).toFixed(2)))
        : Math.max(1, Math.min(limit, Math.ceil((sellValue(p, id) * number) / 100)))
    const ok =
      Number.isInteger(number) &&
      number >= 1 &&
      number <= 100 &&
      qty.validity.valid &&
      !!price.value &&
      price.validity.valid
    submit.innerHTML = label
    if (firm) submit.disabled = !ok
    else tradeButton(submit, session, [me], ok, update)
    if (!ok) {
      $('#lotOutput').textContent =
        `Choose 1–${max} whole shares and a total price of ◈ ${p.marketMode ? '0.02' : '1'}–${limit}.`
      return
    }
    const amount = Number(price.value)
    const after = sharesOf(p, id, me) + (buy ? number : -number)
    const intro = ipo
      ? 'Opening bid for ' + number + '%'
      : (buy ? 'You pay for ' : 'You receive for ') + number + '%'
    $('#lotOutput').innerHTML =
      row(intro, money(amount)) +
      (p.marketMode
        ? row(
            buy ? 'Cost incl. fee' : 'Proceeds after fee',
            money(
              amount + ((buy ? 1 : -1) * Math.ceil((Math.round(amount * 100) * 3) / 100)) / 100,
            ),
          )
        : '') +
      row('Your ownership after sale', after + '%') +
      `<div class="allocation"><span style="flex:${after};background:${colors[me]}"></span><span style="flex:${100 - after};background:#514d76"></span></div>` +
      row('Your approximate rent share', money(Math.round((rent(p, id) * after) / 100)))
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
  update(true)
}

function tileButton(t, txt) {
  return `<button class="tile-link" data-do="tile" data-id="${t.id}">${glyph(t.id, 32)} <strong>${t.name}</strong>${t.kind === 'property' ? `<i class="set-dot" style="background:${GROUPS[t.group].color}"></i>` : ''}<span>${txt}</span>${I('chevron-right', 16)}</button>`
}
function decision() {
  const s = session,
    p = view,
    area = $('#decision'),
    mineNow = mine(),
    can = (t) => legalActions(p).some((a) => a.type === t)
  let output = '',
    extra = '',
    title = ''
  const onTurn = mineNow ? 'Your turn' : name(p.actor) + '’s turn'
  const act = (t, label, ic, cls = 'primary') => btn(t, label, ic, cls, can(t) ? '' : 'disabled')
  const trade =
    p.marketMode &&
    !s.revealDeadline &&
    !s.finished &&
    !s.deadline &&
    !s.recovery &&
    !s.orderPending &&
    (s.local || s.connected)
      ? btn('marketDesk', 'Trade', 'arrow-left-right', 'mx-live')
      : ''
  if (!moving && auctioneer.draw()) return
  if (moving) {
    area.innerHTML = trade
      ? `<div class="turn quiet-turn"><span>${name(p.turn)} · Rolling…</span>${trade}</div>`
      : `<div class="turn quiet-turn"><span>Rolling…</span><b>Rocket to the Moon</b></div>`
    return
  }
  if (s.marketForfeit) {
    title = 'Market reveal forfeit'
    output = btn('exit', 'Review result', 'scale', 'primary')
  } else if ((s.orderPending || s.revealDeadline) && !s.finished) {
    title = s.revealDeadline ? 'Waiting for order reveals' : 'Confirming orders'
    output = s.revealDeadline
      ? btn('revealStatus', 'Check reveals', 'clock')
      : btn('proof', 'Signed state', 'shield-check')
  } else if (s.finished || p.phase === 'over' || s.deadline || s.recovery || !s.state) {
    title =
      s.room?.status === 'lobby'
        ? 'Waiting for the other player'
        : s.deadline
          ? 'Respond before time runs out'
          : p.phase === 'over'
            ? p.winner === null
              ? 'Tie game'
              : s.me === p.winner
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
  } else if (!mineNow) {
    title =
      p.auction?.kind === 'ipo'
        ? 'IPO · ' +
          (p.auction.bidder < 0
            ? 'Opening bid ◈ ' + p.auction.price
            : name(p.auction.bidder) + ' bid ◈ ' + p.auction.bid)
        : onTurn
    output = `<div class="waiting">${s.local ? I('bot', 19) : I('radio', 18)} ${html({ buy: 'Considering a purchase', auction: (p.auction?.kind === 'ipo' ? p.auction.shares + '% IPO · ' : 'Bidding on ') + BOARD[p.auction?.id]?.name, offer: 'Reviewing an offer', roll: 'Preparing to roll', end: 'Finishing turn' }[p.phase])} <b>•••</b></div>`
    output += trade
    if (s.local)
      output += ctrl(
        'fast',
        fast ? 'Normal computer turns' : 'Quick computer turns',
        fast ? 'play' : 'fast-forward',
      )
  } else if (p.phase === 'roll') {
    title = p.players[p.turn].locked ? 'Locked · roll even to move' : onTurn
    output = act('roll', 'Roll dice', 'dices', 'primary roll')
    const ready = legalActions(p).find((a) => a.type === 'ipo')
    if (ready && !can('bail')) output += btn('readyIPOs', 'Start IPO', 'gavel', 'secondary')
    if (can('bail')) output += act('bail', 'Unlock ◈ 25', 'lock-keyhole-open', 'secondary')
  } else if (p.phase === 'buy') {
    const t = BOARD[p.players[p.actor].position]
    title =
      t.kind === 'property'
        ? `${t.name} <span>·</span> Rent ◈ ${rent(p, t.id)}`
        : `${t.name} <span>·</span> ${t.kind === 'pool' ? 'Mining pool' : 'Exchange'} · ${t.fees[activeInSet(p, t, s.me)]}${t.kind === 'pool' ? '× roll' : ' fee'}`
    output =
      act(
        'buy',
        (p.marketMode && t.kind === 'property' ? 'Buy 80% · ◈ ' : 'Buy ◈ ') + listPrice(p, t.id),
        'shopping-cart',
      ) + act('auction', 'Auction', 'gavel', 'secondary')
  } else if (p.phase === 'auction') {
    const a = p.auction
    title =
      (a.kind === 'ipo' ? a.shares + '% of ' : '') +
      BOARD[a.id].name +
      ' · ' +
      (a.bidder < 0 ? 'Opening bid' : name(a.bidder) + ' bid ◈ ' + a.bid)
    if (can('bid'))
      output +=
        `<input aria-label="Bid amount" id="bid" type="number" min="${minBid(p)}" max="${p.marketMode ? bidLimit(p) : p.players[p.actor].balance}" step="${p.marketMode ? '0.01' : '1'}" value="${minBid(p)}" >` +
        act('bid', 'Bid', 'gavel')
    output += act('pass', 'Pass', '', 'secondary')
  } else if (p.phase === 'offer') {
    const o = p.offer
    const buyback = o.type === 'buyShares' || o.type === 'buyAsset'
    title =
      name(o.from) +
      (buyback ? ' wants to buy ' : ' offers ') +
      (o.shares ? o.shares + '% of ' : '') +
      BOARD[o.id].name
    output =
      act('accept', (buyback ? 'Sell for ◈ ' : 'Buy ◈ ') + o.price, 'handshake') +
      act('decline', 'Decline', '', 'secondary')
  } else {
    title = p.card ? html(p.card.title) : html(p.log.at(-1))
    if (p.card) extra = btn('card', 'View card', 'sparkles', 'secondary')
    const here = p.players[p.actor].position
    if (!extra && BOARD[here].kind === 'property' && p.tiles[here].owner === s.me)
      extra = btn(
        'tile',
        stakeCost(p, here) ? 'Staking' : 'View set',
        'coins',
        'secondary',
        `data-id="${here}"`,
      )
    output = act('end', 'End turn', 'arrow-right') + extra
  }
  const turn = p.phase === 'roll' && !s.finished && !s.deadline && !s.recovery
  area.innerHTML = `<div class="turn ${turn ? 'is-turn' : ''}" style="--turn:${colors[p.actor]}">${title}</div><div class="actions">${output}</div>`
  const accept = area.querySelector('[data-do="accept"]:enabled')
  if (accept) tradeButton(accept, s, offerSeats(p))
}
function draw() {
  if (!view) return
  board.refresh(view, session.pieces)
  panels()
  decision()
}
function modelOption() {
  if (!globalThis.coinopolyChat?.decisions) return ''
  return `<label class="mx-setting"><span class="mx-glyph">${I('bot', 23)}</span><span><strong>Let local AI choose moves</strong><small>Rivals use the public board to negotiate, bid and trade during anyone’s turn. Firm offers can be retracted until accepted.</small></span><input id="modelTurns" type="checkbox" role="switch" ${modelTurns ? 'checked' : ''}></label>`
}
function cancelBot() {
  clearTimeout(botTimer)
  botRequest?.abort()
  botRequest = null
}
function configureAgents(s) {
  setAgents(s, modelTurns ? globalThis.coinopolyChat : null, {
    notice: (msg) => {
      if (s === session) toast(msg)
    },
    canRun: () =>
      s === session && !document.hidden && !working && !botRequest && (!page || liveMarketPage()),
    waiting(seat, task) {
      const wait = document.querySelector('#decision .waiting')
      if (wait && s === session) wait.textContent = seat + ' · ' + task + '…'
    },
  })
}
function schedule() {
  cancelBot()
  if (
    !session?.local ||
    session.finished ||
    session.deadline ||
    (page && !liveMarketPage()) ||
    moving ||
    working ||
    view !== session.state ||
    session.orderPending ||
    (session.liveAuction && view.phase === 'auction') ||
    view.phase === 'over' ||
    mine()
  )
    return
  const s = session,
    move = view
  botTimer = setTimeout(
    async () => {
      if (
        s !== session ||
        (page && !liveMarketPage()) ||
        s.state !== move ||
        view !== move ||
        moving
      )
        return
      try {
        const request = (botRequest = new AbortController())
        const plan = s.agents
          ? await s.agents.plan(move, request.signal)
          : { action: await selectBot(move, botAction) }
        if (request !== botRequest) return
        botRequest = null
        if (
          s === session &&
          s.state === move &&
          view === move &&
          !s.orderPending &&
          !s.busy &&
          (!page || liveMarketPage())
        ) {
          if (plan.action) await play(s.botMove(plan.action))
        }
      } catch (e) {
        if (s === session && e.name !== 'AbortError' && s.state === move) error(e)
      }
    },
    fast ? 95 : view.phase === 'buy' ? 720 : 400,
  )
}
async function completeDeal(s, quote) {
  if (
    s !== session ||
    !s.local ||
    working ||
    s.orderPending ||
    s.busy ||
    (!s.soloDeals && (page || moving || view !== s.state))
  )
    throw Error('Wait for the current move to finish.')
  cancelBot()
  working = true
  try {
    await signDeal(s, quote)
    if (session === s)
      toast('Deal signed · ' + BOARD[quote.action.id].name + ' with ' + s.names[quote.seat])
  } finally {
    if (session === s) {
      working = false
      schedule()
    }
  }
}
function replace(s) {
  auctioneer.stop()
  cancelBot()
  if (session && session !== s) {
    session.agents?.stop()
    session.close()
  }
  if (lobby === s) lobby = null
  if (lobby) {
    lobby.close()
    lobby = null
  }
  session = s
  if (s.local && !s.finished && !s.social && globalThis.coinopolyChat?.ask) {
    s.social = createSocial([], s, null, {
      model: globalThis.coinopolyChat,
      notice: toast,
      changed: () => refreshSocial(s),
      execute: (quote) => completeDeal(s, quote),
    })
  }
  if (s.local) configureAgents(s)
  previous = null
  board.reset?.()
  moving = false
  working = false
  queued = Promise.resolve()
  tab =
    s.social && !s.local
      ? 'chat'
      : s.preset === 'ipo'
        ? s.marketMode
          ? 'holdings'
          : 'shares'
        : 'activity'
  view = s.state || createGame(s.names, s.maxRounds, { marketMode: !!s.marketMode })
  closeDialog()
  draw()
  schedule()
}
// Release an idle data channel promptly when this tab is leaving.
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) {
    closeLocalSetup()
    lobby?.close()
    cancelBot()
    session?.close()
    invites?.close()
    groups?.close()
  } else {
    lobby?.social?.leave()
    session?.agents?.stop()
    session?.social?.leave()
  }
})
function changed(s, event) {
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
  if (event === 'bids') {
    if (!moving && s.auction) {
      playerPanels(s, s.state)
      auctioneer.draw()
    }
    if (page === 'tile' && s.state?.marketMode) mx.refresh(page)
    return
  }
  if (event === 'reveal-wait') {
    if (s.revealDeadline && s.missingReveals?.length && !s.finished) showReveal()
    return
  }
  if (event === 'market-forfeit') {
    draw()
    settlement()
    return
  }
  const state = s.state,
    action = s.lastAction
  if (event === 'move' && s.local) s.social?.refreshDeal?.()
  if (event === 'move' && state?.marketMode) {
    // Confirmation and trading must never wait behind the animation queue.
    mx.refresh(page)
    if (moving && ['market', 'deal'].includes(action.type)) board.updateTiles?.(state)
    if (moving || action.type === 'roll') panels(true)
    if (action.type === 'market') {
      const fill = state.lastBatch?.[s.me]
      if (fill?.filled) sound('buy')
      if (fill)
        toast(
          fill.filled
            ? (fill.quantity > 0 ? 'Bought ' : 'Sold ') +
                Math.abs(fill.quantity) +
                ' ' +
                BOARD[fill.id].symbol +
                ' · ◈ ' +
                num(fill.total)
            : 'Trade not filled · ' + fill.error,
        )
    }
  }
  queued = queued
    .then(async () => {
      if (s !== session) return
      if (event === 'move') {
        if (page === 'reveal') closeDialog()
        previous = view
        if (action.type === 'roll') {
          moving = true
          decision()
          await board.roll(
            previous,
            state,
            speed * (s.local && previous.actor !== s.me ? (fast ? 0.14 : 0.67) : 1),
          )
          if (s !== session) return
          moving = false
        } else if (
          ['buy', 'deal', 'accept', 'stake', 'unstake', 'bid', 'ipo'].includes(action.type)
        )
          sound('buy')
        view = state
        if (action.type === 'roll') {
          const mined = state.log
            .slice(-5)
            .find((line) => line.includes(' mined a block and earned '))
          if (
            mined &&
            previous.players[previous.turn].position + state.dice[0] + state.dice[1] >= BOARD.length
          )
            toast(mined)
        }
        if (state.marketMode && action.type === 'roll' && state.card?.face && !mine()) {
          toast(state.card.title + ' · ' + state.card.text)
          sound('turn')
        }
        if (previous.auction && action.type === 'award') {
          const nameOfLot = BOARD[previous.auction.id].name
          const winner = auctionWinner(previous, action.bids)
          toast(
            winner < 0
              ? nameOfLot + ' · No bids'
              : nameOfLot +
                  ' · ' +
                  state.players[winner].name +
                  ' won for ◈ ' +
                  num(action.bids[winner]),
          )
          if (previous.auction.kind === 'ipo') tab = 'shares'
        } else if (previous.auction?.kind === 'ipo' && !state.auction) {
          const { id } = previous.auction
          const d = state.tiles[id]
          toast(
            state.marketMode
              ? previous.auction.bidder >= 0 || action.type === 'bid'
                ? BOARD[id].name + ' · ' + previous.auction.shares + ' shares auctioned'
                : 'IPO closed with no bids'
              : d.shares
                ? BOARD[id].name + ' IPO complete · ' + (100 - d.shares[d.owner]) + ' shares sold'
                : 'IPO closed with no bids',
          )
          tab = 'shares'
        }
        draw()
        if (view.phase === 'over') {
          if (s.local) await s.exit()
          else settlement()
        } else if (view.card && action.type === 'roll' && mine() && !liveMarketPage()) showCard()
        else if (view.actor !== previous.actor && mine()) sound('turn')
        if ((view.marketMode || s.soloDeals) && (page === 'tile' || page === 'profile')) {
          const y = dialog.scrollTop
          if (page === 'tile') tilePage(viewedTile, true)
          else profilePage(viewedProfile)
          dialog.scrollTop = y
        }
        if (
          action.type !== 'market' &&
          !liveMarketPage() &&
          (page === 'profile' || page === 'tile' || page === 'lot' || page === 'listings')
        )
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
  working = true
  try {
    await session.play(action)
  } finally {
    working = false
    schedule()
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
        btn('close', 'Back to game', 'arrow-right', 'primary wide'),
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
        : '<p>Your current solo match saves after each signed move. Reopen here to resume. Starting a new game replaces it. Finishing or settling clears the save.</p>') +
      '<p>Practice uses simulated tokens. Account invitations, voice, Wallet and PoWeR Play require the connected table.</p>' +
      btn('close', 'Back to game', 'arrow-right', 'wide'),
  )
}
async function resumeOrStart() {
  if (!offline) return solo()
  let restored
  try {
    restored = await protocol.restorePractice({
      liveAuction: true,
      onChange: changed,
      onSaveError: saveFailed,
    })
  } catch {
    // Preserve a blocked or incompatible save. Only an explicit New game
    // should overwrite a checkpoint that the current rules cannot verify.
    await solo(4, 12, 1000, 'OPLY', undefined, false)
    saveFailed('Could not open your saved game. Autosave is paused. Choose New game to replace it.')
    return
  }
  if (!restored) return solo()
  piece = restored.pieces[0]
  replace(restored)
  if (view.phase === 'over') await restored.exit()
  else if (view.card && mine()) showCard()
  else if (restored.legacyBoard)
    toast('Resumed the original board. Signed state explains the exchange name changes.')
  else if (restored.evidence.sequence) toast('Resumed your saved game · Round ' + view.round)
}
async function solo(
  count = 4,
  rounds = 12,
  ante = 1000,
  token = 'OPLY',
  preset,
  autoSave = offlineApp || homeFrame,
  marketMode = false,
) {
  if (offline) saveProblem = ''
  const s = await protocol.practice(
    {
      names: ['You', 'Nova', 'Atlas', 'Echo'].slice(0, count),
      maxRounds: rounds,
      ...(preset ? { preset } : {}),
      token,
      ante,
      piece,
      autoSave,
      ...(marketMode ? { marketMode: true } : {}),
    },
    { liveAuction: true, onChange: changed, onSaveError: saveFailed },
  )
  replace(s)
  if (offline) paintOffline()
}

function marketList() {
  const ordered = BOARD.filter((t) => t.kind === 'property').sort((a, b) => a.rank - b.rank)
  let output = `<p class="intro">Market cap ranks the 27 networks. Prices follow board position, with the pioneers together in violet and Bitcoin Cash beside Bitcoin in gold.</p><p>USD · ${SNAPSHOT} · CoinGecko, with Namecoin from CoinPaprika</p>`
  output += `<section class="market-group" style="--tint:#bcadff"><div><b>Network</b><small>Market cap</small><small>Price</small></div>${ordered.map((t) => `<button class="market-row" data-do="tile" data-id="${t.id}" style="--color:${GROUPS[t.group].color}"><div><b>#${t.rank}</b>${glyph(t.id, 28)}<strong>${t.name}</strong></div><span>${capLabel(t.cap)}</span>${money(listPrice(liveState(), t.id))}</button>`).join('')}</section>`
  output +=
    '<p>Exchanges and mining pools have their own fee schedules and do not count toward color sets.</p>' +
    btn('tiles', 'View all 40 spaces', 'layout-grid', 'wide')
  modal('markets', 'Market caps', output)
}
function activeInSet(s, t, i) {
  if (i < 0) return 0
  return BOARD.filter(
    (other) => other.kind === t.kind && other.group === t.group && s.tiles[other.id].owner === i,
  ).length
}
function feeText(t, i) {
  if (t.kind === 'pool') return t.fees[Math.max(0, activeInSet(liveState(), t, i) - 1)] + '× roll'
  if (t.kind === 'exchange') return '◈ ' + t.fees[Math.max(0, activeInSet(liveState(), t, i) - 1)]
  return '◈ ' + rent(liveState(), t.id)
}
let viewedProfile
function profilePage(id) {
  viewedProfile = id
  const p = liveState()
  modal(
    'profile',
    name(id) + ' · Portfolio',
    row('Balance', money(p.players[id].balance)) +
      row('Piece', pieces[session.pieces?.[id] ?? id]) +
      (p.marketMode
        ? ''
        : row(
            'Share of staked credits',
            money(p.tiles.reduce((sum, d, j) => sum + splitShares(p, j, totalStaked(p, j))[id], 0)),
          )) +
      row('Position', BOARD[p.players[id].position].name) +
      (id !== session.me ? contactButton(session) : '') +
      holdings(id),
  )
}
let viewedTile
function tilePage(id, restore = false) {
  viewedTile = id
  const s = session,
    t = BOARD[id],
    p = liveState(),
    d = p.tiles[id],
    group = GROUPS[t.group],
    owned = d.owner >= 0
  const networkMarket = group && p.marketMode
  let details = ''
  const moves = !moving && p === view && mine() ? legalActions(p).filter((a) => a.id === id) : []
  const can = (x) =>
    canNegotiate(s) && d.shares && ['buyShares', 'sellShares'].includes(x)
      ? partners(p, id, x).length > 0
      : moves.some((a) => a.type === x)
  let content = networkMarket
    ? ''
    : `<div class="feature">${glyph(id, 65)}<div><h3>${t.name}</h3><span style="color:${group?.color || '#ad9cff'}">${group ? group.name + ' · ' + t.symbol : t.kind === 'exchange' ? 'Exchange' : t.kind === 'pool' ? 'Mining pool' : 'Special space'}</span></div></div>`
  if (isAsset(t)) {
    if (group) {
      content += `<button data-do="markets" class="cap-stat"><span>Cap rank #${t.rank} · ${capLabel(t.cap)} USD</span>${I('chevron-right', 16)}</button><small class="source">${t.source} #${t.globalRank} worldwide · ${SNAPSHOT}${t.symbol === 'EOS' ? '<br>EOS uses the current network token, Vaulta (A).' : t.symbol === 'BTS' ? '<br>Latest BitShares quote on file · 2026-12-23' : ''}</small>`
    } else content += '<p>' + html(t.description) + '</p>'
    const label = owned ? name(d.owner) : 'Available'
    content +=
      row(d.shares && owned ? 'Operator' : 'Owner', label) +
      row('List price', money(listPrice(liveState(), t.id))) +
      row(group ? 'Current rent' : 'Visitor fee', group ? money(rent(p, id)) : feeText(t, d.owner))
    const related = BOARD.filter((x) => x.kind === t.kind && x.group === t.group)
    content += row(
      group
        ? 'Networks you operate'
        : t.kind === 'pool'
          ? 'Your active pools'
          : 'Your active exchanges',
      activeInSet(p, t, s.me) + ' / ' + related.length,
    )
    if (t.kind === 'pool')
      content += row(
        'Fee on a roll of 7',
        money(t.fees[Math.max(0, activeInSet(p, t, d.owner) - 1)] * 7),
      )
    if (group && p.hotGroup === t.group)
      content += `<p class="boost">${I('flame', 16)} 50% rent bonus this round</p>`
    content += `<div class="related ${group ? '' : 'venues'}">${related
      .map((x) =>
        btn(
          'tile',
          glyph(x.id, 27) + (group ? x.symbol : x.name),
          '',
          x.id === id ? 'selected' : '',
          `data-id="${x.id}"`,
        ),
      )
      .join('')}</div>`
    if (networkMarket) {
      details = content
      content = ''
    }
    if (owned) {
      if (group && p.marketMode) content += stakingPanel(t, d, can)
      else if (group)
        content +=
          (d.shares ? equityPanel(t, d, can) : '') +
          stakingPanel(t, d, can) +
          (!d.shares ? equityPanel(t, d, can) : '')
      if (!(group && p.marketMode))
        content += row(d.shares ? 'Total liquidation value' : 'Sale value', money(sellValue(p, id)))
      if (d.shares && !p.marketMode)
        content += row('Your liquidation share', money(splitShares(p, id, sellValue(p, id))[s.me]))
      if (can('sell'))
        content += btn(
          'sell',
          'Sell to bank · ◈ ' + sellValue(p, id),
          'hand-coins',
          'wide',
          `data-id="${id}"`,
        )
      if (canNegotiate(s)) {
        if (!d.shares && partners(p, id, d.owner === s.me ? 'offer' : 'buyAsset').length)
          content += btn(
            d.owner === s.me ? 'firmSell' : 'firmBuy',
            d.owner === s.me ? 'Offer title to a player' : 'Make an offer',
            'messages-square',
            'wide',
            'data-id="' + id + '"',
          )
      } else if (can('offer')) {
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
          '<p>Manage this property during your turn, outside auctions and offers. Limit of eight changes per turn.</p>'
    } else if (mine() && p.phase === 'buy' && p.players[s.me].position === id)
      content += btn('close', 'Review purchase', 'shopping-cart', 'wide primary')
    else
      content += group
        ? p.marketMode
          ? '<p>Land here to buy the bank’s 80 shares or auction the title. Buy from the relay to reach 81 shares in each network of this color and unlock building.</p>'
          : '<p>Land here to buy this network or send it to auction. Operating two networks of one color boosts base rent by 25%. Operating all three doubles it. Own 100% of all three to build nodes or a Validator Hub.</p>'
        : '<p>Land here to buy or auction this property. You can sell or trade it. Only networks can issue shares.</p>'
  } else content += '<p>' + html(t.description) + '</p>'
  if (t.cards)
    content += deckButton(
      t,
      'See all ' + (deckFor(t).cards.length === 9 ? 'nine' : 'eleven') + ' ' + t.name + ' cards',
    )
  if (networkMarket) return mx.ticket(id, can, content, details, restore)
  modal('tile', 'Board space', content)
  const sell = dialog.querySelector('[data-do="sell"]')
  if (sell && d.shares) tradeButton(sell, s, [s.me])
}
function deckFor(t) {
  return view?.marketMode && t.name === 'Chance' ? { ...t, cards: marketChance } : t
}
function cardSets() {
  const decks = [...new Map(BOARD.filter((t) => t.cards).map((t) => [t.name, deckFor(t)])).values()]
  const events = decks.flatMap((t) => t.cards.map((card, index) => ({ t, index, card })))
  return { decks, events }
}
function deckButton(t, label) {
  const { events } = cardSets()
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
      board.avatars[3] +
      '" width="106" height="106" alt="Rocket"></div>'
    )
  const figure = {
    'trending-up': 5,
    'trending-down': 6,
    crash: 6,
    'chart-no-axes-column-increasing': 5,
  }[card.icon]
  if (figure != null) return '<img class="event-figure" src="' + board.avatars[figure] + '" alt="">'
  const pizza =
    '<svg width="43" height="43" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11Q24 -1 41 11L24 43ZM11 17Q24 8 37 17"/><circle cx="20" cy="21" r="2"/><circle cx="27" cy="27" r="2"/></svg>'
  return '<div class="event-badge">' + (card.icon === 'pizza' ? pizza : I(card.icon, 42)) + '</div>'
}
function cardFace(t, index, result) {
  const card = t.cards[index]
  const rule = cardRule(card)
  const tone = ['loss', 'give', 'crash', 'lock', 'bear'].includes(card.effect)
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
  const t = deckFor(BOARD[c.space])
  const holdingsAt = (state) => BOARD.reduce((v, t) => v + marketClaim(state, t.id, session.me), 0)
  const delta =
    c.face && previous?.marketMode && session.lastAction?.type === 'roll'
      ? Math.round(100 * (holdingsAt(view) - holdingsAt(previous))) / 100
      : null
  const pips = [[], [5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]]
  const die = c.face
    ? `<div class="mx-die" aria-label="Market roll ${c.face}">${Array.from({ length: 9 }, (_, n) => `<i class="${pips[c.face].includes(n + 1) ? 'pip' : ''}"></i>`).join('')}</div>`
    : ''
  modal(
    'card',
    t.name + ' card',
    cardFace(t, c.index, c.text).replace(
      '<div class="card-effect">',
      '<div class="card-effect">' + die,
    ) +
      (c.face ? row('Market index', (view.marketIndex * 100).toFixed(2)) : '') +
      (delta === null
        ? ''
        : row('Change in your network claims', (delta > 0 ? '+' : '') + num(delta))) +
      btn('close', 'Continue', 'arrow-right', 'primary wide'),
  )
}
function historyCards(id) {
  const { events, decks } = cardSets()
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
  const { decks } = cardSets()
  modal(
    'help',
    'How to play',
    `
 ${satoshi('“I wrote the white paper. You roll the dice.”')}
 <p class="intro">Finish with the most credits. Each player starts with ◈ 1,000. ${view.marketMode ? 'Network reserves pay their holders after round' : 'The bank buys back all assets after round'} ${view.maxRounds}.</p>
 <h4>On your turn</h4>
 <p>Roll both dice and move clockwise. Buy an available property or send it to auction. Everyone can bid at once. The highest valid bid wins and pays the bank. Pass if you don’t want to bid. Hold bid makes your current amount final. Visiting a rival’s active network costs you rent.</p>
 <h4>Live auctions</h4>
 <p>Bid as often as you like during the opening ten seconds. A new high bid leaves at least five seconds to respond, up to a minute total. If every challenger is done, the auction closes early. Ties follow a rotating seat order. Each player signs the winning result.</p>
 <h4>Market caps</h4>
 <p>Each color has three adjacent networks. The board keeps the early pioneers together and reserves the last two properties for Bitcoin Cash and Bitcoin. Prices rise by 10 and base rent by 4 per property. The small numbers show actual cap rank among the 27 networks as of ${SNAPSHOT}.</p>
 ${btn('markets', 'See ranked networks', 'chart-no-axes-column-increasing', 'wide')}
 <h4>Exchanges and mining pools</h4>
 <p>Collect Mt. Gox, Kraken, Bullish and Coinbase. Visitors pay 20, 45, 80 or 125 credits for one through four active exchanges. Each mining pool earns three times the visitor’s roll. With both Foundry USA and AntPool active, the multiplier rises to eight.</p>
 ${
   view.marketMode
     ? marketHelp
     : `<h4>Build nodes and a Validator Hub</h4>
 <p>Own 100% of all three networks of one color before you build. This applies to every node and hub. Open a network in Portfolio and stake half the list price to build a node. Each of four nodes adds 75% of base rent. Stake once more to replace them with one Validator Hub. That last step adds 175% of base rent. Unstaking one step refunds 80% of its cost.</p>
 <p>Operate two matching networks for an extra 25% of base rent, or all three for double base rent. The featured color earns another 50% for the round.</p>
 <h4>Issue and trade shares</h4>
 <p>Operate all three networks of a color and build at least one node on each. In Shares, choose an eligible network. Auction 1–99% of it as a single lot. One IPO attempt is allowed per turn. The highest eligible bidder pays the issuer, who cannot bid.</p>
 <p>A successful IPO creates exactly 100 shares. You keep the unsold shares and receive the winning bid. Selling even one share pauses construction across the set. Existing buildings stay. You can unstake or sell an individual network if you own it outright. Use the Shares tab to buy back shares.</p>
 <p>Rent and final liquidation go to shareholders in proportion to their holdings. Whole credits left over go to the largest fractional remainders. You keep your own share of rent when you visit. If you run short, the bank can automatically buy assets you own outright.</p>`
 }
 <h4>Share trading</h4>
 <p>Each network has a maximum of 100 whole shares. After you buy or sell shares, wait five seconds before your next trade on any network. This applies to both sides of an accepted offer or IPO sale. You can still roll and play. Unfilled orders, initial title purchases and forced sales to cover rent do not start the timer.</p>
 <h4>Chance and Community</h4>
 <p>${view.marketMode ? 'Chance has eleven cards, including Bull market and Bear market. Community has nine.' : 'Draw from nine cards on each deck.'} The year and headline come from crypto history. The result affects your game credits and position. Every player can replay the draw from the signed rolls.</p>
 ${deckButton(decks[0], 'Browse both decks')}
 <h4>Special spaces</h4>
 <p>The Moon is a safe stop. The Rocket to the Moon card flies you straight there, with no mining reward. The SEC sends you to Validator Jail. So can the Exchange Freeze card. Pay 25 to leave or roll an even total. An odd total costs one move. Pass or land on Block Reward to find a block and mine up to 45 credits from bank surplus.</p>
 ${session.local && globalThis.coinopolyChat?.decisions ? '<h4>Negotiating with opponents</h4><p>In Chat, name a player and offer a price. Try “@Nova, will you buy 5 of my Hive shares for 8 credits total?” in Market Mode with IPO practice. Choose Counter to change the price or type a new offer. Choose a card to accept, counter or decline. With several open offers, use a name such as “@Nova accept”. Send a binding offer from a property, then use Retract in Chat any time before acceptance. Each player can send one message every three seconds.</p><p>Enable Let local AI choose moves in Game settings. Opponents can approach you and each other in Chat, counter an offer, bid in auctions and decide what to buy or build. They can negotiate and trade during everyone’s turns, even while dice are rolling. The five-second share cooldown applies to each participant. Only offers you explicitly send or accept can move your holdings.</p>' : ''}
 <h4>3D camera</h4>
 <p>Drag to orbit. Scroll or pinch to zoom. Shift-drag or move two fingers to pan. Reset view returns to the table. The angle button toggles overhead view. When WebGL 2 is unavailable, a 2D version of the same game opens.</p>
 ${
   practiceOnly()
     ? `<h4>Offline practice</h4>
 ${homeFrame ? '<p>Use New game → Host LAN or Join LAN to play with two to four people on your network. Share the connection files privately. LAN tables use nicknames and earn no rewards.</p>' : ''}
 <p>Play against up to three local computer players with simulated balances. Reopen the game on this device to continue a saved match.</p>
 ${btn('offline', homeFrame ? 'Play offline in Home' : 'Offline play and installation', 'download', 'wide')}`
     : `<h4>Private tables</h4>
 <p>In Home, use Invite up to three other accounts by name or open Contacts. Practice is unlimited. For a wallet game, choose any eligible token and set the ante. The assigned pieces, round count and token terms lock when you enter the waiting room. To change them, leave and invite again.</p>
 ${window.cryptopolyEscrow?.oply ? '<h4>OPLY leaderboard</h4><p>Open OPLY ranks to mint 1,000 OPLY for free as often as you like. Collect from your inbox or send from your wallet. Transfers to @ex are blocked.</p><p>In a ranked game, 2–4 players opt in to mine every roll together, including other players’ turns. Each player signs the completed game. The table splits 1,000 OPLY per seat by final cash. Your score changes by your payout minus 1,000 OPLY, even before you claim. Scores and game counts are public. Minting, transfers, practice, solo, wallet games and early exits never affect your rank.</p>' : ''}
 <p>Everyone chooses Ready up before confirming the terms. Text chat stays on the table. Join voice shares your mic only when a peer joins. Use Mute to pause or Leave voice to release the mic. Connection codes are available for standalone practice.</p>
 <h4>Settlement</h4>
 ${view.marketMode ? '<p>Practice payouts use closing value, including network reserves on early exit. The pot stays fixed.</p>' : `<p>Game credits are separate from the ante. In a normal finish, properties sell automatically. Early exits use cash on hand. Trade shares and sell any remaining holdings first to realize their value. All players sign the closing state to split the entire pot in proportion to final balances.</p>`}
 <p>In a dispute, submit or acknowledge the latest state before the five-minute deadline. Newer evidence restarts the timer. A player who never responds forfeits their share.</p>
 <p>Solo and WebRTC practice use simulated tokens. ${TEST_NETWORK ? 'The PsiDE sandbox uses disposable test tokens.' : 'A live wallet table uses real funds and spending requires wallet approval.'}</p>`
 }
 ${btn('tiles', 'Explore all 40 spaces', 'layout-grid', 'wide')}${btn('close', 'Back to game', 'arrow-right', 'primary wide')}`,
  )
}
function settings() {
  modal(
    'settings',
    'Game settings',
    `
 <label>Animation speed<select id="speed"><option value="1" ${speed === 1 ? 'selected' : ''}>Normal</option><option value=".45" ${speed === 0.45 ? 'selected' : ''}>Fast</option><option value="0" ${speed === 0 ? 'selected' : ''}>Instant</option></select></label>
 ${session?.local ? modelOption() : ''}
 ${session?.local && (session.modelChoices || session.modelFallbacks) ? '<p>Local AI decisions this game · ' + (session.modelChoices || 0) + ' &nbsp; Built-in fallbacks · ' + (session.modelFallbacks || 0) + '</p>' : ''}
 ${session?.local && session.agentStats ? '<p>AI choices · Auctions ' + session.agentStats.bid + ' &nbsp; Market ' + session.agentStats.market + ' &nbsp; Negotiations ' + session.agentStats.talk + '</p>' : ''}
 <label class="check"><input type="checkbox" id="fast" ${fast ? 'checked' : ''}>Quick computer turns</label>
 <label class="check"><input type="checkbox" id="sounds" ${!mute ? 'checked' : ''}>Sound effects</label>
 ${offline ? btn('offline', homeFrame ? 'Play offline in Home' : 'Offline play and installation', 'download', 'wide') : globalThis.psiPreview && self === top && /^\/(alice|bob|carol|door)$/.test(location.pathname) ? '<p><a class="offline-link" target="_blank" rel="noopener" href="/play/">Open offline solo play</a> to install Coinopoly. This table stays here.</p>' : ''}
 <p>Space rolls the dice or ends your turn. Escape closes an open panel.</p>
 ${btn('saveSettings', 'Save settings', 'check', 'primary wide')}${btn('proof', 'Inspect signed game', 'shield-check', 'wide')}${btn('exit', 'Exit and settle', 'log-out', 'wide')}`,
  )
}
let groups,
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
    s.earn &&
    s.work.status !== 'ineligible' &&
    !(s.room?.claimed & (1 << s.me)) &&
    !(s.room?.status === 'settled' && Number(s.payoutUnits?.[s.me]) === 0)
  )
}
async function startDock() {
  const wallet = window.cryptopolyEscrow
  powerAvailable = !!(
    wallet?.enroll &&
    wallet.attest &&
    (TEST_NETWORK || (NATIVE_POWER && (await wallet.workRound().catch(() => null))))
  )
  const callbacks = {
    onInvite: (offer) => {
      if (
        practiceOnly() ||
        localLink ||
        (localSetup(setupMode) && page === 'new') ||
        lobby ||
        incoming ||
        (offer.earn && !powerAvailable) ||
        connecting ||
        !session ||
        moving ||
        working ||
        oplyPending() ||
        (page && page !== 'new') ||
        (!session.local && !session.finished) ||
        rewardPending(session) ||
        (session.funded &&
          !(session.room?.claimed & (1 << session.me)) &&
          Number(session.room?.payouts?.[session.me]) !== 0)
      )
        return false
      incoming = offer
      showInvitation()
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
          escrow: mesh.config.funded ? wallet : undefined,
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
  groups = await groupInvites(callbacks)
  if (invites) {
    refreshSocial(session)
  }
}
function piecesMarkup() {
  return `<div class="piece-picker"><strong>Choose your piece</strong><div class="piece-row" role="group" aria-label="Game piece">${pieces.map((name, i) => btn('piece', `<img src="${board.avatars[i]}" width="65" height="65" alt="">${name}`, '', 'piece-choice' + (i === piece ? ' selected' : ''), `data-id="${i}" aria-pressed="${i === piece}"`)).join('')}</div></div>`
}
function powerNotice() {
  return `<section class="power-notice"><div>${oplyIcon}<strong>PoWeR Play · Ranked OPLY</strong></div>
    <p>No ante. Finish every round with friends and sign the proofs to rank. Split 1,000 OPLY per player by final cash. Your score changes by your payout minus 1,000 OPLY.</p>
    <p>Everyone mines every roll in parallel. Up to 6 CPU workers per player can increase heat and battery use. Pause or stop anytime. ${TEST_NETWORK ? 'Test ledger only. No real PSI is mined.' : 'You keep your own PSI. Each roll submits a proof per account. Network costs may apply.'}</p></section>`
}
function updateMining() {
  const target = $('#minerReceipt')
  if (target && page === 'mining')
    target.innerHTML = miningView(session, TEST_NETWORK, { html, row, num, short })
}
async function showMining() {
  const s = session
  modal('mining', 'Mining & game security',
    '<div id="minerReceipt"></div>' + miningGuide +
    (s.earn && !TEST_NETWORK ? btn('mining', 'Refresh credited work', 'refresh-cw', 'wide') : '') +
    btn('close', 'Return to table', 'arrow-right', 'wide'))
  updateMining()
  if (s.earn && !TEST_NETWORK && !s.finished) {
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
  const stamp = [s.sessionId, w.status, w.verified, w.total, s.paused].join('/')
  if (stamp === el.dataset.stamp) return
  el.dataset.stamp = stamp
  el.innerHTML = `<button class="quiet miner-open" data-do="mining" title="View mining and game security">${I('cpu',16)}<b>${w.status === 'ineligible' ? 'Stopped' : s.paused && ongoing ? 'Paused' : 'PoWeR Play'}</b> · ${w.verified}/${w.total} proofs ${I('chevron-right',14)}</button>${ongoing ? btn('pauseWork', s.paused ? 'Resume' : 'Pause', '', 'quiet') : btn('exit', 'Details', '', 'quiet')}`
}
function rewardSettlement() {
  const s = session,
    w = s.work,
    room = s.room
  const settled = room?.status === 'settled'
  const claimed = !!(room?.claimed & (1 << s.me)),
    closed = s.evidence?.final
  const complete = view.phase === 'over',
    vote = s.exitVotes[s.me],
    other = s.exitVotes.some((v, i) => v && i !== s.me)
  const amount = (i) => (s.payoutUnits?.[i] !== undefined ? formatUnits(s.payoutUnits[i], 2) : '—')
  const current = w.status
  const labels = {
    waiting: 'Waiting for players',
    active: 'Collecting roll proofs',
    finishing: 'Verifying completion',
    ready: 'All players signed',
    settling: 'Submitting proofs',
    settled: 'Proofs verified',
    ineligible: 'No OPLY issued',
    error: 'Submission failed',
  }
  let content = `<div class="connected">${oplyIcon} PoWeR Play · ${html(anteText(s, s.names.length))} pool</div>`
  if (complete)
    content += `<h3>${view.winner === null ? 'Tie game' : view.winner === s.me ? 'You win!' : name(view.winner) + ' wins!'}</h3>`
  content +=
    row(labels[current] || 'Roll proofs', w.verified + ' / ' + w.total) +
    `<div class="pay-header"><span>Player</span><span>Cash</span><span>${settled ? 'Payout' : 'Estimate'} · OPLY</span></div>` +
    view.players
      .map(
        (p, i) =>
          `<div class="payout"><span>${avatar(i, 34)}${name(i)}</span><span>${num(p.balance)}</span><b>${current === 'ineligible' ? '0' : amount(i)}</b></div>`,
      )
      .join('')
  if (w.error) content += warn(html(w.error))
  if (settled) {
    if (s.payoutUnits?.[s.me] !== undefined) {
      const net = BigInt(s.payoutUnits[s.me]) - BigInt(s.anteUnits)
      const sign = net > 0n ? '+' : net < 0n ? '−' : ''
      content += row('Your match net', sign + formatUnits(net < 0n ? -net : net, 2) + ' OPLY')
    }
    if (current === 'error')
      content += btn('settle', 'Retry OPLY settlement', 'refresh-cw', 'wide')
    content += claimed
      ? warn('Your ' + testLabel + 'OPLY payout has been claimed.')
      : Number(s.payoutUnits?.[s.me]) > 0
        ? btn('claim', 'Claim ' + amount(s.me) + ' ' + testLabel + 'OPLY', 'wallet', 'primary wide')
        : warn('No payout due.')
    content += `<p>${TEST_NETWORK ? 'Test OPLY can be transferred on this ledger. No real PSI is mined.' : 'Your mining credit follows your own work. Collect any PSI due in PoWeR Play after the round closes.'}</p>`
    if (claimed || Number(s.payoutUnits?.[s.me]) === 0)
      content += btn('new', 'New game', 'plus', 'primary wide')
  } else {
    if (!closed) {
      if (!complete && current !== 'ineligible')
        content += warn('Ending early cancels ranked scoring and the game payout. There is no ante to lose.')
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
      content += btn('settle', 'Submit roll proofs', 'file-check-2', 'primary wide')
    if (['active', 'finishing'].includes(current)) {
      content +=
        `<p>${s.paused ? 'Your mining is paused.' : closed ? 'Keep this tab open while everyone finishes mining and signs the proofs.' : 'Everyone mines each roll while play continues.'} Stopping cancels the table’s OPLY reward. You keep any native work already credited.</p>` +
        btn('pauseWork', s.paused ? 'Resume CPU work' : 'Pause CPU work', '', 'wide') +
        btn('stopWork', 'Stop work & forfeit OPLY', 'x', 'wide')
    }
    if (current === 'ineligible' && (closed || !s.connected))
      content += btn('new', 'New game', 'plus', 'primary wide')
    else if (current !== 'ineligible')
      content += btn('refresh', 'Refresh result', 'refresh-cw', 'wide')
  }
  content += btn('mining', 'Your mining details', 'cpu', 'wide')
  content += btn('download', 'Export proof', 'download', 'wide')
  if (page === 'exit' && dialog.open) {
    const el = $('.modal-body'),
      pos = el.scrollTop
    const key = `${current}-${w.verified}-${vote}-${other}-${settled}-${claimed}-${s.paused}-${closed}-${complete}-${s.connected}-${s.payoutUnits}`
    if (el.dataset.key === key) return
    el.dataset.key = key
    $('#heading').textContent = settled ? 'Final payouts' : complete ? 'Game over' : 'PoWeR Play'
    el.innerHTML = content
    el.scrollTop = pos
  } else modal('exit', settled ? 'Final payouts' : complete ? 'Game over' : 'PoWeR Play', content)
}

function showInvitation() {
  const offer = incoming
  if (!offer) return
  const funding = offer.funded
  modal(
    'invite',
    'Game invitation',
    `
    <div class="invited"><i>${I('mail', 25)}</i><div><strong>@${html(offer.from)}</strong><small>Private table · ${offer.maxRounds} rounds · ${offer.accounts?.length || 2} seats</small></div></div>
    ${offer.marketMode ? row('Rules', 'Market Mode') : ''}
    ${offer.group ? row('Invited', offer.accounts.map((n) => '@' + html(n)).join(' · ')) : ''}
    ${offer.earn ? powerNotice() : row(funding ? (TEST_NETWORK ? 'Test ante' : 'Ante') : 'Practice ante', `<span id="offerCost">${funding ? 'Checking token #' + offer.tokenId : html(anteText(offer))}</span>`)}
    <p id="offerDetails">Only join if you recognize the host. Joining starts a direct connection and may share network details.</p>
    ${piecesMarkup()}
    <p>Joining reserves your seat. All players review the terms before the game starts.${funding ? ' You approve your transfer separately.' : ''}</p>
    ${session.evidence?.sequence && !session.finished ? warn('Joining replaces your local practice match.') : ''}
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
          (isOply(t) ? 'Wallet games do not count toward OPLY ranks. ' : '') +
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
    ${s.marketMode ? row('Rules', 'Market Mode') : ''}${row('Seats', (s.accounts?.length || 2) + ' · invite only')}${row('Rounds', s.maxRounds)}${row(s.earn ? 'PoWeR Play' : s.funded ? 'Ante' : 'Practice ante', html(anteText(s)))}
    <p>${guest ? 'Checking the account, game keys and WebRTC connection.' : 'Ask each player to open Coinopoly in Home. The invitation expires after 90 seconds.'} No funds have moved.</p>
    ${btn('close', guest ? 'Leave room' : 'Cancel invite', 'x', 'wide')}`,
  )
}
const peerCallbacks = {
  liveAuction: true,
  createPower,
  verifyPower,
  onChange: changed,
  createSocial: (pc, s, send) =>
    createSocial(pc, s, send, { notice: toast, changed: () => refreshSocial(s) }),
}
async function joinInvite() {
  const offer = incoming
  if (!offer || !invites) return
  const asset = offer.funded ? await window.cryptopolyEscrow.token(offer.tokenId) : null
  if (incoming !== offer || page !== 'invite') return
  incoming = null
  if (offer.group) {
    connectingPage({ ...offer, asset }, offer.from, true)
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
      marketMode: !!offer.marketMode,
      ante: offer.ante,
      token: offer.token,
      tokenId: offer.tokenId,
      earn: offer.earn,
      rewards: offer.earn ? window.cryptopolyEscrow : undefined,
      escrow: offer.funded ? window.cryptopolyEscrow : undefined,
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
const practiceOnly = () => offlineApp || (homeFrame && !navigator.onLine)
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
    ${guest ? '' : marketOptions(old.marketMode)}
    ${guest ? localFileInput('lanInvite', 'Invite from host') : `<div class="fields"><label>Players<select id="lanCount"><option>2</option><option>3</option><option>4</option></select></label><label>Rounds<input type="number" id="rounds" min="1" max="32" value="${html(old.rounds || 12)}"></label></div>`}
    ${btn('lanStart', guest ? 'Create answer' : 'Create invites', 'radio', 'primary wide')}
    <p>Everyone starts with 1,000 simulated credits. Keep the table open while playing. Your saved solo game is separate.</p>`,
  )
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
      marketMode: !guest && !!$('#marketMode')?.checked,
      maxRounds: Number($('#rounds')?.value || 12),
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
    codes = guest ? [await link.join($('#lanInvite').value)] : await link.host()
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
    <div class="connected">${I('radio')} LAN practice · ${link.marketMode ? 'Market Mode · ' : ''}${link.count} players · ${link.maxRounds} rounds</div>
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
  const seat = await link.connect(field.value)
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
    session.funded &&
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
    toast(
      session.room?.status === 'settled'
        ? 'Claim your OPLY before starting another game.'
        : 'Complete your OPLY game or stop work first.',
    )
    return
  }
  if (
    !session.local &&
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
  if ($('#opponent')) selectedUser = $('#opponent').value
  const old = {
    rounds: $('#rounds')?.value,
    name: $('#name')?.value,
    marketMode: page === 'new' && !!$('#marketMode')?.checked,
  }
  if (page !== 'new' || (setupMode === 'solo' && mode !== 'solo')) payment = 'practice'
  if (mode !== 'account' && payment === 'earn') payment = 'practice'
  closeLocalSetup()
  setupMode = mode
  if (localSetup(mode)) {
    payment = 'practice'
    return chooseLocal(mode, old)
  }
  const online = mode !== 'solo',
    named = mode === 'account',
    earn = named && payment === 'earn',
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
          : `<div class="segments ${invites ? 'with-dock' : ''}">${label('solo', 'Solo', 'bot')}${invites ? label('account', 'Invite', 'user-round-plus') : ''}${label('host', invites ? 'Host code' : 'Host', 'radio')}${label('join', invites ? 'Join code' : 'Join', 'link-2')}</div>`
    }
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
      <div class="fields"><label>Table type<select id="payment"><option value="practice">Free practice</option>${named && powerAvailable ? `<option value="earn" ${earn ? 'selected' : ''}>Ranked OPLY · PoWeR Play</option>` : ''}<option value="sandbox" ${funded ? 'selected' : ''} ${escrow ? '' : 'disabled'}>${TEST_NETWORK ? 'PsiDE test wallet' : 'Wallet'}${escrow ? '' : ' · Home only'}</option></select></label>${guest ? '' : `<label>Rounds<input type="number" id="rounds" min="1" max="32" value="${html(old.rounds || 12)}"></label>`}</div>`
        : `<label>Starting position<select id="preset"><option value="">Empty board</option><option value="ipo">IPO practice · light-blue set built</option></select></label><div class="fields"><label>Computer players<select id="count"><option value="2">1 opponent</option><option value="3">2 opponents</option><option value="4" selected>3 opponents</option></select></label><label>Rounds<input type="number" id="rounds" min="1" max="32" value="${html(old.rounds || 12)}"></label></div>`
    }
    ${online ? '' : modelOption()}
    ${guest ? '' : funded || earn ? '<p>Market Mode is available with free practice.</p>' : marketOptions(old.marketMode)}
    ${
      guest
        ? `<label>Invite from host<textarea id="invite" placeholder="Paste the CP1 invite here" spellcheck="false"></textarea></label>`
        : earn
          ? powerNotice()
          : `<div class="fields stakes-fields"><label>${funded ? 'Settlement token' : 'Practice token'}${funded ? '<select id="token" disabled><option>Reading Wallet…</option></select>' : '<input maxlength="16" id="token" value="OPLY" placeholder="Token ticker">'} </label><label>${funded ? 'Ante per player' : 'Practice ante'}<input id="ante" inputmode="decimal" value="${funded ? '1' : '1000'}" maxlength="24"></label></div>
      ${funded ? `<label id="idField" hidden>Wallet token ID<input id="assetId" type="number" min="1" max="4294967295" step="1" placeholder="Token number"></label><div class="asset-details"><small id="assetHint"></small>${btn('balances', 'Show balances', 'wallet', 'quiet')}</div>` : ''}`
    }
    ${earn ? '' : funded ? (TEST_NETWORK ? '<div class="test-note">Test tokens only · Use the same ledger for all seats.</div>' : warn('Verify the issuer and amount. Playing risks your entire ante.')) : online ? '<p>Free practice uses simulated tokens and no CPU mining.</p>' : '<p>Solo uses simulated tokens. IPO practice starts with the light-blue set built.</p>'}
    ${session.evidence?.sequence && !session.finished ? warn('A new game replaces this practice match. Export your proof first if you want a record.') : ''}
    <div class="setup-buttons">${btn('start', named ? 'Send invitation' : online ? (guest ? 'Create answer' : 'Create invite') : 'Start game', named ? 'send-horizontal' : online ? 'link-2' : 'play', 'primary wide')}
    ${escrow ? btn('recover', 'Recover ' + testLabel + 'escrow', 'history', 'wide') : ''}</div>`,
  )
  if (funded && !guest) {
    void assetOptions($('#token')).catch(error)
  }
  if (named && !old.rounds) $('#opponent').focus()
}
async function setup() {
  if (localSetup(setupMode) || (practiceOnly() && setupMode !== 'solo')) return
  const maxRounds = Number($('#rounds')?.value ?? 12)
  const named = setupMode === 'account',
    guest = setupMode === 'join',
    online = setupMode !== 'solo',
    funded = online && payment === 'sandbox',
    earn = named && payment === 'earn' && powerAvailable
  const marketMode = !guest && !earn && !funded && !!$('#marketMode')?.checked
  const first = $('#token')
  const stake = guest
    ? {}
    : earn
      ? protocol.tableOptions({ earn: true, maxRounds })
      : await selectedStake(dialog, funded)
  if (first !== $('#token') || page !== 'new') return
  if (
    funded &&
    !guest &&
    isOply(stake.asset) &&
    stake.asset.balance !== null &&
    BigInt(stake.asset.balance.replace('.', '')) < BigInt(stake.anteUnits)
  )
    throw Error('Open OPLY ranks to mint free OPLY and collect it before paying this ante.')
  if (!online) {
    if ($('#modelTurns')) modelTurns = $('#modelTurns').checked
    await solo(
      Number($('#count').value),
      maxRounds,
      stake.ante,
      stake.token,
      $('#preset').value,
      undefined,
      marketMode,
    )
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
      marketMode,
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
      ...(guest ? {} : { marketMode }),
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
  const msg = await (guest ? target.join($('#invite').value) : target.invite())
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
      <div class="room-info"><div class="room-banner">${I('shield-check', 17)}<span>WebRTC verified</span><small>${l.lan ? 'Local' : named ? 'Private' : 'Invite codes'} · ${l.names.length} / ${l.names.length}</small></div>
      <div id="roster"></div>
      <div class="room-terms"><div><small>Each ante</small><b>${html(anteText(l))}</b></div><div><small>Pot</small><b>${html(anteText(l, l.names.length))}</b></div><div><small>Rounds</small><b>${l.maxRounds}</b></div></div>
      <div class="smallprint">${l.marketMode ? '<strong>Market Mode</strong> · ' : ''}${l.earn ? 'PoWeR Play · No deposit' : l.funded ? (TEST_NETWORK ? 'Test ledger · token #' : 'Wallet · token #') + l.tokenId + (l.asset ? ' · issuer @' + html(l.asset.issuer) : '') : l.lan ? 'LAN practice · Unverified names · No earnings' : 'Practice · simulated funds'}</div>
      ${l.marketMode ? '<p>Orders and passes reveal automatically after everyone signs. Keep your connection open. Failure to reveal within five minutes forfeits your practice payout locally.</p>' : ''}
      ${l.earn ? powerNotice() : isOply(l.asset) ? oplyCard() : ''}
      <details class="terms-detail"><summary>Table ID and verification</summary>
        ${row('Players', l.names.map(html).join(' · '))}${l.funded ? row('Account IDs', l.terms.accounts.map(html).join(' · ')) + row('Network', short(CHAIN_ID)) + row('Minimum units', html(l.terms.ante)) : ''}
        <code class="hash">${[l.sessionId, ...l.terms.commitments].map(html).join('<br>')}</code>
        <p>${named ? 'Account and device confirmed via Home.' : 'Names are unverified. Compare IDs with your opponent.'} Every device signed this connection. Wallet games give you five minutes to respond to a dispute.</p></details>
        <div id="roomControls"></div></div>
      <section class="room-social"><div class="chathead"><b>${I('messages-square', 18)} Table chat</b>${contactButton(l)}</div><div id="waitingChat"></div></section></div>`,
    )
    if (isOply(l.asset)) void mountOply($('.room-info [data-free]'), { fail: error }).catch(error)
    l.social?.mount($('#waitingChat'))
  }
  $('#roster').innerHTML = l.names
    .map((n, i) => {
      const p = l.pieces[i]
      const status = l.accepted[i]
        ? l.funded
          ? 'Funded'
          : 'Accepted'
        : l.checkedIn[i]
          ? 'Ready'
          : 'Connected'
      return `<div class="room-player" style="--player:${colors[i]}"><img width="46" height="46" src="${board.avatars[p]}" alt="${pieces[p]}"><div><b>${html(n)}</b>${i === mine ? '<em>You</em>' : ''}<small>${i === 0 ? 'Host' : 'Guest'} · ${pieces[p]}</small></div><span class="${l.checkedIn[i] || l.accepted[i] ? 'green' : ''}">${status}</span></div>`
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
            ? 'Enable PoWeR Play'
            : l.funded
              ? 'Approve ' + testLabel + 'ante'
              : 'Accept practice ante',
          'shield-check',
          'primary wide',
          !l.connected || l.busy ? 'disabled' : '',
        )
  if ($('.room-info [data-free]')) $('.room-info [data-free]').hidden = agreed
  $('#roomControls').innerHTML =
    (named && !agreed
      ? `<small>${!all ? 'Ready locks your choice. No payment yet.' : l.earn ? 'Opt in to mine every roll for ranking.' : 'All players are ready. Confirm your own ante.'}</small>`
      : '') +
    action +
    (l.funded
      ? `<div class="escrow-actions">${btn('backupLobby', 'Backup', 'download', 'quiet')}${btn('refreshLobby', 'Refresh', 'refresh-cw', 'quiet')}${agreed ? btn('manageLobby', 'Manage escrow', 'wallet', 'quiet') : ''}</div>`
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
 ${guest ? '' : `<label>Peer answer<textarea id="answer" placeholder="Paste the CP1 answer here"></textarea></label>${btn('connect', 'Check connection', 'radio', 'wide')}`}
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
function proofBundle(s) {
  const game = s.export()
  return s.marketForfeit?.evidence ? { ...game, marketFault: s.marketForfeit.evidence } : game
}
function exportProof(s = session) {
  const data = proofBundle(s)
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, data.meta?.marketMode ? 0 : 2)], {
      type: 'application/json',
    }),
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
 ${view.marketMode && !s.local ? '<p>Each seat commits a salted order or pass. Everyone signs the same list in seat order before revealing. At clearing, the price depends on the batch. Ties rotate by turn. A missing reveal after five minutes forfeits that seat locally.</p>' : ''}
 ${s.marketForfeit ? warn(s.marketForfeit.evidence ? 'The export includes the signed conflicting order separately from the final unanimous checkpoint.' : 'The proof ends at the last unanimous checkpoint. A timeout is recorded locally.') : ''}
 ${s.local ? warn(offline ? 'Practice keys stay in this browser for local play. These signatures cannot withdraw funds.' : 'All practice keys are held in this tab. These signatures test the rules and cannot withdraw funds.') : ''}
 ${s.lan ? warn('These signatures verify local game keys. Player nicknames are unverified. No transaction or reward is possible.') : ''}
 ${s.backupError ? warn(html(s.backupError)) : ''}
 ${btn('mining', s.earn ? 'Your mining details' : 'How mining works', 'cpu', 'wide')}
 ${p ? btn('verify', 'Verify this game', 'badge-check', 'primary wide') : ''}
 ${btn('download', 'Export proof', 'download', 'wide')}${btn('verifyFile', 'Verify saved proof', 'file-check-2', 'wide')}
 ${btn('exit', 'Review settlement', 'scale', 'wide')}`,
  )
}
function showReveal() {
  const s = session
  const waiting = () => s.missingReveals?.map(name).join(', ') || 'Checking signatures'
  modal(
    'reveal',
    'Waiting for reveals',
    `<div class="connected">${I('shield-check')} Everyone signed the same order commitments.</div>
    ${row('Waiting for', '<span id="waitingSeats">' + waiting() + '</span>')}
    ${row('Time remaining', '<span id="revealClock"></span>')}
    <p>Keep this game open. Reveals and retries are automatic. A missing reveal after five minutes forfeits that seat’s practice payout on this device. A network interruption can also prevent delivery.</p>
    ${btn('close', 'Return to table', 'arrow-right', 'wide')}`,
  )
  clearInterval(repaintTimer)
  const tick = () => {
    if (s !== session || page !== 'reveal' || !s.revealDeadline || !$('#revealClock')) {
      clearInterval(repaintTimer)
      if (page === 'reveal') closeDialog()
      return
    }
    const n = Math.max(0, Math.ceil((s.revealDeadline - Date.now()) / 1000))
    $('#waitingSeats').innerHTML = waiting()
    $('#revealClock').textContent = Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
  }
  tick()
  repaintTimer = setInterval(tick, 1000)
  decision()
}
function updateClock() {
  const node = $('#countdown')
  if (!node) return
  const secs = Math.max(0, Math.ceil((session.deadline - Date.now()) / 1000))
  node.textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0')
  const b = $('[data-do="finalize"]') || $('[data-do="cancel"]')
  if (b) b.disabled = secs > 0
}
function settlement() {
  if (session.revealDeadline && !session.finished) return showReveal()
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
  const status = s.marketForfeit
    ? 'Practice forfeit'
    : settled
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
  if (s.marketForfeit) {
    const f = s.marketForfeit
    content +=
      warn(
        f.missing.map(name).join(', ') +
          ' · ' +
          (f.reason === 'contradiction'
            ? 'Signed a conflicting reveal.'
            : 'No valid reveal arrived here within five minutes.'),
      ) +
      '<p>This is a local practice result. Missing seats receive zero. The proof retains the last state everyone signed. A local timeout cannot prove why a message was missing.</p>'
  }
  if (p.phase === 'over')
    content += `<h3>${p.winner === null ? 'Tie game' : s.me === p.winner ? 'You win!' : name(p.winner) + ' wins!'}</h3>`
  if (waiting) {
    content +=
      warn('One or more seats are still unpaid. Cancel after the lobby timer to refund the ante.') +
      row('Lobby time left', '<span id="countdown"></span>') +
      btn('cancel', 'Cancel lobby', 'clock', 'wide')
  } else {
    content +=
      `<div class="pay-header"><span>Player</span><span>${p.marketMode ? 'Value' : 'Cash'}</span><span>${settled ? 'Payout' : 'Estimate'} · ${unit}</span></div>` +
      p.players
        .map(
          (v, i) =>
            `<div class="payout"><span>${avatar(i, 34)}${name(i)}${disputed && s.responded[i] ? I('check', 17) : ''}</span><span>${num(p.marketMode ? marketScores(p)[i] : (s.settlementBalances?.[i] ?? v.balance))}</span><b>${value(i)}</b></div>`,
        )
        .join('')
    if (p.marketMode && !s.marketForfeit)
      content +=
        '<p>Value includes each player’s share of network reserves and eligible refunds. The entire fixed practice pot follows the final weights, without closing trades or fees.</p>'
    else if (!settled)
      content += `<p>All funds, including the bank’s share, follow eligible players’ final cash balances. ${p.phase === 'over' ? 'Properties have been sold.' : 'For an early exit, sell your properties first to include their value.'}</p>`
    if (disputed) {
      content +=
        row('Time to respond', '<span id="countdown"></span>') +
        row('Your response', s.responded[s.me] ? 'Recorded' : 'Required') +
        row('Latest state', '#' + (room?.sequence ?? s.evidence?.sequence ?? 0))
      content += warn(
        'A player who does not respond gets zero. Only a newer signed state restarts the five-minute timer. Estimates above assume all respond.',
      )
      if (!s.responded[s.me] || s.evidence?.sequence > room?.sequence)
        content += btn('dispute', 'Submit latest state', 'upload', 'primary wide')
      content +=
        btn('evidence', 'Submit saved proof', 'file-check-2', 'wide') +
        btn('finalize', 'Finalize after deadline', 'clock', 'wide')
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
  const culprit = bundle.marketFault
    ? await protocol.verifyMarketFault(bundle, bundle.marketFault)
    : null
  modal(
    'verified',
    'Proof verified',
    `<div class="connected">${I('badge-check')}All signatures and moves verified</div>${row('Table', short(p.session))}${row('State', '#' + p.sequence)}${row('Type', p.final ? 'Final' : 'Checkpoint')}<p>Replay matched the signed balances. ${culprit !== null ? 'A separately verified opening from seat ' + (culprit + 1) + ' conflicts with that seat’s signed commitment.' : bundle.meta.marketMode ? 'Market Mode commitments, reveals and trade prices verified. No real funds are involved.' : bundle.meta.earn ? (bundle.completion ? 'Every seat signed the work record for all scheduled rolls. The ledger checks each work proof before issuing OPLY.' : 'This export has no signed completion certificate. It cannot establish OPLY eligibility.') : 'Check the escrow for settlement and response status.'}</p>${btn('close', 'Done', 'check', 'primary wide')}`,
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
      const maxMB = consume === verify ? 36 : 12
      if (file.size > maxMB * 1024 * 1024)
        throw Error('Select a game proof smaller than ' + maxMB + ' MB.')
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
  'unstake',
  'offer',
  'sell',
  'ipo',
  'sellShares',
  'buyShares',
])
async function command(type, id) {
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
    !liveMarketPage(type) &&
    [
      'new',
      'exit',
      'agree',
      'dispute',
      'settings',
      'offline',
      'proof',
      'camera',
      'markets',
      'historyCards',
      'tiles',
      'tile',
      'profile',
      'bank',
    ].includes(type)
  ) {
    toast('Wait for the dice to land.')
    return
  }
  if (
    view?.marketMode &&
    (['marketDesk', 'order', 'orderBuy', 'orderSell', 'submitOrder'].includes(type) ||
      type.startsWith('desk-'))
  ) {
    if (type === 'order') return tilePage(id)
    if (type === 'submitOrder') {
      const submitting = session
      const pending = mx.handle(type, id)
      for (const button of document.querySelectorAll('#decision button')) button.disabled = true
      try {
        await pending
      } finally {
        if (session === submitting) {
          decision()
          schedule()
        }
      }
      return
    }
    if (await mx.handle(type, id)) return
  }
  if (
    canNegotiate() &&
    page === 'firmOffer' &&
    ['offer', 'buyAsset', 'buyShares', 'sellShares'].includes(type)
  ) {
    const a = {
      type,
      id,
      to: Number($('#counterparty').value),
      price: Number($('#lotPrice').value),
    }
    if ($('#quantity')) a.shares = Number($('#quantity').value)
    if (session.social.sendOffer(a)) {
      tab = 'chat'
      closeDialog()
      panels()
      session.social.focusOffer?.(a.to)
    }
    return
  }
  if ((type === 'bid' || type === 'pass') && session.auction) return auctioneer.submit(type)
  if (moves.has(type) && view.marketMode && (session.orderPending || session.busy)) {
    toast('Confirming trade…')
    return
  }
  if (moves.has(type)) {
    if (!mine() || moving || session.busy) return
    const a = { type }
    if (id != null) a.id = id
    if (type === 'bid') a.amount = Number($('#bid').value)
    if (['ipo', 'sellShares', 'buyShares'].includes(type)) {
      a.shares = Number($('#quantity').value)
      a.price = Number($('#lotPrice').value)
      if (type !== 'ipo') a.to = Number($('#counterparty').value)
      tab = 'activity'
      await play(a)
      await queued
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
        tilePage(id)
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
      speed = Number($('#speed').value)
      fast = $('#fast').checked
      if ($('#modelTurns') && modelTurns !== $('#modelTurns').checked) {
        modelTurns = $('#modelTurns').checked
        configureAgents(session)
      }
      setSound($('#sounds').checked)
      closeDialog()
      return
    case 'help':
      help()
      return
    case 'piece':
      piece = id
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
      session.paused = !session.paused
      session.power[session.paused ? 'pause' : 'resume']()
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
      return lobby.connect($('#answer').value)
    case 'ante':
      return lobby.funded ? lobby.fund() : lobby.accept()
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
      profilePage(id)
      return
    case 'readyIPOs':
      modal(
        'listings',
        'Choose a network',
        '<p>Auction a percentage of one network. You keep all remaining shares.</p>' +
          legalActions(view)
            .filter((a) => a.type === 'ipo')
            .map((a) =>
              btn(
                'prepareIPO',
                glyph(a.id, 31) + BOARD[a.id].name + ' · ◈ ' + rent(view, a.id) + ' rent',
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
    case 'firmBuy':
    case 'firmSell':
      return firmTitle(id, type === 'firmBuy')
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
          BOARD.map((t) =>
            tileButton(t, isAsset(t) ? money(listPrice(liveState(), t.id)) : 'Special'),
          ).join(''),
      )
      return
    case 'tile':
      tilePage(id)
      return
    case 'camera':
      board.view()
      return
    case 'chat':
    case 'activity':
    case 'shares':
    case 'holdings':
      if (tab !== type) $('#feed').scrollTop = 0
      tab = type
      panels()
      return
    case 'bank':
      modal(
        'bank',
        'Bank',
        row('Total', money(view.bank)) +
          row('Reserved for sales and stakes', money(view.bank - availableBank(view))) +
          row('Available rewards', money(availableBank(view))) +
          (view.marketMode
            ? row('Market revaluation', money(view.revaluation)) +
              '<p>The bank backs stake and venue refunds. Network reserves are separate and split directly at closing.</p>'
            : '<p>The bank reserves each property’s guaranteed value and all staked credits. Rewards come from the surplus. The full pot is shared at settlement.</p>') +
          btn('exit', 'Check payouts', 'scale', 'wide'),
      )
      return
    case 'revealStatus':
      if (session.revealDeadline) showReveal()
      return
    case 'proof':
      proof()
      return
    case 'download':
      exportProof()
      return
    case 'verify':
      return verify(proofBundle(session))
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
          'A dispute ends play and opens a five-minute response window. Players who fail to respond forfeit their share.',
        ) +
          '<p>Submit the latest signed state now. The timer restarts only for newer evidence. ' +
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
  enableAudio(!mute)
  if (!['sound', 'roll'].includes(type)) sound('click')
  if (type === 'connect' && $('#connection')) $('#connection').textContent = 'Checking WebRTC…'
  const was = el.disabled
  el.disabled = true
  try {
    await command(type, el.dataset.id === undefined ? null : Number(el.dataset.id))
  } catch (e) {
    error(e)
  } finally {
    if ((type === 'pass' || type === 'bid') && session?.auction) auctioneer.draw()
    else if (!['orderBuy', 'orderSell', 'submitOrder'].includes(type) || !el.isConnected)
      el.disabled = was
  }
})
document.addEventListener('keydown', (e) => {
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
  const a = view.phase === 'roll' ? 'roll' : view.phase === 'end' ? 'end' : ''
  if (a) {
    e.preventDefault()
    $('[data-do="' + a + '"]')?.click()
  }
})
if (homeFrame && !inOfflineFrame) {
  const connectionChange = () => {
    if (!session) return
    if (practiceOnly()) {
      if (page === 'new' && !localSetup(setupMode)) newTable('solo')
      if (['leaders', 'invite', 'connect'].includes(page) && !oplyPending()) closeDialog()
      if (session.power && !session.paused) {
        session.paused = true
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
  board = createBoard($('#board'), (i) => {
    if (view && (!moving || view.marketMode)) tilePage(i)
  })
  if (homeFrame) {
    profile = await homePlayer()
    document.documentElement.dataset.homeProfile = profile
  }
  await resumeOrStart()
  $('#loading').remove()
  if (inOfflineFrame) {
    paintOffline()
    notifyHome('cryptopoly-offline-open')
  } else if (homeFrame) void homeCopy.check()
  if (!offlineApp)
    void startDock().catch((e) => toast('Account invitations unavailable. ' + e.message))
}
boot().catch((e) => {
  console.error(e)
  $('#loading').textContent = 'Could not open table. ' + e.message
})
