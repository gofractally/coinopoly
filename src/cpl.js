import { icon } from './icons.js'
import { mark } from './mark.js'
import { TEST_NETWORK } from './network.js'
import { officialCpl, transferDetails } from './rooms.js'

export const cplIcon = `<img src="${mark}" class="cpl-mark" width="32" height="32" alt="">`
const wallet = () => globalThis.cryptopolyEscrow
const pretty = (s) => {
  if (!/^\d+\.\d{2}$/.test(s)) throw Error('Invalid CPL amount.')
  const [units, cents] = s.split('.')
  return BigInt(units).toLocaleString('en-US') + '.' + cents
}
const positive = (s) => /^\d+\.\d{2}$/.test(s) && BigInt(s.replace('.', '')) > 0n
let active = false
export const cplPending = () => active
export const cplCard = () => `<section class="cpl-card compact" data-free>
 <div class="cpl-line">${cplIcon}<div><strong>Cryptopoly</strong><small class="cpl-note">cryptopoly.cpl · Two decimals</small></div></div>
 <button type="button" class="wide" data-cpl="collect" hidden></button>
 <span class="cpl-result" role="status" aria-live="polite"></span>
</section>`

export const rankingPanel = (canEarn) => `<section class="cpl-panel">
 <div class="cpl-total"><span>${cplIcon}<span>Your total <b id="cplWho"></b></span></span><strong><b id="cplTotal">—</b> CPL</strong></div>
 ${cplCard()}
 <p class="rank-facts">${canEarn ? 'Choose Invite and Earn CPL to start a free PoWeR Play game. All players must finish every round and sign the roll proofs. Solo games and practice earn nothing.' : 'PoWeR Play is unavailable on this network. Practice is free. You can use existing CPL for transfers and wallet games.'}</p>
 <div class="cpl-actions">
  <button type="button" data-cpl="balance">${icon('wallet', 16)}<span>Wallet balance</span></button>
  <button type="button" data-cpl="transfer" aria-expanded="false">${icon('send-horizontal', 16)}Send CPL</button>
 </div>
 <form id="cplSend" hidden>
  <div class="fields"><label>Recipient<input id="recipient" placeholder="@account" autocomplete="off" maxlength="25" required></label>
  <label>Amount in CPL<input id="transferAmount" placeholder="0.00" inputmode="decimal" maxlength="21" autocomplete="off" required></label></div>
  <small>Only the recipient can collect this transfer. Sending CPL to @ex is blocked.</small>
  <button type="submit" class="wide primary">Review in Wallet ${icon('arrow-up-right', 16)}</button>
 </form>
 <div class="cpl-section"><h3>Top holders</h3><button class="quiet" type="button" data-cpl="refresh" aria-label="Refresh leaderboard">${icon('refresh-cw', 16)}</button></div>
 <div class="rank-table"><div class="rank-row rank-labels"><span>#</span><span>Account</span><span>Total CPL</span></div><div id="holders" aria-live="polite"></div></div>
 <button type="button" class="wide quiet" data-cpl="more" hidden>Show more</button>
 <p class="rank-facts">Ranked by total CPL held for each account, including uncollected transfers. Antes in the game pot do not count until paid out. ${TEST_NETWORK ? 'Test balances disappear when this ledger resets.' : ''}</p>
 <details class="terms-detail"><summary>About CPL and privacy</summary><p>Account names and CPL totals are public. The @cryptopoly issuer can see transfers and retains the token controls required by Tokens for transfer rules, including recall, freeze and cancellation. CPL is a free game token with no cash value. You can play without a wallet in Practice.</p></details>
</section>`

function holderRow(holder, rank, current) {
  const line = document.createElement('div')
  line.className = 'rank-row' + (current ? ' is-me' : '')
  const pos = document.createElement('b')
  pos.textContent = String(rank)
  const name = document.createElement('strong')
  name.textContent = '@' + holder.user
  if (current) {
    const tag = document.createElement('small')
    tag.textContent = 'You'
    name.append(tag)
  }
  const total = document.createElement('span')
  total.textContent = pretty(holder.balance)
  line.append(pos, name, total)
  return line
}

