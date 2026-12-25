import { SNAPSHOT, capLabel } from './market.js'
import { CHAIN_ID, TEST_NETWORK } from './network.js'
const testLabel = TEST_NETWORK ? 'test ' : ''
const escrowTitle = TEST_NETWORK ? 'Test escrow' : 'Token escrow'
import './fonts.css'
import './style.css'

import {tradeEditor, legs} from './trade.js'
import {
  BOARD,
  GROUPS,
  isAsset,
  botAction,
  legalActions,
  minBid,
  rent,
  mortgageValue,
  stakeCost,
  unstakeValue,
  totalStaked,
  sellValue,
  redeemCost,
  availableBank,
  createGame,
} from './engine.js'
import * as protocol from './protocol.js'
import { colors, coin, canvas } from './art.js'
import { createBoard } from './board.js'
import { icon as I } from './icons.js'
import { sound, enableAudio } from './audio.js'
import { selectBot } from './strategy.js'
import { learnedBot } from './learned.js'
import { hasHomeAI, homeModels, homeOpponent, modelTerms, onHomeAccountChange } from './home-ai.js'
const $ = (s) => document.querySelector(s)
const html = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  )
const num = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 })
const money = (n) => `<span class="money"><b>Ψ</b> ${num(n)}</span>`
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
const logo = `<svg class="logo" viewBox="0 0 44 46" fill="none" aria-hidden="true"><path fill="#b296ff" d="M22 1 42 12 34 17 22 10 10 17 2 12Z"/><path fill="#916aff" d="M2 15 11 20 11 29 21 35 21 45 2 34Z"/><path fill="#6549ea" d="M42 15 33 20 33 29 23 35 23 45 42 34Z"/><path fill="#56eed5" d="M22 14 30 19 22 24 14 19Z"/><path fill="#2ebdbf" d="M14 21 21 25 21 32 14 28Z"/><path fill="#58dfdf" d="M30 21 23 25 23 32 30 28Z"/></svg>`
import { castNames, lineup, bioPanel, portrait, character, tableBanter } from './cast.js'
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
const pieces = ['Lambo', 'Pizza', 'Doge', 'Rocket']
let piece = 0
let setupMode = 'solo',
  payment = 'practice',
  signal = '',
  keyname = 'You'
