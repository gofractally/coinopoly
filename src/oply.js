import { agreeOply, reviewingOply, viewOplyRules } from './oply-terms.js'
import { icon } from './icons.js'
import { mark } from './mark.js'
import { TEST_NETWORK } from './network.js'
import { officialOply, transferDetails } from './rooms.js'

export const oplyIcon = `<img src="${mark}" class="oply-mark" width="32" height="32" alt="">`
const wallet = () => globalThis.cryptopolyEscrow
const pretty = (s) => {
  if (!/^\d+\.\d{2}$/.test(s)) throw Error('Invalid OPLY amount.')
  const [units, cents] = s.split('.')
  return BigInt(units).toLocaleString('en-US') + '.' + cents
}
const positive = (s) => /^\d+\.\d{2}$/.test(s) && BigInt(s.replace('.', '')) > 0n
function netAmount(node, player) {
  const net = player?.net ?? '0.00'
  if (!/^-?\d+\.\d{2}$/.test(net) || BigInt(net.replace('.', '')) !== BigInt(player?.units ?? 0))
    throw Error('Invalid OPLY match result.')
  const units = BigInt(player?.units ?? 0)
  node.dataset.sign = units > 0n ? 'gain' : units < 0n ? 'loss' : 'even'
  node.textContent = (units > 0n ? '+' : units < 0n ? '-' : '') + pretty(net.replace(/^-/, ''))
}
let active = false
export const oplyPending = () => active || reviewingOply()
export const oplyCard = () => `<section class="oply-card compact" data-free>
 <div class="oply-line">${oplyIcon}<div><strong>Pending inbox</strong><small class="oply-address">@oply</small></div><button type="button" class="oply-read" data-oply="rules">Play rules</button></div>
 <div class="oply-inbox"><strong data-oply-amount aria-live="polite">— OPLY</strong>
  <button type="button" data-oply="collect" hidden>Withdraw</button></div>
 <small class="oply-hint">Winnings and gifts wait here until you withdraw.</small>
 <small class="oply-note"></small>
 <span class="oply-result" role="status" aria-live="polite"></span>
</section>`

