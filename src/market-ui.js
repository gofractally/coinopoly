import {
  BOARD,
  GROUPS,
  marketSpot,
  marketClaim,
  marketScores,
  marketCash,
  marketShares,
  quoteOrder,
  rent,
  splitShares,
  sharesOf,
} from './engine.js'
import { colors } from './art.js'
import { icon as I } from './icons.js'
import './market-ui.css'

const networks = BOARD.filter((t) => t.kind === 'property')
const fmt = (n) =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pct = (n) => fmt(n * 100) + '%'
const tag = (id) => 'data-id="' + id + '"'
const sum = (a) => a.reduce((x, y) => x + y, 0)
const sign = (v) => (v > 0 ? '+' : '') + fmt(v)
const metrics = (columns) =>
  `<div class="mx-values">${columns.map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join('')}</div>`
// A single independent move per player, at current rents. Movement cards
// never redirect to a network. A locked player must roll an even total.
export function outlook(s, id) {
  const p = s.players.map((q) => {
    const d = (id - q.position + BOARD.length) % BOARD.length
    return q.locked && d % 2 ? 0 : Math.max(0, 6 - Math.abs(d - 7)) / 36
  })
  const any = 1 - p.reduce((x, n) => x * (1 - n), 1)
  const gross = sum(p) * rent(s, id)
  return { p, any, gross }
}
export function marketOptions(selected = false) {
  return `<label class="mx-setting"><span class="mx-glyph">${I('chart-no-axes-column-increasing', 23)}</span><span><strong>Market Mode</strong><small>Trade network shares. Bull and bear cards move prices and rent.</small></span><input id="marketMode" type="checkbox" role="switch" ${selected ? 'checked' : ''}></label>`
}
export const marketHelp = `<h4>Market Mode</h4>
<p>Each network has 100 shares. The relay starts with 20 and quotes a price even before the first landing. Buy the title or win its auction for the other 80. Only credits actually paid into the network can be withdrawn.</p>
<p>Open a property or select it in Market. Each Buy adds one share and each Sell subtracts one. Press Send to trade the net quantity. Closing the property discards unsubmitted changes. You can trade during other players’ turns, even while their dice are rolling. The price reflects the latest signed move. Wait five seconds after a fill before trading again. Each seat can submit up to eight orders per turn. Cash and shares committed to a bid or offer remain reserved. You’ll pay at most the shown cost or receive at least the shown proceeds. If the price moves against you, the trade won’t fill.</p>
<p>When several players trade the same network at once, all fills use one price. Each player first signs the same list of hidden orders and passes. The game reveals and settles automatically. Ties rotate with the turn. No player gains priority through a local timestamp.</p>
<p>Each side pays a 3% trading fee. The exchange owners share those fees. If no exchanges are owned, the fee goes to the bank. An IPO auctions an existing block of the operator’s shares. It creates no extra equity.</p>
<p>Rent is split over all 100 shares. Your dividend goes to cash. Only the relay’s share increases its reserve. Visitors get credit for their own shares. To cover rent shortfalls the game sells venues first, then network shares. Any remaining shortfall reduces the payment proportionally. Hold 81 or more shares in each of the three networks of a color to build or unstake.</p>
<h4>Market cycles</h4>
<p>Draw Bull market or Bear market from Chance to trigger a separate die roll. Add four to get the percentage change, from 5% to 10%. All networks’ prices, reserves and rents move together. Cash stays level. Each move compounds from the current index.</p>
<h4>At closing</h4>
<p>Every funded reserve goes directly to its player-held shares. No final trade or trading fee applies. If you own 10 of the 50 shares in players’ hands, you get one fifth of the reserve. Final balances determine each share of the fixed practice pot.</p>`
// One tick per displayed second. Re-read the session clock so background
// throttling and changes of property or side cannot extend or reset a wait.
const timers = new WeakMap()
export function tradeButton(button, session, seats, valid = true, ready) {
  clearTimeout(timers.get(button))
  const remaining = () => Math.max(0, ...seats.map((seat) => session.tradeRemaining(seat)))
  const initial = valid ? remaining() : 0
  button.disabled = !valid || initial > 0
  button.classList.toggle('trade-wait', initial > 0)
  if (!initial) return
  const label = Array.from(button.childNodes)
  function tick(left) {
    const seconds = Math.ceil(left / 1000)
    button.textContent = 'Trade in ' + seconds + 's'
    timers.set(
      button,
      setTimeout(
        () => {
          if (!button.isConnected || button.closest('dialog:not([open])')) return
          const next = remaining()
          if (next) return tick(next)
          button.classList.remove('trade-wait')
          if (ready) ready()
          else {
            button.replaceChildren(...label)
            button.disabled = false
          }
        },
        left - (seconds - 1) * 1000,
      ),
    )
  }
  tick(initial)
}

