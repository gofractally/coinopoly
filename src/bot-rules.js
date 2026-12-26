import {boardFor, setsFor, tileAtSlot, buildThreshold} from './engine.js'

// Public rules for the enhanced board. Home attaches the engine's exact legal
// menu, current positions, public holdings and complete compact play transcript.
const objective = 'After maxRounds the bank buys all holdings, paying shareholders by ownership. Most final cash wins; equal leaders tie.'
const turn = 'Each round every seat takes one turn in seat order. Roll 2d6 once, move clockwise mod 40, resolve the space, then end.'
const decks = 'Chance (4/36) and Community (14) each have nine deterministic cards.'
const auction = 'Unowned asset: buy at list P or auction. Minimum P/2 then high bid plus max(5,ceil(10% of bid)). Next eligible seat goes first. Passing withdraws. Last high bidder or twentieth bid wins. Payment goes to bank. Basis=min(amount paid,P).'
const financing = 'Shortfalls: the bank sells wholly owned assets until paid, choosing the smallest sale sufficient or the largest available. Shared holdings stay. The creditor receives available cash; zero alone does not eliminate a seat.'

const legacySets = 'Networks in triplets starting 1,7,11,16,21,24,27,31,37 cost 80..340 in steps of 10. Base rent=40% of list. Add 50% if featured ((round-1)%9), 25% for two operated in color, 100% instead for all three.'
const elimination = 'maxRounds=0. Be the last seat in play. Resign or fail a compulsory debt after financing and you are out. Zero cash alone is safe. On exit solo holdings return to bank, other shares pass proportionally to co-owners.'
const trading = ' Trades involve turn owner. Swap cash, assets or {id,shares} lots atomically. Accept, counter or decline in 30s excluding pauses. openTrade invites rivals in order until accepted.'
const opening = 'Opening rolls set descending order without moving. Only ties reroll. Doubles roll again; three doubles mean Double Spend Attack: Cold Storage without reward, ending extra rolls.'
const mortgages = 'Shortfalls: first mortgage eligible wholly owned unlisted assets, then sell wholly owned assets until paid. At each step prefer the smallest amount sufficient, else largest available. Shared units are never forced-sold. Mortgage pays floor(2/3 of sale value including stake refunds). Redeem for ceil(110% of advance); a mortgaged sale deducts redemption. Mortgaged assets earn no rent or set bonuses until redeemed.'
const liveAuction = 'Unowned asset: buy at list P or auction from P/2. Anyone active and affordable other than the leader or IPO issuer can raise at the displayed ask. Raise requires exact ask, then high bid plus max(5,ceil(10% of bid)). With no bid in seven seconds the bank halves its ask, rounding down, until 1. An unbid 1 or IPO closes unsold. After any bid the leader wins after seven quiet seconds or when nobody can raise. Highest bid wins. Bank purchase basis is capped at P.'
const bankAuction = 'Buy unowned at list P or auction from P/2. Any active nonleader with funds may raise to exact ask. Next=bid+max(5,ceil(10% bid)). Each quiet 7s halves ask rounded down to 1 then unsold, or awards high bid. No eligible rival ends bidding. Basis=min(paid,P).'
const legacyIpo = 'IPO: operate all three in a color with at least one stake on each. Once per turn auction 1..99 of 100 shares in one unlisted member, price for entire lot. Issuer cannot bid and gets winning proceeds. No bids means no sale. No second issuance. '
const rankEffects = ' First rank: 10% of good cards turn bad. Last: reverse. Middle ranks and Moon flights unchanged.'
const orderedDecks = 'Chance (4/36) has ten deterministic cards. Community (14) has nine.'
const marketFunding = 'Shortfalls: mortgage eligible assets first, then sell. Both need 80+ shares and no other player holders. Choose smallest sufficient else largest. Mortgage advances floor(2/3 of sale value); redeem for ceil(110% of advance), deducted on sale. Mortgaged assets cannot trade or earn rent or set bonuses.'