export const rankingPanel = (canEarn) => `<section class="oply-panel">
 <div class="oply-total"><span>${oplyIcon}<span>Total net winnings <b id="oplyWho"></b></span></span>
  <strong><b id="oplyTotal">—</b> OPLY</strong>
  <small>Completed PoWeR Play games · <b id="oplyGames">—</b></small>
 </div>
 ${oplyCard()}
 <div class="oply-actions">
  <button type="button" data-oply="balance">${icon('wallet', 16)}<span>Wallet balance</span></button>
  <button type="button" data-oply="transfer" aria-expanded="false" disabled>${icon('send-horizontal', 16)}Send OPLY</button>
 </div>
 <form id="oplySend" hidden>
  <div class="fields"><label>Recipient<input id="recipient" placeholder="@account" autocomplete="off" maxlength="25" required></label>
  <label>Amount in OPLY<input id="transferAmount" placeholder="0.00" inputmode="decimal" maxlength="21" autocomplete="off" required></label></div>
  <small>Gifts only. Never ask for anything in return. The contract blocks @ex.</small>
  <button type="submit" class="wide primary">Review in Wallet ${icon('arrow-up-right', 16)}</button>
 </form>
 <div class="oply-section"><h3>PoWeR Play standings</h3><button class="quiet" type="button" data-oply="refresh" aria-label="Refresh leaderboard">${icon('refresh-cw', 16)}</button></div>
 <p class="rank-facts">Only verified PoWeR Play games affect your score. Your net is your share of each pool minus 1,000 play credits. Withdrawals and gifts never affect rank.</p>
 <div class="rank-table"><div class="rank-row rank-labels"><span>#</span><span>Account</span><span>Games</span><span>Net OPLY</span></div><div id="holders" aria-live="polite"></div></div>
 <button type="button" class="wide quiet" data-oply="more" hidden>Show more</button>
 <p class="rank-facts">${canEarn ? 'Play at least 10 fixed rounds over 10 minutes or more. Finish every round together and sign the result.' : 'PoWeR Play is unavailable on this network. You can still play a free OPLY game with friends.'} ${TEST_NETWORK ? 'Test scores and balances disappear when this ledger resets.' : ''}</p>
 <details class="terms-detail"><summary>About OPLY and privacy</summary><p>Account names, match scores and game counts are public. The @oply issuer can see balances and transfers, freeze or recall tokens and cancel OPLY. OPLY has no cash value. Free games never require a Wallet deposit.</p></details>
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
  const games = document.createElement('span')
  games.className = 'rank-games'
  games.textContent = String(holder.games)
  const total = document.createElement('span')
  total.className = 'rank-net'
  netAmount(total, holder)
  line.append(pos, name, games, total)
  return line
}

export async function mountOply(container, { update, fail, showRanks = false } = {}) {
  const w = wallet()
  if (!w?.oplyInbox || !container) return
  const get = (q) => container.querySelector(q)
  const collect = get('[data-oply="collect"]')
  const message = get('.oply-result')
  const form = get('form')
  const note = get('.oply-note')
  const address = get('.oply-address')
  const amount = get('[data-oply-amount]')
  const hint = get('.oply-hint')
  const user = globalThis.cryptopolyDock?.account
  if (user) address.textContent = '@oply/' + user
  const more = get('[data-oply="more"]')
  const limit = 25
  let rendering = 0
  const msg = (text, isError = false) => {
    message.textContent = text
    message.classList.toggle('bad', isError)
  }
  const refresh = async () => {
    const tag = ++rendering
    // Reading an inbox or leaderboard never requests Wallet access.
    const inbox = await w.oplyInbox()
    if (!container.isConnected || tag !== rendering) return
    amount.textContent = pretty(inbox) + ' OPLY'
    collect.hidden = !showRanks || !positive(inbox)
    hint.textContent = !showRanks
      ? 'Only your Wallet balance can fund a deposit. Withdraw pending OPLY from OPLY ranks.'
      : positive(inbox)
        ? 'Withdraw whenever you like. Review the play rules and approve the transfer in Wallet.'
        : 'Winnings and gifts appear here automatically.'
    if (!showRanks) return
    get('[data-oply="transfer"]').disabled = typeof w.sendOply !== 'function'
    const ranking = await w.leaderboard('', limit)
    if (!container.isConnected || tag !== rendering) return
    const { me } = ranking
    get('#oplyWho').textContent = me ? '· @' + me.user : ''
    get('#oplyGames').textContent = String(me?.games ?? 0)
    netAmount(get('#oplyTotal'), me)
    const list = get('#holders')
    list.replaceChildren(
      ...ranking.rows.map((r, i) => holderRow(r, i + 1, me && r.account === me.account)),
    )
    if (!ranking.rows.length) {
      const empty = document.createElement('div')
      empty.className = 'rank-empty'
      empty.textContent = 'No completed PoWeR Play matches yet.'
      list.append(empty)
    }
    more.hidden = !ranking.next
    more.dataset.cursor = ranking.next || ''
  }
  const action = async (type) => {
    if (active) return
    if (type === 'rules') return viewOplyRules()
    if (type === 'transfer') {
      form.hidden = !form.hidden
      get('[data-oply="transfer"]').setAttribute('aria-expanded', String(!form.hidden))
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
        const t = await officialOply(w)
        if (!container.isConnected) return
        note.textContent = t?.balance != null ? 'Wallet · ' + pretty(t.balance) + ' OPLY' : 'No Wallet balance available.'
        get('[data-oply="balance"] span').textContent = 'Update balance'
        msg('')
      } else if (type === 'collect') {
        await agreeOply('Withdraw the full pending amount to your Wallet.', w)
        if (!container.isConnected) return
        msg('Review the withdrawal in Wallet.')
        await w.collectOply()
        note.textContent = ''
        msg('OPLY withdrawn to your Wallet.')
      } else if (type === 'send') {
        const { user, amount } = transferDetails(
          get('#recipient').value,
          get('#transferAmount').value,
        )
        if (user === 'ex') throw Error('OPLY cannot be sent to @ex.')
        await agreeOply('Continue to review this gift.', w)
        if (!container.isConnected) return
        msg('Check the recipient and amount in Wallet.')
        await w.sendOply(user, amount)
        note.textContent = ''
        form.reset()
        form.hidden = true
        get('[data-oply="transfer"]').setAttribute('aria-expanded', 'false')
        msg(pretty(amount) + ' OPLY sent to @' + user + '.')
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
    const button = e.target.closest('button[data-oply]')
    if (button) void action(button.dataset.oply).catch(fail)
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