export function marketUi({ get, btn, row, glyph, money, name, modal, close, toast, escape }) {
  const coinCache = new Map()
  const coin = (id) => {
    if (!coinCache.has(id)) coinCache.set(id, glyph(id, 31))
    return coinCache.get(id)
  }
  let sort = 'all',
    active,
    quantity = 0,
    shown = null,
    submitting = false
  const $ = (selector) => document.querySelector(selector)
  function item(t, kind, seat) {
    const { s, p } = get()
    const d = p.tiles[t.id],
      held = sharesOf(p, t.id, seat),
      q = outlook(p, t.id)
    const spot = marketSpot(p, t.id)
    const first =
      kind === 'traffic'
        ? pct(q.any) + ' visit'
        : kind === 'owned'
          ? held + '% held'
          : d.issued
            ? 'Relay ' + d.inventory + '%'
            : 'Available'
    const value =
      kind === 'owned' ? marketClaim(p, t.id, seat) : kind === 'traffic' ? q.gross : spot
    const unit =
      kind === 'owned'
        ? 'at close'
        : kind === 'traffic'
          ? d.issued
            ? 'exp. rent'
            : 'if bought'
          : 'per share'
    return `<button class="mx-item" data-do="${kind === 'owned' ? 'tile' : 'order'}" ${tag(t.id)} style="--band:${GROUPS[t.group].color}">${coin(t.id)}<span><b>${t.name}</b><small>${first}</small></span><span><b>◈ ${fmt(value)}</b><small>${unit}</small></span>${I('chevron-right', 15)}</button>`
  }
  function portfolio(seat, small) {
    const { p, s } = get()
    const held = networks.filter((t) => sharesOf(p, t.id, seat) > 0)
    const venues = BOARD.filter(
      (t) => ['pool', 'exchange'].includes(t.kind) && p.tiles[t.id].owner === seat,
    )
    const claims = sum(held.map((t) => marketClaim(p, t.id, seat)))
    return `<div class="mx-assets">${metrics([
      ['Cash', fmt(p.players[seat].balance)],
      ['Claims', fmt(claims)],
      ['At close', fmt(marketScores(p)[seat])],
    ])}
    ${!small ? row('Exchange fees earned', money(p.fees?.[seat] || 0)) + '<p>Closing value includes eligible stake and venue refunds.</p>' : ''}

    ${held.map((t) => item(t, 'owned', seat)).join('')}
    ${venues.map((t) => btn('tile', coin(t.id) + t.name, 'chevron-right', 'wide', tag(t.id))).join('')}
    ${!held.length && !venues.length ? '<p>No shares or venues yet. Cash keeps its value through market moves.</p>' : ''}
    ${btn('marketDesk', 'Open market', 'chart-no-axes-column-increasing', 'wide')}</div>`
  }
  function indexBanner(p) {
    const v = (p.marketIndex - 1) * 100
    return `<div class="mx-index"><span>${I('chart-no-axes-column-increasing', 21)} Market index</span><b>${fmt(p.marketIndex * 100)}</b><span class="${v < 0 ? 'mx-minus' : 'mx-plus'}">${sign(v)}%</span></div>`
  }
  function feed() {
    const { s, p } = get()
    const top = networks
      .filter((t) => p.tiles[t.id].issued)
      .sort((a, b) => outlook(p, b.id).gross - outlook(p, a.id).gross)
    return (
      indexBanner(p) +
      btn('marketDesk', 'Trade all 27 networks', 'arrow-left-right', 'wide primary') +
      `<div class="list-name">${top.length ? 'Active networks' : 'Trade before the first landing'}</div>` +
      (top.length ? top : networks).map((t) => item(t, 'all', s.me)).join('')
    )
  }
  function desk(mode = sort) {
    const { s, p } = get()
    sort = mode
    const own = (t) => sharesOf(p, t.id, s.me)
    const list = networks.filter((t) => sort !== 'owned' || own(t) > 0)
    if (sort === 'traffic') list.sort((a, b) => outlook(p, b.id).gross - outlook(p, a.id).gross)
    const nav = [
      ['all', 'All networks'],
      ['traffic', 'Next rolls'],
      ['owned', 'My shares'],
    ]
      .map(([k, label]) => btn('desk-' + k, label, '', sort === k ? 'selected' : ''))
      .join('')
    const hint =
      sort === 'traffic'
        ? 'One roll per player at current rents, with no bail. Ranked by expected gross rent, including multiple visits. Unowned networks assume a title purchase first.'
        : sort === 'owned'
          ? 'Select a network to inspect the rent split or manage your shares.'
          : 'Select a network to buy or sell shares, even during another player’s turn.'
    modal(
      'marketDesk',
      'Market',
      indexBanner(p) +
        `<div class="segments mx-filters">${nav}</div><p>${hint}</p><div class="mx-list">${list.map((t) => item(t, sort, s.me)).join('') || '<p>You hold cash only. View all networks to trade.</p>'}</div>` +
        btn('markets', 'Market cap rankings', 'layers', 'wide quiet'),
    )
  }
  function equity(t, d, can) {
    const { s, p } = get()
    const { id } = t
    const paid = splitShares(p, id, rent(p, id))
    const units = [...d.shares, d.inventory, d.issued ? 0 : 80]
    const relayPortion = Math.max(0, rent(p, id) - sum(paid.slice(0, p.players.length)))
    const other = ['Relay', 'Bank lot']
    const hues = [...colors.slice(0, p.players.length), '#7e819a', '#464256']
    const line = units
      .map((v, i) =>
        !v
          ? ''
          : `<div class="dividend"><strong><i style="background:${hues[i]}"></i>${i < p.players.length ? name(i) : other[i - p.players.length]}</strong><b>${v}</b>${!d.issued ? '—' : money(i < p.players.length ? paid[i] : relayPortion)}</div>`,
      )
      .join('')
    return `<section class="equity mx-equity"><div class="eq-title">${I('chart-pie', 17)}<b>Network equity</b><small>100 shares</small></div>
    ${metrics([
      ['Reserve', fmt(d.cash)],
      ['Rent', d.issued ? fmt(rent(p, id)) : '—'],
      ['Your claim', fmt(marketClaim(p, id, s.me))],
    ])}
    <div class="allocation">${units.map((v, i) => (v ? `<span style="flex:${v};background:${hues[i]}"></span>` : '')).join('')}</div>
    <div class="dividend labels"><span>Holder</span><span>Shares</span><span>Rent split</span></div>${line}
    ${!d.issued ? '<small>Rent starts once the 80-share title is sold.</small>' : ''}
    ${can('ipo') ? btn('prepareIPO', 'Auction a lot · IPO', 'gavel', 'wide', tag(id)) : ''}
    <div class="trade-buttons">${can('buyShares') ? btn('requestLot', 'Make offer', '', '', tag(id)) : ''}${can('sellShares') ? btn('offerLot', 'Offer shares', '', '', tag(id)) : ''}</div></section>`
  }

  function ticket(id, can, management, details, restore = false) {
    const { p } = get()
    const d = p.tiles[id],
      t = BOARD[id]
    const existing = restore && active === id && $('dialog[open] .mx-ticket')
    if (!existing) {
      active = id
      quantity = 0
      shown = null
      const content = `<div class="mx-ticket">
        <div class="feature">${glyph(id, 51)}<div><h3>${t.name} <small>${t.symbol}</small></h3><span id="mxHeld"></span></div></div>
        <div id="mxPrices"></div>
        <div class="mx-stepper">
          ${btn('orderSell', '<b aria-hidden="true">−</b> Sell', '', 'mx-sell', tag(id) + ' aria-label="Sell" title="Subtract one share"')}
          <div class="mx-quantity"><output id="mxQty" aria-label="Net shares">0</output><small id="mxUnit">shares</small></div>
          ${btn('orderBuy', 'Buy <b aria-hidden="true">+</b>', '', 'mx-buy', tag(id) + ' aria-label="Buy" title="Add one share"')}
        </div>
        <div id="mxQuote" aria-live="polite"></div>
        ${btn('submitOrder', 'Send', '', 'primary wide', tag(id) + ' disabled')}
        <small class="mx-tip">One tap per share. Send confirms the trade.</small>
      </div>
      <div id="mxOwners"></div>
      <div id="mxManagement"></div>
      <details class="mx-odds"></details>
      <details class="mx-network"><summary>${I('layers', 16)} Network details</summary><div></div></details>
      <div class="mx-shortcuts">${btn('marketDesk', 'All networks', 'layout-grid')}</div>`
      modal('tile', 'Trade shares', content)
    }
    $('#mxManagement').innerHTML = management
    $('.mx-network > div').innerHTML = details
    $('#mxOwners').innerHTML = equity(t, d, can)
    updatePrices()
  }
  function updatePrices() {
    const { s, p } = get()
    const d = p.tiles[active]
    const held = d.shares[s.me]
    const outstanding = sum(d.shares)
    const traffic = outlook(p, active)
    $('#mxHeld').textContent =
      `You own ${held}% · ${d.inventory} in relay · ${d.issued ? 'Active' : 'Pre-landing'}`
    $('#mxPrices').innerHTML = metrics([
      ['Market / share', fmt(marketSpot(p, active))],
      ['Close / share', outstanding ? fmt(d.cash / outstanding) : '—'],
      ['Available cash', fmt(Math.max(0, marketCash(p, s.me) - (s.auction?.reserved || 0)))],
    ])
    $('.mx-odds').innerHTML =
      `<summary>${I('dices', 16)} ${pct(traffic.any)} chance of a visit · Next rolls</summary>
    ${p.players.map((pl, k) => row(name(k) + ' · ' + BOARD[pl.position].name, pct(traffic.p[k]))).join('')}
    ${row(d.issued ? 'Expected gross rent' : 'Expected rent if activated', money(+traffic.gross.toFixed(2)))}
    <small>One roll each at current rent, assuming no bail and full payment. Card moves never redirect to a network.</small>`
    preview()
  }
  // The two taps edit one local signed quantity. Only Send calls submitOrder.
  // Keep the player's requested quantity intact when a peer changes inventory.
  function preview() {
    const { s, p } = get()
    const t = BOARD[active],
      d = p.tiles[active]
    const held = d.shares[s.me]
    const maximum = d.inventory - (d.issued ? 1 : 2)
    const minimum = -Math.min(marketShares(p, active, s.me), sum(d.shares) - (d.issued ? 1 : 0))
    const closed =
      s.finished ||
      s.recovery ||
      s.deadline ||
      p.phase === 'over' ||
      s.exitVotes?.some(Boolean) ||
      (!s.local && !s.connected)
    const busy = s.orderPending || submitting
    const sell = $('[data-do=orderSell]'),
      buy = $('[data-do=orderBuy]'),
      submit = $('[data-do=submitOrder]')
    const output = $('#mxQty'),
      box = $('#mxQuote')
    const n = Math.abs(quantity)
    const buying = quantity > 0
    sell.disabled = !!(closed || busy || quantity <= minimum)
    buy.disabled = !!(closed || busy || quantity >= maximum)
    output.value = (buying ? '+' : '') + quantity
    output.className = buying ? 'mx-plus' : quantity < 0 ? 'mx-minus' : ''
    $('#mxUnit').textContent = n === 1 ? 'share' : 'shares'
    shown = null
    let order
    try {
      if (closed) throw Error('Trading is unavailable.')
      if (!n) {
        box.innerHTML = '<span>Buy adds one. Sell subtracts one.</span><b>3% fee</b>'
        submit.textContent = 'Send'
      } else {
        const q = quoteOrder(p, active, s.me, quantity)
        if (
          buying &&
          s.auction?.reserved &&
          Math.round((s.auction.reserved + q.total) * 100) > Math.round(marketCash(p, s.me) * 100)
        )
          throw Error('That cash is reserved for your bid.')
        const after = held + quantity
        const warning =
          held > 80 && after <= 80
            ? '<small class="mx-minus">This sale drops your stake below 81%.</small>'
            : ''
        box.innerHTML = `<span>Your share <b>${held}% → ${after}%</b></span><span>3% fee <b>◈ ${fmt(q.fee)}</b></span>${warning}`
        submit.textContent = `Send · ${buying ? 'Buy' : 'Sell'} ${n} ${t.symbol} · ◈ ${fmt(q.total)}`
        order = { seat: s.me, id: active, quantity, limit: q.limit }
      }
    } catch (e) {
      box.innerHTML = '<span class="mx-minus">' + escape(e.message) + '</span>'
      submit.textContent = 'Send'
    }
    $('.mx-tip').textContent =
      order && s.tradeRemaining() > 0
        ? (buying ? 'Cost including fee' : 'Proceeds after fee') + ' · ◈ ' + fmt(order.limit)
        : 'One tap per share. Send confirms the trade.'
    if (busy) submit.textContent = 'Confirming trade…'
    tradeButton(
      submit,
      s,
      [s.me],
      !busy && !closed && (!!order || (!n && s.tradeRemaining() > 0)),
      preview,
    )
    if (!order) submit.disabled = true
    if (!submit.disabled) shown = order
  }
  function refresh(page) {
    if (page === 'marketDesk') {
      const y = $('dialog').scrollTop
      desk()
      $('dialog').scrollTop = y
    } else if (page === 'tile' && $('dialog[open] .mx-ticket')) updatePrices()
  }
  async function handle(action, id) {
    const { s, p } = get()
    if (!p.marketMode) return false
    if (action === 'marketDesk') desk()
    else if (action.startsWith('desk-')) desk(action.slice(5))
    else if (action === 'orderBuy' || action === 'orderSell') {
      if (submitting || s.orderPending || active !== id) return true
      quantity += action === 'orderBuy' ? 1 : -1
      preview()
    } else if (action === 'submitOrder') {
      if (submitting || s.orderPending) {
        toast('Confirming the current trade…')
        return true
      }
      if (p !== s.state || !shown || shown.id !== id || quantity !== shown.quantity)
        throw Error('Price changed. Review the latest quote.')
      // The signed limit is the total on Send when it was pressed.
      const order = shown
      const button = $('[data-do=submitOrder]')
      submitting = true
      preview()
      try {
        await s.submitOrder(order)
        if (get().s === s && $('dialog[open] [data-do=submitOrder]') === button) close()
      } finally {
        submitting = false
        if (get().s === s && $('dialog[open] .mx-ticket')) updatePrices()
      }
    } else return false
    return true
  }
  return { feed, desk, ticket, portfolio, handle, refresh }
}