// Apple compacts a long prompt by dropping asset rows. Keep the price,
// rent and group schedule in the rulebook for those requests too.
export function circuitRules(state) {
  const board=boardFor(state), sets=setsFor(state)
  const spaces=board.map((_,slot)=>board[tileAtSlot(state,slot)])
  const ids=tiles=>tiles.map(t=>t.id).join('/')
  const decks=['Chance','Community'].map(name=>{
    const tiles=spaces.filter(t=>t.kind==='event' && t.name.startsWith(name))
    return `${name} (${ids(tiles)}) has ${tiles[0]?.cards.length ?? 0} cards.`
  }).join(' ')
  const taxes=spaces.filter(t=>t.kind==='tax').map(t=>t.percent
    ? `Income Tax (${t.id}) costs ${t.percent}% of cash rounded up, capped at ${t.cap}.`
    : `Gas Fee (${t.id}) costs ${t.fee}.`).join(' ')
  const groups=sets.map((set,g)=>set.name+' '+spaces.filter(t=>t.group===g)
    .map(t=>[t.id,t.price,t.rent].join(':')).join('/'))
  const threshold=buildThreshold(state)
  return `Roll first (automatic after 7s idle). ${state.marketClock?'Anyone may buy or sell pool shares at any time, one order per seat every 5s across all networks. A separate local strategy handles these orders. Other management waits for the roll.':'No economic decisions until rolled.'} route maps clockwise slots to IDs. Move 2d6 from ID's slot mod ${spaces.length}. Use IDs for positions and moves. ${decks} ${taxes}
Network groups in featured order from group 0 (ID:price:baseRent, slash separates members): ${groups.join(', ')}. Add 50% of base rent if featured ((round-1)%${sets.length}). Operating a complete pair or trio adds 100% of base rent. Two of a trio add 25% instead.
Colored networks only: buying or winning is the IPO for 80 shares of 100. The other 20 seed a constant-product pool. pools maps IDs to [inventory,cash]. Spot=cash/inventory. buyMarket raises spot (leave one), sellMarket lowers it. quotes=[move index,total credits] pairs, buys ceil, sales floor. Bank gets pool rent. Each stake adds 20% to pool cash permanently, unstaking refunds 80%.
ICO (action ipo): once per turn after rolling, an operator can auction 1..all held shares of an active network. No stake needed. No issuer bids. Winning bid pays issuer, no bids means no transfer. Pool unchanged.
Build with at least ${threshold} shares in EACH active member of a color, even with outside shareholders. Unstake with ${threshold} on that network. Another player reaching ${threshold} takes control. On selling out, control passes to the largest holder.`
}

export function rulesFor(state) {
  const ordered=!!state.order
  const third=tileAtSlot(state,3)
  const ownership=state.route ? '' : 'To build each node or hub, own all three of that color outright and unencumbered. To sell or unstake an individual network own 100%. Selling or unstaking refunds 80% of each stake. '
  const control=state.route ? '' : 'The operator keeps control until selling out, then highest share count takes control (lowest seat wins ties). '
  const bail=state.route ? 'no bail' : 'pay 25 before rolling to unlock'
  const timing=state.route ? 'after rolling' : 'before rolling, buying or ending'
  return `Coinopoly. 2-4 seats start with 1000 credits at Block Reward (0). ${state.maxRounds ? objective : elimination}
${ordered ? opening : turn} Crossing 0 pays up to 45. Safe: Moon (20), visiting ${ordered ? 'Cold Storage' : 'jail'} (10). SEC (30) locks at 10, ${bail}. Either roll unlocks, only even totals move.
${ordered ? (state.route ? circuitRules(state) : orderedDecks) + ' The Lose Keys Chance card sends the player directly to Cold Storage without an extra Block Reward.' : decks} Community includes a 50 block bonus (rivals share any unpaid portion from cash), staking rewards, losses and redistributions. Chance includes grants, losses, collection from others, lockup, a direct Moon flight without an extra Block Reward, and a crash charging 20 + 10 per operated network. Bank bonuses draw only from unreserved surplus.
${state.route ? bankAuction : ordered ? liveAuction : auction}
Own assets rent-free; on shared networks pay only the other holders' part. Exchanges 5/15/19/35 cost 180 and charge 20/45/80/125 per visit for one/two/three/four operated. Mining pools 6/34 cost 140 and charge 3x dice total or 8x for both. ${state.route ? '' : legacySets} Add 75% per stake. Fifth stake creates a hub adding another 100%.
Manage up to eight times per turn ${timing}. ${ownership}Stake costs P/2. Bank sale value=floor(80% of basis) + stake refunds. Buildings remain when ownership changes.
${state.route ? '' : legacyIpo}Trade whole assets or offer/request shares with cash. ${control}Rent and liquidation split proportionally, whole-credit remainder to largest fractions then seat order.
${state.route ? marketFunding : ordered ? mortgages : financing} Payments to the bank retain one credit in circulation. Bank rewards may pay zero.
Pick zero-based moves index for actor, possibly off turn. Owner -1=bank. shares maps IDs to seat quantities. Prices cover entire lots. History round/turnSeat; prefix off-turn seat. 1/0:roll12 buy${third} end means seat 0 rolled 1+2, bought ID ${third}, ended.${state.maxRounds ? '' : trading}${ordered ? rankEffects : ''}`
}

// Retain the public rulebooks used by older sessions and training tools.
export const botRules = rulesFor({maxRounds:12})
export const eliminationRules = rulesFor({maxRounds:0})
export const orderedRules = rulesFor({maxRounds:0,order:[]})
