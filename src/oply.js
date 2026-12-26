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
 <div class="oply-line">${oplyIcon}<div><strong>OPLY · Coinopoly</strong><small class="oply-note">oply · Two decimals</small></div><button type="button" class="oply-read" data-oply="rules">Play rules</button></div>
 <div class="oply-faucet" hidden>
  <button type="button" class="wide" data-oply="faucet">Mint 1,000 OPLY free</button>
  <small>Free on demand · Gifts only · No cash value or prizes</small>
 </div>
 <button type="button" class="wide" data-oply="collect" hidden></button>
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
 <p class="rank-facts">Each ranked finish adds your payout minus 1,000 OPLY, including losses. Free mints and transfers never affect rank.</p>
 <div class="rank-table"><div class="rank-row rank-labels"><span>#</span><span>Account</span><span>Games</span><span>Net OPLY</span></div><div id="holders" aria-live="polite"></div></div>
 <button type="button" class="wide quiet" data-oply="more" hidden>Show more</button>
 <p class="rank-facts">${canEarn ? 'Finish every round with other players and sign the roll proofs to count a match. Solo and practice games are unranked.' : 'PoWeR Play is unavailable on this network.'} ${TEST_NETWORK ? 'Test scores and balances disappear when this ledger resets.' : ''}</p>
 <details class="terms-detail"><summary>About OPLY and privacy</summary><p>Account names, match scores and game counts are public. The @oply issuer can see transfers and retains the token controls required by Tokens for transfer rules, including recall, freeze and cancellation. OPLY is a free game token with no cash value. You can play without a wallet in Practice.</p></details>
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
  if (!w?.oply || !container) return
  const get = (q) => container.querySelector(q)
  const collect = get('[data-oply="collect"]')
  const message = get('.oply-result')
  const form = get('form')
  const note = get('.oply-note')
  get('.oply-faucet').hidden = typeof w.faucetOply !== 'function'
  const more = get('[data-oply="more"]')
  const limit = 25
  let rendering = 0
  const msg = (text, isError = false) => {
    message.textContent = text
    message.classList.toggle('bad', isError)
  }
  const refresh = async () => {
    const tag = ++rendering
    const t = await officialOply(w)
    const inbox = t ? await w.oplyInbox() : '0.00'
    if (!container.isConnected || tag !== rendering) return
    note.textContent =
      'oply' +
      (t ? ' · #' + t.id : '') +
      (t?.balance != null ? ' · Wallet ' + pretty(t.balance) + ' OPLY' : '')
    collect.hidden = !positive(inbox)
    collect.textContent = 'Collect ' + pretty(inbox) + ' OPLY from inbox'
    if (!showRanks) return
    get('[data-oply="transfer"]').disabled = !t
    get('[data-oply="balance"] span').textContent =
      t?.balance != null ? 'Update balance' : 'Wallet balance'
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
      if (type === 'faucet') {
        await agreeOply('Continue to request 1,000 free OPLY.', w)
        if (!container.isConnected) return
        msg('Minting 1,000 OPLY to your inbox…')
        await w.faucetOply()
        msg('1,000 OPLY added to your inbox. Collect whenever you like.')
      } else if (type === 'balance') {
        if (!(await w.readWallet())) throw Error('Balance access declined.')
        msg('')
      } else if (type === 'collect') {
        msg('Check your Wallet to accept OPLY.')
        await agreeOply('Continue to collect a gift from your inbox.', w)
        if (!container.isConnected) return
        msg('Review the incoming OPLY in Wallet.')
        await w.collectOply()
        msg('OPLY collected into your wallet.')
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
