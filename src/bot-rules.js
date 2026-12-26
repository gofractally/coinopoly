import {boardFor, setsFor, tileAtSlot} from './engine.js'

// Public rules for the enhanced board. Home attaches the engine's exact legal
// menu, current positions, public holdings and complete compact play transcript.
const objective = 'After maxRounds the bank buys all holdings, paying shareholders by ownership. Most final cash wins; equal leaders tie.'
const turn = 'Each round every seat takes one turn in seat order. Roll 2d6 once, move clockwise mod 40, resolve the space, then end.'
const decks = 'Chance (4/36) and Community (14) each have nine deterministic cards.'
const auction = 'Unowned asset: buy at list P or auction. Minimum P/2 then high bid plus max(5,ceil(10% of bid)). Next eligible seat goes first. Passing withdraws. Last high bidder or twentieth bid wins. Payment goes to bank. Basis=min(amount paid,P).'
const financing = 'Shortfalls: the bank sells wholly owned assets until paid, choosing the smallest sale sufficient or the largest available. Shared holdings stay. The creditor receives available cash; zero alone does not eliminate a seat.'

const legacySets = 'Networks in triplets starting 1,7,11,16,21,24,27,31,37 cost 80..340 in steps of 10. Base rent=40% of list. Add 50% if featured ((round-1)%9), 25% for two operated in color, 100% instead for all three.'
const elimination = 'maxRounds=0. Be the last seat in play. Skip seats marked out. A player can resign on an authorized decision. Failing a compulsory debt after emergency financing eliminates that seat; merely reaching zero cash does not. Eliminated seats return wholly owned holdings to the bank and forfeit their fractional shares; surviving shareholders inherit them proportionally.'
const trading = ' Package trades involve the turn owner. Each side gives cash, property IDs and/or share lots {id,shares}. Accept atomically, counter or decline. Offers expire in 30 seconds excluding pauses. openTrade invites each rival to quote; passing moves to the next, acceptance ends invitations.'
const opening = 'Opening rolls set order by descending total. Only tied groups reroll. Opening rolls do not move tokens. Follow order for turns, auctions and invitations. Regular doubles give another roll; three doubles trigger Double Spend Attack and send the player directly to Cold Storage without a block reward. Cold Storage cancels extra rolls.'
const mortgages = 'Shortfalls: first mortgage eligible wholly owned unlisted assets, then sell wholly owned assets until paid. At each step prefer the smallest amount sufficient, else largest available. Shared units are never forced-sold. Mortgage pays floor(2/3 of sale value including stake refunds). Redeem for ceil(110% of advance); a mortgaged sale deducts redemption. Mortgaged assets earn no rent or set bonuses until redeemed.'
const liveAuction = 'Unowned asset: buy at list P or auction from P/2. Anyone active and affordable other than the leader or IPO issuer can raise at the displayed ask. Raise requires exact ask, then high bid plus max(5,ceil(10% of bid)). With no bid in seven seconds the bank halves its ask, rounding down, until 1. An unbid 1 or IPO closes unsold. After any bid the leader wins after seven quiet seconds or when nobody can raise. Highest bid wins. Bank purchase basis is capped at P.'
const rankEffects = ' About 10% of favorable card draws for the first active rank become adverse; for last rank about 10% of adverse draws become favorable. Middle ranks and Moon flights are unchanged.'
const orderedDecks = 'Chance (4/36) has ten deterministic cards. Community (14) has nine.'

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
  return `route maps clockwise slots to permanent IDs. Move 2d6 from the current ID's slot mod ${spaces.length}. Positions, tiles, events and actions use IDs, not slots. ${decks} ${taxes}
Network groups in featured order from group 0 (ID:price:baseRent, slash separates members): ${groups.join(', ')}. Add 50% of base rent if featured ((round-1)%${sets.length}). Operating a complete pair or trio adds 100% of base rent. Two of a trio add 25% instead.`
}

export function rulesFor(state) {
  const ordered=!!state.order, complete=state.route ? 'all members (two or three)' : 'all three'
  const third=tileAtSlot(state,3)
  return `Cryptopoly. 2-4 seats start with 1000 credits at Block Reward (0). ${state.maxRounds ? objective : elimination}
${ordered ? opening : turn} Passing or landing on 0 pays up to 45. ${ordered ? 'Square 10 is Cold Storage and is safe to visit. SEC (30) sends the player to Cold Storage locked;' : 'Square 10 is safe jail. SEC (30) sends the player to 10 locked;'} pay 25 before rolling to unlock, or an even roll unlocks and moves, an odd roll unlocks but stays. The Moon (20) is safe.
${ordered ? (state.route ? circuitRules(state) : orderedDecks) + ' The Lose Keys Chance card sends the player directly to Cold Storage without an extra Block Reward.' : decks} Community includes a 50 block bonus (rivals share any unpaid portion from cash), staking rewards, losses and redistributions. Chance includes grants, losses, collection from others, lockup, a direct Moon flight without an extra Block Reward, and a crash charging 20 + 10 per operated network. Bank bonuses draw only from unreserved surplus.
${ordered ? liveAuction : auction}
Own assets rent-free; on shared networks pay only the other holders' part. Exchanges 5/15/19/35 cost 180 and charge 20/45/80/125 per visit for one/two/three/four operated. Mining pools 6/34 cost 140 and charge 3x dice total or 8x for both. ${state.route ? '' : legacySets} Add 75% per stake. Fifth stake creates a hub adding another 100%.
Manage up to eight times per turn before rolling, buying or ending. To build each node or hub, own ${complete} of that color outright and unencumbered. Stake costs P/2. Selling or unstaking refunds 80% of each stake. Bank sale value=floor(80% of basis) + stake refunds. To sell or unstake an individual network own 100%. Buildings remain when ownership changes.
IPO: operate ${complete} in a color with at least one stake on each. Once per turn auction 1..99 of 100 shares in one unlisted member, price for entire lot. Issuer cannot bid and gets winning proceeds. No bids leaves private. No second issuance. Trade whole assets or offer/request shares with cash. The operator keeps control until selling out, then highest share count takes control (lowest seat wins ties). Rent and liquidation split proportionally, whole-credit remainder to largest fractions then seat order.
${ordered ? mortgages : financing} Payments to the bank retain one credit in circulation. Bank rewards may pay zero.
Choose one zero-based index from moves, for actor (may differ from turn). Asset rows give square, price, base rent and group. Seats give cash balance, position, locked. Tiles=[owner (-1 bank),stakes,mortgaged,basis]. shares maps listed square IDs to per-seat quantities. History groups round/turnSeat; off-turn actors prefixed by seat. In 1/0:roll12 buy${third} end, seat 0 rolled 1+2, bought square ${third}, ended. Actions use board IDs; bid amount is credits, IPO and share prices cover entire lot.${state.maxRounds ? '' : trading}${ordered ? rankEffects : ''}`
}

// Retain the public rulebooks used by older sessions and training tools.
export const botRules = rulesFor({maxRounds:12})
export const eliminationRules = rulesFor({maxRounds:0})
export const orderedRules = rulesFor({maxRounds:0,order:[]})