let speed = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1
const root = $('#root')
root.innerHTML = `
 <header><div class="nav">
  <div class="brand">${logo}<span>CRYPTOPOLY</span></div>
  <div id="mode"></div><div class="grow"></div>
  ${btn('help', '<span>How to play</span>', 'circle-help', 'quiet help', 'aria-label="How to play"')}
  <span id="volume">${ctrl('sound', 'Mute sound', 'volume-2')}</span>
  ${ctrl('settings', 'Game settings', 'settings-2')}
  ${btn('new', '<span>New game</span>', 'plus', 'new', 'aria-label="New game"')}
 </div></header>
 <div id="idle-ticker" hidden role="timer"></div>
 <main>
  <section class="stage" aria-label="Cryptopoly game board">
   <div id="board" aria-label="3D board. Select any space to inspect it."><div id="decision" aria-live="polite"></div></div>
   <div class="tools">${ctrl('camera', 'Change board angle', 'move-3d')}${ctrl('tiles', 'Explore all spaces', 'layout-grid')}${btn('markets', '<span>Market caps</span>', 'chart-no-axes-column-increasing', 'market-open', 'title="Market caps" aria-label="Market caps"')}</div>
  </section>
  <aside>
   <section class="panel players"><div id="table-tools" hidden></div><div class="heading"><h2>Players</h2><span id="round"></span></div><div id="seats"></div><div id="bank"></div></section>
   <section class="panel feed"><div class="tabs"></div><div id="feed"></div></section>
   <div id="receipt"></div>
  </aside>
 </main>
 <dialog aria-labelledby="heading"></dialog>
 <div id="toast" role="status"></div>
 <div id="loading">${logo} Opening table…</div>
`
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
function modal(name, title, body) {
  clearTimeout(botTimer)
  pauseWatch()
  page = name
  dialog.innerHTML = `<div class="modal-head"><h2 id="heading">${title}</h2>${ctrl('close', 'Close', 'x')}</div><div class="modal-body">${body}</div>`
  if (!dialog.open) dialog.showModal()
  else dialog.scrollTop = 0
  dialog.append(toastNode)
}
function closeDialog() {
  if (page === 'lobby' && lobby?.busy) {
    toast('Wait for the pending approval to finish.')
    return
  }
  if (page === 'lobby' && lobby?.funded && lobby.accepted[lobby.me]) {
    replace(lobby)
    settlement()
    return
  }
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
  const f = character(session, i)
  if (f) return portrait(f, size, 'pilot')
  const id = session.pieces?.[i] ?? i
  return `<img class="pilot" width="${size}" height="${size}" src="${board.avatars[id]}" alt="${pieces[id]}" title="${pieces[id]}">`
}
function name(i) {
  return html(view.players[i]?.name)
}
function mine() {
  return !watch && session && view.actor === session.me && !session.recovery && !session.finished
}
function statusLine(s) {
  if (s.local && opponents.includes(learnedBot)) return learnedBot.label
  return s.local
    ? (watch ? 'Watch · AI via Home' : opponents.some(bot => bot?.active) ? 'Solo · AI via Home' : 'Solo practice')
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
  const trading = available && mine() && !s.paused && ['roll','buy','end'].includes(view.phase) && view.managed<8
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
    (request ? '' : btn('chat','Chat'+(unread?' •':''),'users-round')) + pause
  tick()
}
function chatLog() {
  const record=$('#chat-log')
  if (!record || page!=='chat') return
  record.innerHTML=session.messages.map(m=>{
    const f = character(session,m.seat)
    const mode = m.online ? 'online' : 'offline'
    return f ? '<p class="line-'+mode+'">'+portrait(f,36)+'<span><strong>'+name(m.seat)+'</strong><small>'+
      (m.online?'AI via Home':'Offline')+'</small><br>'+html(m.text)+'</span></p>' :
      '<p><strong>'+name(m.seat)+'</strong> '+html(m.text)+'</p>'
  }).join('') ||
    '<p>'+(session.local?'Say hello, ask about rent or challenge a rival to a deal. Mention a nickname to pick who replies.':'Messages stay at this table.')+'</p>'
  record.scrollTop=record.scrollHeight
}
function openChat(){
  unread=false
  const disclosure = banter ? '<p class="clock-help">Replies are fictional game banter. '+
    (banter.enabled?'A model may receive your next message, the character’s nickname and board position.</p>'+
      btn('local-chat','Switch to offline replies',null,'quiet'):'Replies stay on this device.</p>') : ''
  modal('chat','Table chat',disclosure+'<div id="chat-log"  aria-live="polite"></div><label>Message<input id="chat-text" maxlength="240" autocomplete="off"></label>'+
    btn('chat-send','Send','arrow-right','primary wide')+'<p>Sending a message on your turn resets the idle clock. Offers still expire in 30 seconds.</p>')
  chatLog()
  $('#chat-text').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('[data-do="chat-send"]').click()}}
  $('#chat-text').focus()
  tableTools()
}
function tick() {
  const s=session
  if (!s || !view) return
  const active=s.state && !s.finished && !s.deadline && !s.recovery && view.phase!=='over' && (s.local || s.connected)
  const pending=active && s.state.phase==='offer'
  const seconds=pending?s.offerRemaining():0
  for(const clock of document.querySelectorAll('[data-offer-clock]'))
    clock.textContent=pending?(s.paused?'Paused · ':'')+seconds+'s':''
  const remaining=s.idleRemaining?.()??0
  const show=active && !watch && !s.paused && !pending && s.idleSeconds && s.idleSeconds-remaining>=60 && (mine()||!s.local)
  const ticker=idleTicker
  const host=dialog.open?dialog:root
  if (ticker.parentElement!==host) host.append(ticker)
  ticker.hidden=!show
  const clockText=remaining ? Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0') : 'Time up'
  if(show) ticker.textContent=(mine()?'Your turn':view.players[view.actor].name+' idle')+' · '+clockText
  if(!active || s.paused || expiring || moving || working || s.busy || view!==s.state || s.exitVotes?.some(Boolean)) return
  const offerDue=pending && !seconds && (s.local || mine())
  const idleDue=!pending && show && !remaining && !s.funded && mine()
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

function openDeal(counter=false,preset,to) {
  if(!mine()||session.paused||moving||working||view.phase==='over')return
  const s=session, state=view
  const asking=state.offer?.type==='request'
  modal('trade',counter && !asking?'Counteroffer':'Trade',
    (!counter && state.players.filter(p=>!p.out).length>1?
    btn('invite-offers','Ask the table for offers','users-round','wide')+
    '<p>Hear from each player in seat order, or build a direct offer below. Each offer lasts 30 seconds.</p>':'')+
    '<div id="deal-editor"></div>')
  $('#deal-editor').append(tradeEditor({
    state, seat:s.me, to, counter, preset, name, html, money, glyph, BOARD,
    onSend:async action=>{
      if(s!==session || s.state!==state || !mine())throw Error('This turn has changed.')
      await play(action)
      if(page==='trade')closeDialog()
    }
  }))
  tick()
}
function offerCard(p, controls) {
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
function openIPO(id){
  const t=BOARD[id]
  modal('ipo','List '+html(t.name),'<p>Sell a share of rent and eventual sale proceeds. The highest bidder pays you. You can list this network only once.</p>'+
    row('Network rent',money(rent(view,id)))+row('Sale value',money(sellValue(view,id)))+
    '<div class="fields"><label>Shares of 100<input type="number" id="ipo-shares" min="1" max="99" value="25"></label><label>Opening bid for lot<input type="number" id="ipo-price" min="1" max="4000" value="'+Math.ceil(sellValue(view,id)/4)+'"></label></div>'+
    btn('ipo-start','Open share auction','gavel','primary wide','data-id="'+id+'"'))
}

function panels() {
  tableTools()
  const s = session,
    p = view,
    g = GROUPS[p.hotGroup]
  $('#mode').innerHTML =
    `<span class="light ${!s.local && !s.connected ? 'off' : ''}"></span>${statusLine(s)}`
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
      return `<button class="seat ${active ? 'active' : ''}" style="--player:${colors[i]}" data-do="profile" data-id="${i}" aria-label="${name(i)} portfolio${isBot ? ' · ' + html(strategy) : ''}">
    ${avatar(i)}<div class="who"><div><span class="rank">${rank?rank+'.':opening?.length?'⚄ '+opening.at(-1):''}</span><strong>${name(i)}</strong>${isBot ? '<span class="bot">' + (bot?.active ? 'AI' : 'BOT') + '</span>' : !s.local && i === s.me ? '<span class="bot">YOU</span>' : ''}${person.locked ? I('lock-keyhole', 14) : ''}</div>
    ${person.out ? '<small class="retired">'+(person.out==='bankrupt'?'Bankrupt':'Resigned')+'</small>' : bot ? `<small class="model-name" title="${html(strategy)}">${html(strategy)}</small>` :
      `<small>${I('layers', 14)} ${holdings} ${holdings === 1 ? 'property' : 'properties'}</small>`}</div>
    <div class="amount">${money(person.balance)}${active ? '<small>' + (mine() ? 'Your turn' : watch ? 'Active' : 'Playing') + '</small>' : ''}</div>
    </button>`
    })
    .join('')
  $('#bank').innerHTML =
    `<button data-do="bank">${I('landmark', 18)}Bank<span class="grow"></span>${money(p.bank)}</button>`
  $('.tabs').innerHTML = [
    ['activity', 'Activity', 'history'],
    ['holdings', 'Portfolio', 'wallet'],
  ]
    .map(([id, label, ic]) => btn(id, label, ic, tab === id ? 'chosen' : ''))
    .join('')
  const log = p.log
    .slice(1)
    .reverse()
    .map((t) => {
      let symbol = t.includes('rolled')
        ? 'dices'
        : t.includes('auction') || t.includes(' bid ')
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
  const turns = p.phase === 'order' ? '' :
    p.phase === 'roll'
      ? mine()
        ? 'Your turn. Roll the dice!'
        : name(p.actor) + ' is up next.'
      : ''
  if (turns && !s.finished) log.unshift(['dices', turns, colors[p.actor]])
  if (p.round === 1)
    log.push([
      'flame',
      `<strong style="color:${g.color}">${g.name}</strong> earns 50% more rent this round.`,
      g.color,
    ])
  log.push(['rocket', `All ${p.players.length} players started at Genesis.`, '#ae9aff'])
  $('#feed').innerHTML =
    tab === 'activity'
      ? log
          .map(
            ([ic, t, col]) =>
              `<div class="log"><i style="--ink:${col || '#a79ed2'}">${I(ic, 16)}</i><span>${t}</span></div>`,
          )
          .join('')
      : holdings(watch ? p.actor : s.me, true)
  $('#feed').scrollTop = 0
  const st =
    s.room?.status === 'lobby'
      ? 'Awaiting ante'
      : s.deadline
        ? 'Response window'
        : s.finished
          ? s.funded && !['settled', 'cancelled'].includes(s.room?.status)
            ? 'Exit signed'
            : 'Game settled'
          : !s.local && !s.connected
            ? 'Peer disconnected'
            : 'Signed state'
  $('#receipt').innerHTML =
    `<button data-do="proof">${I('shield-check', 19)}<span>${st}</span><code>#${String(s.evidence?.sequence || 0).padStart(3, '0')}</code>${I('chevron-right', 17)}</button>${btn('exit', 'Exit', 'log-out', 'exit')}`
}
function holdings(i, small = false) {
  const owns = BOARD.filter((t) => view.tiles[t.id].shares ? view.tiles[t.id].shares[i]>0 : view.tiles[t.id].owner === i)
  if (!owns.length)
    return `<div class="empty">${I('layers-3', 29)}<strong>No properties yet</strong><span>Buy a property when you land on it, or win one at auction.</span></div>`
  return owns
    .map((t) =>
      tileButton(
        t,
        view.tiles[t.id].shares ? view.tiles[t.id].shares[i]+' shares' : view.tiles[t.id].mortgaged
          ? 'Mortgaged'
          : t.kind === 'property'
            ? (view.tiles[t.id].level
                ? `<b class="stake-pill">${I('coins', 13)}${view.tiles[t.id].level}</b>`
                : '') +
              'Rent ' +
              money(rent(view, t.id))
            : 'Fee ' + feeText(t, i),
      ),
    )
    .join('')
}
function tileButton(t, txt) {
  return `<button class="tile-link" data-do="tile" data-id="${t.id}">${glyph(t.id, 32)} <strong>${t.name}</strong>${t.kind === 'property' ? `<i class="set-dot" style="background:${GROUPS[t.group].color}"></i>` : ''}<span>${txt}</span>${I('chevron-right', 16)}</button>`
}
function auctionCard(p, actions, status) {
  const a = p.auction, t = BOARD[a.id], group = GROUPS[t.group]
  const ipo = a.kind === 'ipo'
  const count = activeInSet(p, t, p.actor)
  const projected = group
    ? t.rent * (1 + (count === 2 ? 1 : count === 1 ? 0.25 : 0) + (p.hotGroup === t.group ? 0.5 : 0))
    : t.fees[Math.min(count, t.fees.length - 1)]
  const stat = (label, amount) => `<div><dt>${label}</dt><dd>${amount}</dd></div>`
  const fee = t.kind === 'pool' ? projected + '× roll' : money(projected)
  const schedule = group
    ? `Base rent ${money(t.rent)} · Two in set +25% · Full set +100%`
    : t.kind === 'pool' ? '1 pool: 3× dice total · Both pools: 8× dice total'
      : '1–4 exchanges: ' + t.fees.map(num).join(' / ') + ' credits per visit'
  const bid = a.bidder < 0 ? 'Opening bid' : 'Next bid'
  const details = ipo
    ? `<p class="lot-details">${name(a.seller)} is offering ${a.shares} of 100 shares. The lot receives ${a.shares}% of rent and liquidation proceeds.</p>`
    : `<p class="lot-details">${schedule}</p>`
  const lotTitle = ipo ? `IPO · ${a.shares}% share lot` : 'Property auction'
  return `<section class="auction-card" aria-label="${lotTitle}" style="--lot-color:${group?.color || '#8ee4d3'}">
    <div class="lot-head">${glyph(t.id, 46)}<div><small>${lotTitle}</small><h3>${html(t.name)}</h3><span>${group ? html(group.name + ' · ' + t.symbol) : t.kind === 'pool' ? 'Mining pool' : 'Exchange'}</span></div></div>
    <dl class="lot-stats">${stat(ipo ? 'Network price' : 'List price', money(t.price))}${stat(ipo ? 'Network rent' : group ? 'Bidder’s rent' : 'Bidder’s fee', ipo ? money(rent(p,t.id)) : fee)}${stat(bid, money(minBid(p)))}</dl>
    ${details}
    <footer><p>${a.bidder < 0 ? 'No bids yet' : name(a.bidder) + ' leads at ' + money(a.bid)} · ${status || name(p.actor) + ' to bid'}</p><div class="actions">${actions}</div></footer>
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
    title = ''
  area.dataset.phase=p.phase
  const onTurn = mineNow ? 'Your turn' : name(p.actor) + '’s turn'
  const act = (t, label, ic, cls = 'primary') => btn(t, label, ic, cls, can(t) ? '' : 'disabled')
  if (moving) {
    area.innerHTML = `<div class="turn quiet-turn">Rolling…</div>`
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
    output = `<div class="waiting">${s.local ? I('bot', 19) : I('radio', 18)} ${html({ order:'Rolling for order', buy: 'Considering a purchase', auction: 'Considering bid', offer: 'Reviewing an offer', roll: 'Preparing to roll', end: 'Finishing turn' }[p.phase])} <b>•••</b></div>`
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
    title = p.doubles ? (p.doubles===2?'Two doubles · one more sends you to jail':'Doubles · roll again') : p.players[p.turn].locked ? 'Locked · roll even to move' : onTurn
    output = act('roll', 'Roll dice', 'dices', 'primary roll')
    if (can('bail')) output += act('bail', 'Unlock Ψ 25', 'lock-keyhole-open', 'secondary')
  } else if (p.phase === 'buy') {
    const t = BOARD[p.players[p.actor].position]
    title =
      t.kind === 'property'
        ? `${t.name} <span>·</span> Rent Ψ ${rent(p, t.id)}`
        : `${t.name} <span>·</span> ${t.kind === 'pool' ? 'Mining pool' : 'Exchange'} · ${t.fees[activeInSet(p, t, s.me)]}${t.kind === 'pool' ? '× roll' : ' fee'}`
    output =
      act('buy', 'Buy Ψ ' + t.price, 'shopping-cart') +
      act('auction', 'Auction', 'gavel', 'secondary')
  } else if (p.phase === 'auction') {
    if (can('bid'))
      output +=
        `<input aria-label="Bid amount" id="bid" type="number" min="${minBid(p)}" max="${p.players[p.actor].balance}" value="${minBid(p)}">` +
        act('bid', 'Bid', 'gavel')
    output += act('pass', 'Pass', '', 'secondary')
  } else if (p.phase === 'offer') {
    const request=p.offer.type==='request'
    output = (request?'':act('accept','Accept','handshake')) +
      (request||p.managed<8 ? btn('counter',request?'Make offer':'Counter','','secondary') : '') +
      act('decline',p.tradeQueue?'Pass':'Decline','','secondary')
  } else {
    title = p.card ? html(p.card.title) : html(p.log.at(-1))
    if (p.card) extra = btn('card', 'View card', 'sparkles', 'secondary')
    const here = p.players[p.actor].position
    if (
      !extra &&
      BOARD[here].kind === 'property' &&
      p.tiles[here].owner === s.me &&
      !p.tiles[here].mortgaged
    )
      extra = btn('tile', 'Staking', 'coins', 'secondary', `data-id="${here}"`)
    output = act('end', p.doubles ? 'Take extra turn' : 'End turn', 'arrow-right') + extra
  }
  if (p.phase==='offer' && p.offer && s.state && !s.paused && !s.finished && !s.deadline && !s.recovery &&
      (s.local || s.connected) && !s.exitVotes?.some(Boolean)) {
    area.innerHTML=offerCard(p,output)
    tick()
    return
  }
  if (!s.paused && p.phase === 'auction' && p.auction && s.state && !s.finished && !s.deadline && !s.recovery &&
      (s.local || s.connected) && !s.exitVotes?.some(Boolean)) {
    area.innerHTML = auctionCard(p, output, watch && !watch.moves ? 'Paused' : '')
    return
  }
  const turn = ['order','roll'].includes(p.phase) && !s.finished && !s.deadline && !s.recovery
  area.innerHTML = `<div class="turn ${turn ? 'is-turn' : ''}" style="--turn:${colors[p.actor]}">${title}</div><div class="actions">${output}</div>`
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
    !page && !moving && !working && view.phase !== 'over' && !mine() &&
    (!watch || (watch.moves > 0 && !document.hidden))
}
function schedule() {
  clearTimeout(botTimer)
  if (!mayRun() || (botTask && !botTask.action)) return
  const s = session, move = view
  botTimer = setTimeout(async () => {
    if (s !== session || view !== move || !mayRun()) return
    try {
      // The actor can differ from the player whose turn it is, notably
      // in auctions and trades. A paused move retains its answer so
      // resuming never issues a second paid request for that choice.
      if (!botTask) {
        const task = botTask = {}
        const bot = opponents[move.actor]
        const action = bot
          ? await selectBot(move, botAction, bot, 45000)
          : await selectBot(move, botAction, opponents.length ? null : undefined)
        if (task !== botTask) return
        task.action = action
      }
      if (s !== session || view !== move || !mayRun()) return
      const action = botTask.action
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
function replace(s, models, strategy = 'offline') {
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
  session = s
  if (s.local && !watch) banter = tableBanter(s,models,strategy==='ai' && !!$('#live-banter')?.checked,i=>opponents[i]?.active)
  unread=false
  moving = false
  working = false
  queued = Promise.resolve()
  tab = 'activity'
  view = s.state || createGame(s.names, s.maxRounds)
  closeDialog()
  draw()
  schedule()
}
function changed(s, event) {
  if (event === 'error') {
    error(s.error)
    return
  }
  if (s === lobby) {
    if (event === 'start') {
      replace(s)
      sound('turn')
    } else if (page === 'lobby' && (s.ready || s.accepted[s.me])) lobbyPage()
    else if (page === 'lobby' && $('#connection')) $('#connection').textContent = s.status
    return
  }
  if (s !== session) return
  if (event==='clock'||event==='chat') {
    if(event==='chat'){
      const last=s.messages.at(-1)
      if(page==='chat')chatLog()
      else if(last?.seat!==s.me){unread=true;toast('New table message')}
    }
    tableTools()
    if(s.paused)clearTimeout(botTimer)
    if(s.paused || !$('#bid')) decision()
    schedule()
    return
  }
  const state = s.state,
    action = s.lastAction
  queued = queued
    .then(async () => {
      if (s !== session) return
      if (event === 'move') {
        if (['trade','resign','ipo'].includes(page)) closeDialog()
        if(state.phase==='offer' && state.actor===s.me && !watch && !['exit','dispute','new'].includes(page) && dialog.open) closeDialog()
        previous = view
        if (action.type === 'roll') {
          moving = true
          decision()
          await board.roll(
            previous,
            state,
            speed * (s.local && (watch || previous.actor !== s.me) ? (fast ? 0.14 : 0.67) : 1),
          )
          if (s !== session) return
          moving = false
        } else if (['buy', 'accept', 'stake', 'unstake', 'bid'].includes(action.type)) sound('buy')
        view = state
        if (watch && previous.round !== state.round) watch.moves = 0
        draw()
        if (view.phase === 'over') {
          if (s.local) await s.exit()
          else settlement()
        } else if (view.card && action.type === 'roll' && mine()) showCard()
        else if (view.actor !== previous.actor && mine()) sound('turn')
        if (page === 'profile' || page === 'tile') closeDialog()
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
  if (moving || working || session.busy || session.paused) throw Error('Wait until play resumes.')
  working = true
  try {
    await session.play(action)
  } finally {
    working = false
    schedule()
  }
}
async function solo(count = 4, rounds = 0, ante = 1000, token = 'PSI', models, strategy, idleSeconds=savedIdle) {
  const s = await protocol.practice(
    {
      names: castNames().slice(0, count).map((name, i) => i || strategy === 'watch' ? name : 'You'),
      maxRounds: rounds, idleSeconds,
      token,
      ante,
      piece,
    },
    { onChange: changed },
  )
  replace(s, models, strategy)
}

function marketList() {
  const ordered = BOARD.filter((t) => t.kind === 'property').sort((a, b) => a.rank - b.rank)
  let output = `<p class="intro">Each color connects three neighbors. Prices and base rents increase with market cap as you move clockwise from Genesis.</p><p>CoinGecko · ${SNAPSHOT} · 27 selected networks · USD</p>`
  for (let i = 0; i < GROUPS.length; i++) {
    const set = ordered.slice(i * 3, i * 3 + 3)
    const g = GROUPS[set[0].group]
    output += `<section class="market-group" style="--tint:${g.color}"><div><b>${g.name}</b><small>Market cap</small><small>Price</small></div>${set.map((t) => `<button class="market-row" data-do="tile" data-id="${t.id}"><div><b>#${t.rank}</b>${glyph(t.id, 28)}<strong>${t.name}</strong></div><span>${capLabel(t.cap)}</span>${money(t.price)}</button>`).join('')}</section>`
  }
  output +=
    '<p>Exchanges and mining pools have their own fee schedules and do not count toward color sets.</p>' +
    btn('tiles', 'View all 40 spaces', 'layout-grid', 'wide')
  modal('markets', 'Market caps', output)
}
function activeInSet(s, t, i) {
  if (i < 0) return 0
  return BOARD.filter(
    (other) =>
      other.kind === t.kind &&
      other.group === t.group &&
      s.tiles[other.id].owner === i &&
      !s.tiles[other.id].mortgaged,
  ).length
}
function feeText(t, i) {
  if (t.kind === 'pool') return t.fees[Math.max(0, activeInSet(view, t, i) - 1)] + '× roll'
  if (t.kind === 'exchange') return 'Ψ ' + t.fees[Math.max(0, activeInSet(view, t, i) - 1)]
  return 'Ψ ' + rent(view, t.id)
}
function stakingPanel(t, d, can) {
  const { id } = t,
    unit = t.price / 2,
    next = stakeCost(view, id)
  const delta = (t.rent * 3) / 4
  const income = d.mortgaged
    ? 'Redeem to resume staking and rent.'
    : d.level === 2
      ? `Maximum boost · +${money(2 * delta)} rent per visit`
      : `Next rent ${money(rent(view, id) + delta)} (+${money(delta)} per visit)`
  const label = d.level ? money(totalStaked(view, id)) + ' staked' : 'Empty'
  const slots = [1, 2]
    .map((k) => `<i class="${k <= d.level ? 'full' : ''}">${I('coins', 17)}</i>`)
    .join('')
  return `<section class="stakes">
     <div class="stake-head"><b>Staking · ${d.level}/2</b>${slots}<span>${label}</span></div>
     <div class="stake-income">${income}</div>
     <div class="stake-buttons">
     ${can('stake') ? btn('stake', 'Stake Ψ ' + next, 'coins', 'primary', `data-id="${id}"`) : ''}
     ${can('unstake') ? btn('unstake', 'Unstake +Ψ ' + unstakeValue(view, id), '', '', `data-id="${id}"`) : ''}
     </div>
     <small>Stake ${money(unit)} for +75% of base rent. Unstaking or selling returns 80% (${money(Math.floor(unit * 0.8))} per stake). Trades include stakes.</small>
   </section>`
}
function tilePage(id) {
  const s = session,
    t = BOARD[id],
    p = view,
    d = p.tiles[id],
    group = GROUPS[t.group],
    owned = d.owner >= 0
  const moves = mine() ? legalActions(p).filter((a) => a.id === id) : []
  const can = (x) => moves.some((a) => a.type === x)
  let content = `<div class="feature">${glyph(id, 65)}<div><h3>${t.name}</h3><span style="color:${group?.color || '#ad9cff'}">${group ? group.name + ' · ' + t.symbol : t.kind === 'exchange' ? 'Exchange' : t.kind === 'pool' ? 'Mining pool' : 'Special space'}</span></div></div>`
  if (isAsset(t)) {
    if (group) {
      content += `<button data-do="markets" class="cap-stat"><span>Board #${t.rank} · ${capLabel(t.cap)} USD</span>${I('chevron-right', 16)}</button><small class="source">CoinGecko #${t.globalRank} worldwide · ${SNAPSHOT}${t.symbol === 'EOS' ? '<br>EOS uses the current network token, Vaulta (A).' : t.symbol === 'BTS' ? '<br>Latest BitShares quote on file · 2026-12-23' : ''}</small>`
    } else content += '<p>' + html(t.description) + '</p>'
    const label = owned ? name(d.owner) : 'Available'
    content +=
      row(d.shares?'Operator':'Owner', label) +
      row('List price', money(t.price)) +
      row(
        group ? 'Current rent' : 'Visitor fee',
        d.mortgaged ? 'Paused' : group ? money(rent(p, id)) : feeText(t, d.owner),
      )
    if (d.shares && owned) {
      content+='<h4>Shareholders</h4>'+d.shares.map((qty,i)=>qty?row(name(i),qty+'%'):'').join('')
    }
    if (mine() && !session.paused && ['roll','end','buy'].includes(p.phase) && p.managed<8) {
      if(owned&&!d.mortgaged)content+=btn('trade',d.shares?'Trade shares':'Build a trade','arrow-left-right','wide',`data-id="${id}"`)
      if(legalActions(p).some(m=>m.type==='ipo' && m.id===id))content+=btn('ipo','Open an IPO','gavel','primary wide',`data-id="${id}"`)
    }
    const related = BOARD.filter((x) => x.kind === t.kind && x.group === t.group)
    content += row(
      group ? 'Your active set' : t.kind === 'pool' ? 'Your active pools' : 'Your active exchanges',
      activeInSet(p, t, s.me) + ' / ' + related.length,
    )
    if (t.kind === 'pool')
      content += row(
        'Fee on a roll of 7',
        money(d.mortgaged ? 0 : t.fees[Math.max(0, activeInSet(p, t, d.owner) - 1)] * 7),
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
    if (owned) {
      if (group) content += stakingPanel(t, d, can)
      content += row('Sale value', money(sellValue(p, id)))
      if (d.mortgaged) content += row('Redemption cost', money(redeemCost(p, id)))
      if (can('mortgage'))
        content += btn(
          'mortgage',
          'Mortgage · receive Ψ ' + mortgageValue(p, id),
          'landmark',
          'wide',
          `data-id="${id}"`,
        )
      if (can('redeem'))
        content += btn(
          'redeem',
          'Redeem · pay Ψ ' + redeemCost(p, id),
          'lock-keyhole-open',
          'wide',
          `data-id="${id}"`,
        )
      if (can('sell'))
        content += btn(
          'sell',
          'Sell to bank · Ψ ' + sellValue(p, id),
          'hand-coins',
          'wide',
          `data-id="${id}"`,
        )
      if (!moves.length && s.me === d.owner)
        content +=
          '<p>Manage this property during your turn, outside auctions and offers. Limit of eight changes per turn.</p>'
    } else if (mine() && p.phase === 'buy' && p.players[s.me].position === id)
      content += btn('close', 'Review purchase', 'shopping-cart', 'wide primary')
    else
      content += group
        ? '<p>Land here to buy this network or send it to auction. Two active networks of the same color boost base rent by 25%. Holding all three doubles base rent. Add up to two stakes to earn an extra 75% of base rent per stake.</p>'
        : '<p>Land here to buy or auction this property. You can sell, trade or mortgage it. Fees pause during a mortgage.</p>'
  } else content += '<p>' + html(t.description) + '</p>'
  modal('tile', 'Board space', content)
}
function showCard() {
  const c = view.card
  if (c)
    modal(
      'card',
      c.title==='Double Spend Attack' ? 'Validator Jail' : 'Signal card',
      `<div class="signal-card">${glyph(BOARD.find((x) => x.kind === 'event').id, 78)}<h3>${html(c.title)}</h3><p>${html(c.text)}</p></div>` +
        btn('close', 'Continue', 'arrow-right', 'primary wide'),
    )
}
function help() {
  modal(
    'help',
    'How to play',
    `
 <p class="intro">Each player starts with Ψ 1,000. Win by being the last player left. If you cannot cover a debt after emergency financing, you are bankrupt. You can resign on your move through Game settings.</p>
 <h4>Roll for order</h4>
 <p>Everyone rolls two dice. Highest goes first. Tied players roll again to settle their places. Opening rolls never move pieces or earn extra turns.</p>
 <p>During play, doubles earn another turn after you resolve your landing. Three doubles in a row trigger a Double Spend Attack. Go straight to Validator Jail. Going to jail ends the streak.</p>
 <p>Signals slightly favor the last active player in the order. About one in ten favorable draws flips against the first player, and the reverse applies to the last. Middle players and the dice stay neutral.</p>
 <h4>Trades, shares and time</h4>
 <p>Choose Trade to make an offer or ask the table. Include cash, whole properties or IPO shares on both sides. Accept, counter or pass within 30 seconds. Each reply gets a fresh clock. A pause stops both clocks.</p>
 <p>Own all three networks of a color and stake on each. Select a network, then Open an IPO. Sell 1–99 shares in an auction. Holders split rent and the eventual sale proceeds.</p>
 <p>Tap a rival to see their bio and portfolio. Type a nickname in Chat to address a specific character.</p>
 <p>Send a chat message or make a move to reset your idle clock. After one minute the remaining time appears. Peer games require agreement to pause.</p>
 <h4>On your turn</h4>
 <p>Roll both dice and move clockwise. Buy an available property or send it to auction. Pass to drop out of a bidding round. The highest bidder pays the bank. Visiting a rival’s active network costs you rent.</p>
 <h4>Market caps</h4>
 <p>The 27 networks rise in market cap from #27 to #1. Each color keeps three networks together. The order follows a CoinGecko snapshot from ${SNAPSHOT}, fixed for the match. Every step in rank adds 10 to the price and 4 to base rent.</p>
 ${btn('markets', 'See ranked networks', 'chart-no-axes-column-increasing', 'wide')}
 <h4>Exchanges and mining pools</h4>
 <p>Collect Coinbase, Kraken, OKX and Binance. Visitors pay 20, 45, 80 or 125 credits for one through four active exchanges. Each mining pool earns three times the visitor’s roll. With both Foundry USA and AntPool active, the multiplier rises to eight.</p>
 <h4>Build a portfolio</h4>
 <p>Tap properties to sell, mortgage or offer them to other players. Earn 25% more base rent for holding a pair of active networks, or double rent for all three. </p>
 <h4>Stake on your networks</h4>
 <p>Open a network you own in Portfolio. Lock half its list price in game credits to add 75% of base rent. Stack two stakes for up to 150% extra. Gold coins show how many stakes a network holds.</p>
 <p>Unstaking returns 80% of the credits. The bank keeps 20%. Selling releases each stake at the same rate. A trade passes the stakes to the buyer. Mortgaging pauses rent and locks stakes until you redeem or sell.</p>
 <p>One group earns a rotating 50% bonus each round. Mortgaged properties earn no rent. If you run short, the bank automatically mortgages or sells properties to cover debts.</p>
 <h4>Special spaces</h4>
 <p>Signal cards can change your balance or send you to Validator Jail. If locked, pay 25 or roll an even total to move. An odd total costs one move. Crossing Genesis earns up to 45, subject to bank reserves.</p>
 <h4>Settlement</h4>
 <p>Game credits are separate from the ante. In a normal finish, properties sell automatically. Early exits use only cash on hand. Sell holdings first to include their value. All players sign the closing state to split the entire pot in proportion to final balances.</p>
 <p>In a dispute, submit or acknowledge the latest state before the five-minute deadline. Newer evidence restarts the timer. A player who never responds forfeits their share.</p>
 <p>Solo and WebRTC practice use simulated tokens. ${TEST_NETWORK ? 'The PsiDE sandbox uses disposable test tokens.' : 'A live wallet table uses real funds and spending requires wallet approval.'}</p>
 ${btn('tiles', 'Explore all 40 spaces', 'layout-grid', 'wide')}${btn('close', 'Back to game', 'arrow-right', 'primary wide')}`,
  )
}
function settings() {
  modal(
    'settings',
    'Game settings',
    `
 ${row('This table’s idle timeout',idleLabel(session.idleSeconds))}
 ${idleSelect('idle-pref')}
 ${mine() && view.maxRounds===0 && !session.paused && !['order','over'].includes(view.phase) ? btn('resign','Resign game','log-out','wide'):''}
 <label>Animation speed<select id="speed"><option value="1" ${speed === 1 ? 'selected' : ''}>Normal</option><option value=".45" ${speed === 0.45 ? 'selected' : ''}>Fast</option><option value="0" ${speed === 0 ? 'selected' : ''}>Instant</option></select></label>
 <label class="check"><input type="checkbox" id="fast" ${fast ? 'checked' : ''}>Quick computer turns</label>
 <label class="check"><input type="checkbox" id="sounds" ${!mute ? 'checked' : ''}>Sound effects</label>
 <p>Space rolls the dice or ends your turn. Escape closes an open panel.</p>
 ${btn('saveSettings', 'Save settings', 'check', 'primary wide')}${btn('proof', 'Inspect signed game', 'shield-check', 'wide')}${btn('exit', 'Exit and settle', 'log-out', 'wide')}`,
  )
}
function newTable(mode = 'solo') {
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
  if (lobby?.accepted[lobby.me] || lobby?.busy) {
    lobbyPage()
    return
  }
  if (lobby) {
    lobby.close()
    lobby = null
  }
  signal = ''
  setupMode = mode
  const online = mode !== 'solo',
    invite = mode === 'join',
    funded = online && payment === 'sandbox',
    escrow = window.cryptopolyEscrow
  const label = (id, t, ic) => btn('mode-' + id, t, ic, mode === id ? 'selected' : '')
  modal(
    'new',
    'New game',
    `
 <div class="segments">${label('solo', 'Solo', 'bot')}${label('host', 'Host', 'radio')}${label('join', 'Join', 'link-2')}</div>
 <div class="piece-picker"><strong>Choose your piece</strong>
 <div class="piece-row" role="group" aria-label="Game piece">
 ${pieces.map((name, i) => btn('piece', `<img src="${board.avatars[i]}" width="65" height="65" alt="">${name}`, '', 'piece-choice' + (i === piece ? ' selected' : ''), `data-id="${i}" aria-pressed="${i === piece}"`)).join('')}
 </div>
 ${invite ? '<small>The host picks first. If you match, you get the first available piece. Check both choices before accepting.</small>' : ''}</div>
 ${
   online
     ? `<p>Connect two browsers directly using a private WebRTC invite. Start on the same network. No signaling server is needed.</p>
 <label>Display name<input id="name" maxlength="24" value="${html(keyname === 'You' ? '' : keyname)}" placeholder="${invite ? 'Player 2' : 'Player 1'}"></label>
 <label>Table type<select id="payment"><option value="practice">Practice · simulated tokens</option><option value="sandbox" ${funded ? 'selected' : ''} ${escrow ? '' : 'disabled'}>${TEST_NETWORK ? 'PsiDE test wallet' : 'Live wallet · real funds'}${escrow ? '' : ' · requires Home'}</option></select></label>`
     : `<p>Practice with game credits. Built-in opponents play offline.</p><label>Table size<select id="count"><option value="2">1 opponent</option><option value="3">2 opponents</option><option value="4" selected>3 opponents</option></select></label>
 <label>Strategy<select id="opponent"><option value="offline">Built-in · offline</option><option value="learned">${learnedBot.label}</option>${hasHomeAI() ? '<option value="ai">AI via Home</option><option value="watch">Watch AI vs AI</option>' : ''}</select></label>
 <p id="learned-note" hidden>Trained on 1,412 games played by three AI strategies. Runs entirely on this device.</p>
 <h4>Choose your rivals</h4>
 <div id="lineup"></div>
 <p class="clock-help">Fictional characters. Open a bio to meet the founder behind each one.</p>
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
 ${
   !invite
     ? `${idleSelect()}<p class="clock-help">Last player standing wins. A countdown appears after one minute without a move or chat. ${funded?'Wallet games alert both players. No turn is auto-signed for inactivity.':'On timeout, play advances without spending on a bid or purchase.'} Offers expire in 30 seconds.</p>
 <div class="fields"><label>${funded ? (TEST_NETWORK ? 'Test ante' : 'Live ante') : 'Practice ante'}<input id="ante" min="1" type="number" value="${funded ? 1 : 1000}"></label><label>${funded ? 'PSI or token ID' : 'Token'}<input maxlength="16" id="token" value="PSI"></label></div>`
     : `<label>Invite from host<textarea id="invite" placeholder="Paste the CP1 invite here" spellcheck="false"></textarea></label>`
 }
 ${funded ? warn(TEST_NETWORK ? 'Test PSI uses whole tokens. Other token IDs use minimum units. Both players must use the same disposable ledger.' : 'Real funds. PSI uses whole tokens. Other IDs use minimum units. Verify the network, token and counterparties. You can lose your entire ante.') : online ? warn('No real funds. Both players must verify connectivity and accept the terms before play.') : '<p>Each player gets 1,000 game credits regardless of the simulated ante.</p>'}
 ${session.evidence?.sequence && !session.finished ? warn('Starting another game replaces this practice table. Export a proof first if you want a record.') : ''}
 ${btn('start', online ? (invite ? 'Create answer' : 'Create invite') : 'Start game', online ? 'link-2' : 'play', 'primary wide')}
 ${escrow ? btn('recover', 'Recover ' + testLabel + 'escrow', 'history', 'wide') : ''}`,
  )
  const strategy = $('#opponent')
  if (strategy) {
    const updateModels = () => {
      if (!$('#ai-picker').hidden && !$('#ai-refresh').disabled) renderChoices()
    }
    const renderCast = () => lineup(updateModels)
    renderCast()
    strategy.onchange = () => { renderCast(); refreshModels(false) }
    $('#count').onchange = () => { renderCast(); updateModels() }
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
  const watching = $('#opponent').value === 'watch'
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
  const strategy = $('#opponent').value, watching = strategy === 'watch'
  const useAI = strategy === 'ai' || watching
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
      : 'Choose Share models to let Cryptopoly see a chat model. Manage existing shares in AI.'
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
onHomeAccountChange(() => {
  ++discovery
  tableModels = []
  if ($('#opponent') && $('#opponent').value !== 'learned') {
    $('#opponent').value = 'offline'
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
  const token = ($('#token')?.value || 'PSI').trim().toUpperCase(),
    ante = Number($('#ante')?.value ?? 1),
    maxRounds = 0,
    idleSeconds = $('#idleSeconds') ? rememberIdle(Number($('#idleSeconds').value)) : savedIdle
  if (setupMode === 'solo') {
    const strategy = $('#opponent')?.value || 'offline'
    const models = strategy === 'ai' || strategy === 'watch' ? chosenModels() : null
    if (models && !models.some(Boolean)) throw Error('Choose a shared model or play offline.')
    await solo(Number($('#count').value), maxRounds, ante, token, models, strategy, idleSeconds)
    return
  }
  keyname = $('#name').value.trim()
  const input = $('#invite')?.value
  if (lobby) lobby.close()
  const target = (lobby = protocol.peer(
    {
      name: keyname,
      piece,
      maxRounds, idleSeconds,
      ante,
      token,
      escrow: payment === 'sandbox' ? window.cryptopolyEscrow : undefined,
    },
    { onChange: changed },
  ))
  const msg = await (setupMode === 'host' ? target.invite() : target.join(input))
  if (target !== lobby || page !== 'new') {
    target.close()
    return
  }
  signal = msg
  lobbyPage()
}
function lobbyPage() {
  const l = lobby
  if (!l) return
  const me = l.me,
    ok = l.accepted[me],
    guest = me === 1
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
  const txt = l.funded ? testLabel + l.token : 'practice ' + l.token
  modal(
    'lobby',
    'Confirm table',
    `
 <div class="connected">${I(l.connected ? 'shield-check' : 'unplug', 22)}${l.connected ? 'WebRTC verified' : 'Peer disconnected'}</div>
 ${l.openingRoll ? '<p>Roll highest to start. Doubles earn an extra turn. Signals slightly favor the last active player and disadvantage the first.</p>' : ''}
 ${row('Players', l.names.map(html).join(' · '))}${row('Pieces', l.pieces.map((id) => pieces[id]).join(' · '))}${row('Finish', l.maxRounds?l.maxRounds+' rounds':'Last player standing')}${row('Idle timeout',idleLabel(l.idleSeconds))}${row('Each ante', num(l.ante) + ' ' + html(txt))}
 ${row('Table', short(l.sessionId))}
 ${l.funded ? row('Accounts', l.terms.accounts.map(html).join(' · ')) + row('Network', short(CHAIN_ID)) + row('Token ID', html(l.tokenId)) + row('Minimum units', html(l.terms.ante)) : ''}
 ${l.funded && !TEST_NETWORK ? warn('Real token transfer. Leaving before responding can cost your full stake. Save an escrow backup and keep the table open.') : ''}
 ${l.terms.commitments.map((c, i) => row('Seed ' + (i + 1), short(c))).join('')}
 <details><summary>Full table ID and seed commitments</summary><code class="hash">${[l.sessionId, ...l.terms.commitments].map(html).join('<br><br>')}</code></details>
 <p>Market snapshot ${SNAPSHOT} · 27 networks, 4 exchanges, 2 pools.</p><p>Compare table IDs before accepting. A disputed exit requires a response within five minutes or you lose your share.</p>
 ${ok ? warn(html(l.status)) : btn('ante', l.funded ? 'Approve ' + testLabel + 'ante' : 'Accept practice ante', 'shield-check', 'primary wide', !l.connected ? 'disabled' : '')}
 ${l.funded ? btn('backupLobby', 'Save escrow backup', 'download', 'wide') + btn('refreshLobby', 'Refresh escrow', 'refresh-cw', 'wide') + (ok ? btn('manageLobby', 'Manage escrow', 'wallet', 'wide') : '') : ''}`,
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
    'Cryptopoly-' + s.sessionId.slice(0, 10) + '-' + (s.evidence?.sequence ?? 'lobby') + '.json'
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
 <div class="connected">${I('shield-check')}${p ? `${p.signatures.length} / ${s.names.length} signatures · state #${p.sequence}` : 'Awaiting both antes'}</div>
 ${row('Mode', statusLine(s))}${row('Table', short(s.sessionId))}${row('Ante', num(s.ante) + ' ' + html(s.token))}
 ${p ? row('Latest roll', view.dice[0] ? view.dice.join(' + ') : 'No roll yet') + row('Type', p.final ? 'Signed exit' : 'Checkpoint') : ''}
 ${p ? `<h4>State hash</h4><code class="hash">${html(p.hash)}</code>` : ''}
 <p>Every move is signed. Each die uses a new contribution from every seat and the previous roll digest. The exported proof contains the full public transcript.</p>
 ${s.local ? warn('All practice keys are held in this tab. These signatures test the rules and cannot withdraw funds.') : ''}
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
}
function settlement() {
  const s = session,
    p = view,
    paid = s.funded,
    room = s.room,
    waiting = room?.status === 'lobby'
  const settled = paid ? ['settled', 'cancelled'].includes(room?.status) : s.finished
  const vote = s.exitVotes[s.me],
    other = s.exitVotes[1 - s.me],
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
  const unit = html(s.token)
  const value = (i) => {
    if (paid && s.payoutUnits?.[i] !== undefined) {
      const v = BigInt(s.payoutUnits[i])
      return s.tokenId === 1
        ? (v / 10000n).toString() + '.' + String(v % 10000n).padStart(4, '0')
        : v.toString()
    }
    return s.payouts?.[i] === undefined ? '—' : num(s.payouts[i])
  }
  let content = `<div class="connected">${I(settled ? 'trophy' : 'scale')}${paid ? escrowTitle : 'Practice'} · ${num(s.ante * s.names.length)} ${unit} pot</div>`
  if (p.phase === 'over')
    content += `<h3>${p.winner === null ? 'Tie game' : !watch && s.me === p.winner ? 'You win!' : name(p.winner) + ' wins!'}</h3>`
  if (opponents.some(Boolean))
    content += p.players.map((_, i) => opponents[i] ? row(name(i), html(opponents[i].active ? opponents[i].label : opponents[i].label + ' → built-in')) : '').join('')
  if (waiting) {
    content +=
      warn(
        'The other player has not funded their seat. Cancel after the lobby timer to refund the ante.',
      ) +
      row('Lobby time left', '<span id="countdown"></span>') +
      btn('cancel', 'Cancel lobby', 'clock', 'wide')
  } else {
    content +=
      `<div class="pay-header"><span>Player</span><span>Cash</span><span>${settled ? 'Payout' : 'Estimate'} · ${unit}</span></div>` +
      p.players
        .map(
          (v, i) =>
            `<div class="payout"><span>${avatar(i, 34)}${name(i)}${disputed && s.responded[i] ? I('check', 17) : ''}</span><span>${num(s.settlementBalances?.[i] ?? v.balance)}</span><b>${value(i)}</b></div>`,
        )
        .join('')
    if (!settled)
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
        if (vote) content += warn('Waiting for the other player to agree.')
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
    `<div class="connected">${I('badge-check')}All signatures and moves verified</div>${row('Table', short(p.session))}${row('State', '#' + p.sequence)}${row('Type', p.final ? 'Final' : 'Checkpoint')}<p>Replay matched the signed balances. Check the escrow for settlement and response status.</p>${btn('close', 'Done', 'check', 'primary wide')}`,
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
  'unstake',
  'offer',
  'sell',
  'mortgage',
  'redeem',
])
async function command(type, id) {
  if (
    moving &&
    [
      'new',
      'exit',
      'agree',
      'dispute',
      'settings',
      'proof',
      'camera',
      'markets',
      'tiles',
      'tile',
      'profile',
      'bank',
    ].includes(type)
  ) {
    toast('Wait for the dice to land.')
    return
  }
  if (moves.has(type)) {
    if (!mine() || moving || session.busy || session.paused) return
    const a = { type }
    if (id != null) a.id = id
    if (type === 'bid') a.amount = Number($('#bid').value)
    if (type === 'offer') {
      a.to = Number($('#buyer').value)
      a.price = Number($('#ask').value)
    }
    if (page === 'tile' && (type === 'stake' || type === 'unstake')) {
      if (working) return
      const s = session
      await play(a)
      await queued
      if (s === session && !page && mine() && view.tiles[id].owner === s.me) tilePage(id)
      return
    }
    if (page === 'tile') closeDialog()
    return play(a)
  }
  switch (type) {
    case 'close':
      closeDialog()
      return
    case 'chat':
      return openChat()
    case 'local-chat':
      banter?.disable()
      openChat()
      return
    case 'chat-send':
      session.chat($('#chat-text').value)
      if (banter) void banter.answer(session.messages.at(-1).text).catch(error)
      $('#chat-text').value=''
      $('#chat-text').focus()
      return
    case 'clock-pause':
    case 'clock-agree':
      return session.requestPause()
    case 'clock-resume':
      return session.resume()
    case 'clock-cancel':
      return session.declinePause()
    case 'trade':
      return openDeal(false,id,id!=null?view.tiles[id].owner:undefined)
    case 'counter':
      return openDeal(true)
    case 'invite-offers':
      await play({type:'openTrade'})
      if(page==='trade')closeDialog()
      return
    case 'ipo':
      return openIPO(id)
    case 'ipo-start':
      await play({type:'ipo', id, shares:Number($('#ipo-shares').value), price:Number($('#ipo-price').value)})
      if(page==='ipo')closeDialog()
      return
    case 'resign':
      return modal('resign','Resign this game?',warn('You give up all cash, property, shares and any claim to the pot. The remaining players continue.')+
        btn('resign-confirm','Resign now','log-out','primary wide')+btn('close','Keep playing','play','wide'))
    case 'resign-confirm':
      if(!mine()||session.paused||view.maxRounds!==0||view.phase==='over') throw Error('Wait for your move.')
      await play({type:'resign'})
      if(page==='resign')closeDialog()
      return
    case 'sound':
      setSound(mute)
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
    case 'fast':
      fast = !fast
      panels()
      decision()
      schedule()
      return
    case 'settings':
      settings()
      return
    case 'saveSettings':
      rememberIdle(Number($('#idle-pref').value))
      speed = Number($('#speed').value)
      fast = $('#fast').checked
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
    case 'new':
      newTable()
      return
    case 'mode-solo':
    case 'mode-host':
    case 'mode-join':
      newTable(type.slice(5))
      return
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
    case 'card':
      showCard()
      return
    case 'profile':
      modal(
        'profile',
        name(id) + ' · Portfolio',
        bioPanel(character(session,id)) +
        (view.order?.length ? row('Turn order', (view.order.indexOf(id)+1)+' of '+view.order.length) : '') +
        (view.openingRolls?.[id].length ? row('Opening rolls', view.openingRolls[id].join(' → ')) : '') +
        (opponents[id] ? row('Strategy', html(opponents[id].active ? opponents[id].label : 'Built-in · offline')) : '') +
          row('Balance', money(view.players[id].balance)) +
          row('Piece', pieces[session.pieces?.[id] ?? id]) +
          row(
            'Staked credits',
            money(
              view.tiles.reduce(
                (sum, d, j) => sum + (d.owner === id ? totalStaked(view, j) : 0),
                0,
              ),
            ),
          ) +
          row('Position', BOARD[view.players[id].position].name) +
          holdings(id),
      )
      return
    case 'markets':
      marketList()
      return
    case 'tiles':
      modal(
        'tiles',
        'Explore the board',
        btn('markets', 'Market cap rankings', 'chart-no-axes-column-increasing', 'wide') +
          BOARD.map((t) => tileButton(t, isAsset(t) ? money(t.price) : 'Special')).join(''),
      )
      return
    case 'tile':
      tilePage(id)
      return
    case 'camera':
      board.view()
      return
    case 'activity':
    case 'holdings':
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
          '<p>The bank reserves each property’s guaranteed value and all staked credits. Rewards come from the surplus. The full pot is shared at settlement.</p>' +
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
  if (e.target.id === 'payment') {
    payment = e.target.value
    keyname = $('#name').value.trim()
    newTable(setupMode)
  }
})
document.addEventListener('click', async (e) => {
  const el = e.target.closest('button[data-do]')
  if (!el || el.disabled) return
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
    el.disabled = was
  }
})
document.addEventListener('keydown', (e) => {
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
async function boot() {
  if (!crypto?.subtle)
    throw Error('Open in a current browser using a local file, localhost or HTTPS.')
  await Promise.all(
    ['900 48px Display', '700 24px Space', '800 24px Body'].map((x) =>
      document.fonts.load(x).catch(() => {}),
    ),
  )
  board = createBoard($('#board'), (i) => {
    if (!moving && view) tilePage(i)
  })
  await solo()
  $('#loading').remove()
}
boot().catch((e) => {
  console.error(e)
  $('#loading').textContent = 'Could not open table. ' + e.message
})