export async function mountCpl(container, { update, fail, showRanks = false } = {}) {
  const w = wallet()
  if (!w?.cpl || !container) return
  const get = (q) => container.querySelector(q)
  const collect = get('[data-cpl="collect"]')
  const message = get('.cpl-result')
  const form = get('form')
  const note = get('.cpl-note')
  const more = get('[data-cpl="more"]')
  const limit = 25
  let rendering = 0
  const msg = (text, isError = false) => {
    message.textContent = text
    message.classList.toggle('bad', isError)
  }
  const refresh = async () => {
    const tag = ++rendering
    const t = await officialCpl(w)
    const inbox = t ? await w.cplInbox() : '0.00'
    const ranking = showRanks ? await w.leaderboard('', limit) : null
    if (!container.isConnected || tag !== rendering) return
    note.textContent =
      'cryptopoly.cpl' +
      (t ? ' · #' + t.id : '') +
      (t && t.balance !== null ? ' · Wallet ' + pretty(t.balance) : '')
    collect.hidden = !positive(inbox)
    collect.textContent = 'Collect ' + pretty(inbox) + ' CPL from inbox'
    if (!ranking) return
    const { me } = ranking
    get('#cplWho').textContent = me ? '· @' + me.user : ''
    get('#cplTotal').textContent = pretty(me?.balance ?? '0.00')
    get('[data-cpl="transfer"]').disabled = !t
    get('[data-cpl="balance"] span').textContent =
      t?.balance != null ? 'Update balance' : 'Wallet balance'
    const list = get('#holders')
    list.replaceChildren(
      ...ranking.rows.map((r, i) => holderRow(r, i + 1, me && r.account === me.account)),
    )
    if (!ranking.rows.length) {
      const empty = document.createElement('div')
      empty.className = 'rank-empty'
      empty.textContent = 'No CPL holders on this ledger yet.'
      list.append(empty)
    }
    more.hidden = !ranking.next
    more.dataset.cursor = ranking.next || ''
  }
  const action = async (type) => {
    if (active) return
    if (type === 'transfer') {
      form.hidden = !form.hidden
      get('[data-cpl="transfer"]').setAttribute('aria-expanded', String(!form.hidden))
      if (!form.hidden) get('#recipient').focus()
      return
    }
    active = true
    container.setAttribute('aria-busy', 'true')
    const buttons = [...container.querySelectorAll('button:enabled')]
    buttons.forEach((b) => (b.disabled = true))
    ++rendering
    let completed = false
    try {
      if (type === 'more') {
        const cursor = more.dataset.cursor
        const target = get('#holders')
        const count = target.childElementCount
        const page = await w.leaderboard(cursor, 25)
        if (!container.isConnected) return
        for (const [i, r] of page.rows.entries())
          target.append(holderRow(r, count + 1 + i, page.me && r.account === page.me.account))
        more.hidden = !page.next
        more.dataset.cursor = page.next || ''
        return
      }
      if (type === 'balance') {
        if (!(await w.readWallet())) throw Error('Balance access declined.')
        msg('')
      } else if (type === 'collect') {
        msg('Check your Wallet to accept CPL.')
        await w.acceptCpl()
        if (!container.isConnected) return
        msg('Review the incoming CPL in Wallet.')
        await w.collectCpl()
        msg('CPL collected into your wallet.')
      } else if (type === 'send') {
        const { user, amount } = transferDetails(
          get('#recipient').value,
          get('#transferAmount').value,
        )
        if (user === 'ex') throw Error('CPL cannot be sent to @ex.')
        msg('Check the recipient and amount in Wallet.')
        await w.sendCpl(user, amount)
        form.reset()
        form.hidden = true
        get('[data-cpl="transfer"]').setAttribute('aria-expanded', 'false')
        msg(pretty(amount) + ' CPL sent to @' + user + '.')
      } else msg('')
      completed = true
    } catch (e) {
      msg(e.message, true)
    } finally {
      active = false
      container.removeAttribute('aria-busy')
      buttons.forEach((b) => (b.disabled = false))
      if (container.isConnected && type !== 'more') {
        if (completed) update?.()
        await refresh().catch(fail)
      }
    }
  }
  container.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-cpl]')
    if (button) void action(button.dataset.cpl).catch(fail)
  })
  form?.addEventListener('submit', (e) => {
    e.preventDefault()
    void action('send').catch(fail)
  })
  await refresh()
  // Only poll a visible first page. Do not restart a user's paged list or
  // issue background requests after the panel closes.
  if (showRanks) {
    const tick = async () => {
      if (!container.isConnected || !container.closest('dialog[open]')) return
      if (
        !active &&
        !document.hidden &&
        form.hidden &&
        get('#holders').childElementCount <= limit
      ) {
        try {
          await refresh()
        } catch (e) {
          msg(e.message, true)
          return
        }
      }
      setTimeout(tick, 5000)
    }
    setTimeout(tick, 5000)
  }
}
