import { mark } from './mark.js'
import { validAccount } from './invitations.js'
import { CHAIN_ID } from './network.js'

// The consistency test compares this copy with the native issuer page and listing.
export const oplyRules = "OPLY is a free Coinopoly play token issued by @oply solely to demonstrate Psibase features, including custom transfer rules that block exchange accounts. OPLY has no monetary or redemption value. It gives you no ownership, income, investment rights or claim to a future reward.\n\nFree play. In a free OPLY game, Coinopoly supplies 1,000 play credits per seat. These credits stay on the board. You can play without accepting OPLY or opening Wallet. Holding tokens gives no extra turns or privileges.\n\nWinning OPLY. To earn OPLY, everyone must finish and verify a free OPLY game with other people. It must last at least 10 minutes by chain time and include at least 10 fixed rounds with a turn for every player in every round. The pool of 1,000 OPLY per seat is split in proportion to final net worth, with no bonus for winning or tying. Your share goes directly to your personal inbox at @oply. Shorter games, unfinished games, practice and computer opponents earn nothing. Unused play credits expire. You can leave OPLY pending and keep playing.\n\nLeaderboard. Only eligible games with verified PoWeR Play count toward the leaderboard. You can earn OPLY without PoWeR Play.\n\nWithdrawal. Open OPLY ranks to see your pending amount. To withdraw it, agree to these rules and approve the transfer in Wallet. Sending a gift or choosing to play with your own OPLY also requires your agreement and a separate Wallet approval.\n\nGifts only. Outside the game, you may give OPLY to another player freely, with nothing expected in return. Never buy, sell, barter or redeem OPLY for money, cryptocurrency, goods, services, credit, discounts or anything else of value. This also applies to selling an account or its keys to transfer a balance.\n\nNo markets. Do not list, quote, swap, pool, lend, wrap or pledge OPLY, or send it through an exchange, broker or intermediary. The contract blocks @ex. These rules apply everywhere, including private and off-platform arrangements.\n\nNo wagering or prizes. Do not use OPLY for gambling or side bets. Never charge for entry, pay a player to lose, settle a debt, or attach anything of value to a match, result, balance or leaderboard position. Scores are for recognition only.\n\nIssuer controls. With two decimals, the lifetime issuance limit is 184,467,440,737,095,516.15 OPLY. The issuer can see balances and transfers, freeze or recall tokens and cancel the token, including to prevent misuse. You may lose your balance. There is no buyback or compensation.\n\nYour agreement. Only accept if you can legally agree and use OPLY where you are. Do not bypass these rules through other people, accounts or software. Wallet records acceptance on chain. You may decline and keep playing free games."

let reviewing = false
let accepted
// This is just a prompt preference for the open page. Authority stays with
// Tokens and the verifier in the game service, even if the UI is bypassed.
export const reviewingOply = () => reviewing

function review(user, action) {
  if (document.getElementById('oply-terms')) throw Error('Finish reviewing OPLY first.')
  const page = document.createElement('dialog')
  page.id = 'oply-terms'
  page.setAttribute('aria-labelledby', 'oply-terms-title')
  page.innerHTML = `
    <header><img width="52" height="52" src="${mark}" alt=""><div>
      <small>COINOPOLY · @oply · VERSION 2</small>
      <h2 id="oply-terms-title">OPLY play rules</h2>
    </div></header>
    <section tabindex="0" aria-label="Token terms"><div class="terms-copy"></div></section>
    <footer>${user ? `
      <label><input type="checkbox" id="oply-agree"><span>I agree to these rules as <strong></strong>. No sales, outside bets or prizes of value.</span></label>
      <small id="oply-intent"></small>
      <div><button type="button" data-rules="back">Decline</button><button type="button" class="primary" data-rules="continue" disabled>Continue to Wallet</button></div>`
    : '<button type="button" class="wide" data-rules="back">Back to game</button>'}</footer>`
  const get = selector => page.querySelector(selector)
  for (const [i, text] of oplyRules.split('\n\n').entries()) {
    const paragraph = document.createElement('p')
    const at = i ? text.indexOf('.') + 1 : 0
    if (at) {
      const name = document.createElement('b')
      name.textContent = text.slice(0,at)
      paragraph.append(name)
    }
    paragraph.append(text.slice(at))
    get('.terms-copy').append(paragraph)
  }
  get('[data-rules=back]').onclick = () => page.close('decline')
  if (user) {
    get('label strong').textContent = '@' + user
    get('#oply-intent').textContent = action + ' Wallet handles token acceptance. Payments need separate approval.'
    const agree = get('#oply-agree'), next = get('[data-rules=continue]')
    agree.onchange = () => { next.disabled = !agree.checked }
    next.onclick = () => { if (agree.checked) page.close('agree') }
  }
  return new Promise((resolve, reject) => {
    page.addEventListener('close', () => {
      const ok = page.returnValue === 'agree' && get('#oply-agree')?.checked
      page.remove()
      resolve(!!ok)
    }, { once: true })
    document.body.append(page)
    try { page.showModal() }
    catch (e) { page.remove(); reject(e) }
  })
}

export function viewOplyRules() {
  return review(null)
}

export async function agreeOply(action, w = globalThis.cryptopolyEscrow) {
  if (reviewing) throw Error('Finish reviewing OPLY first.')
  const dock = globalThis.cryptopolyDock
  const user = dock?.account
  const current = () => globalThis.cryptopolyDock === dock && dock.account === user &&
    w === globalThis.cryptopolyEscrow && navigator.onLine !== false
  if (!w?.acceptOply || !validAccount(user) || !current()) throw Error('Sign in to Home to use OPLY.')
  if (accepted?.wallet === w && accepted.user === user && accepted.dock === dock) return
  reviewing = true
  try {
    if (!await review(user, action)) throw Error('OPLY terms declined. You can keep playing free games.')
    if (!current()) throw Error('Your account changed. Review the rules again.')
    const info = await w.info()
    if (!current() || info.user !== user || info.network !== CHAIN_ID)
      throw Error('Check the account and network in Home.')
    await w.acceptOply()
    if (!current()) throw Error('Your Home session changed. Reopen the game.')
    accepted = { wallet:w, user, dock }
  } finally { reviewing = false }
}

