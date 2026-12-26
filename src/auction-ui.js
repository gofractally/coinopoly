import { BOARD } from './engine.js'
import './auction-ui.css'

// A single bid editor is shared by all snapshots of the same auction. A
// remote raise updates the suggested price, never a number being typed.
export function auctionUI({ get, name, btn, num }) {
  let timer,
    hash,
    dirty = false
  const decision = document.querySelector('#decision')
  const dialog = document.querySelector('dialog')
  function stop() {
    clearInterval(timer)
    timer = hash = undefined
    dialog.querySelector('.auction-return')?.remove()
  }
  function count() {
    const s = get(),
      a = s?.auction
    if (!a || s.finished || a.hash !== hash) return stop()
    const seconds = Math.max(0, Math.ceil((a.deadline - Date.now()) / 1000))
    const remaining = a.closing ? 'Closing' : seconds ? seconds + 's' : 'Confirming'
    const clock = decision.querySelector('time')
    if (clock) {
      clock.textContent = remaining
      clock.classList.toggle('last-call', seconds <= 3 && !a.closing)
    }
    let back = dialog.querySelector('.auction-return')
    if (!dialog.open || a.final[s.me] || a.closing || !seconds) {
      back?.remove()
      return
    }
    if (!back) {
      back = document.createElement('button')
      back.className = 'auction-return'
      back.dataset.do = 'close'
      dialog.querySelector('.modal-head')?.after(back)
    }
    back.textContent = 'Return to ' + BOARD[a.id].name + ' auction · ' + remaining
  }
  function draw() {
    const s = get(),
      a = s?.auction
    const lot = s?.state?.auction
    if (
      !a ||
      !lot ||
      s.finished ||
      s.recovery ||
      s.deadline ||
      s.exitVotes?.some(Boolean) ||
      (!s.local && !s.connected)
    ) {
      stop()
      return false
    }
    const key = a.hash
    const previous = decision.querySelector('.live-auction')
    if (hash !== key || !previous) {
      stop()
      hash = key
      dirty = false
      decision.innerHTML = `<section class="live-auction">
       <div class="auction-title"><b>${BOARD[lot.id].name} ${lot.kind === 'ipo' ? '· ' + lot.shares + '% IPO' : '· Auction'}</b><time></time></div>
       <div class="auction-high" aria-live="polite"></div>
       <div class="actions auction-actions">
        <input id="bid" type="number" aria-label="Bid amount" inputmode="${s.marketMode ? 'decimal' : 'numeric'}" step="${s.marketMode ? '.01' : '1'}">
        ${btn('bid', 'Bid', 'gavel', 'primary')}
        ${btn('pass', 'Pass', '', 'secondary')}
       </div>
       <div class="auction-status"></div>
      </section>`
      const input = decision.querySelector('#bid')
      input.oninput = () => {
        dirty = true
      }
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.repeat) {
          e.preventDefault()
          decision.querySelector('[data-do=bid]')?.click()
        }
      }
      timer = setInterval(count, 250)
    }
    const mine = a.bids[s.me],
      leader = a.high
    const mayBid = !a.closing && !a.final[s.me] && s.me !== lot.seller
    const high =
      leader < 0
        ? 'Opening bid · ◈ ' + num(lot.price)
        : `<strong style="color:var(--bright)">${leader === s.me ? 'You' : name(leader)}</strong> ${leader === s.me ? 'lead' : 'leads'} · ◈ ${num(a.bids[leader])}`
    decision.querySelector('.auction-high').innerHTML = high
    const controls = decision.querySelector('.auction-actions')
    const status = decision.querySelector('.auction-status')
    const field = controls.querySelector('#bid')
    controls.hidden = !mayBid
    status.hidden = mayBid
    if (mayBid) {
      field.min = a.minimum
      field.max = a.limit
      if (!dirty) field.value = a.minimum
      field.disabled = a.minimum > a.limit
      controls.querySelector('[data-do=bid]').disabled = field.disabled
      controls.querySelector('[data-do=pass]').textContent = mine ? 'Hold bid' : 'Pass'
    } else {
      status.textContent = a.closing
        ? 'Confirming result…'
        : s.me === lot.seller
          ? 'Your offering'
          : mine
            ? 'Your final bid · ◈ ' + num(mine)
            : 'You passed'
    }
    count()
    return true
  }
  async function submit(type) {
    const s = get(),
      a = s?.auction
    if (!a || hash !== a.hash) throw Error('This auction has ended.')
    const input = decision.querySelector('#bid')
    if (type === 'bid' && (!input.value || !input.reportValidity())) return
    const amount = type === 'bid' ? Number(input.value) : 0
    dirty = false
    await s.bid(amount)
    if (get() === s && s.auction?.hash === a.hash) draw()
  }
  return { draw, stop, submit, count }
}
