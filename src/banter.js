import { founders } from './founders.js'
import { boardFor, setsFor, groupSize, feeDue, boardSlot, tileAtSlot,
  isAsset, minBid, rent, sharesOf, splitShares, mortgageValue, redeemCost,
  buildThreshold, marketShares, marketUnit, marketCost, marketProceeds } from './engine.js'

// These are fictional table personalities. Lines describe the game and never
// quote, speak for, or make claims about the people who inspired the seats.
const voices = {
  shawn: {
    greeting: ['Hey! Got room for another player?', 'Welcome! Let’s find a good home for those credits.'],
    joke: ['I backed up my cash in three places. Turns out they all charge rent.', 'I asked for a little extra storage. The board sent me straight to Cold Storage.'],
    aside: ['I like to spread my credits across a few different networks.', 'There’s room on this board for a good deal.'],
  },
  bytemaster: {
    greeting: ['Hey! Ready to put the rules to work?', 'Welcome to the table. Let’s make the dice earn their keep.'],
    joke: ['I tried to automate my rent. Apparently the board had the same idea.', 'My favorite feature is the one where the other seat lands on my network.'],
    aside: ['Every move changes what the next seat can do.', 'I like it when the pieces of a set click together.'],
  },
  vitalik: {
    greeting: ['Hey! Let’s see what kind of board we build together.', 'Hi! A quiet table is just a board before its first roll.'],
    joke: ['I proposed a rule where every roll is a seven. The dice rejected it unanimously.', 'The board is fair. It makes all of us pay for optimism eventually.'],
    aside: ['The same roll can mean very different things to two seats.', 'I’m curious which color set will change the game first.'],
  },
  adam: {
    greeting: ['Hey! Ready to put those dice to work?', 'Hi! Who’s mining the first Block Reward?'],
    joke: ['I asked the bank for proof of rent. It sent me a second bill.', 'I filtered out the junk mail. The rent reminders got through.'],
    aside: ['That Block Reward will be worth the walk.', 'I’d save enough for one expensive landing.'],
  },
  toly: {
    greeting: ['Hey! Two dice, forty spaces. Let’s move.', 'Hi! Let’s get this lap started.'],
    joke: ['I wanted a faster lap. Cold Storage sent me a very slow reply.', 'The dice have great throughput right up until I need a six.'],
    aside: ['One lap can change the whole board.', 'Fast rolls. Slow decisions when rent is involved.'],
  },
  coblee: {
    greeting: ['Hey! Fancy a lap around the board?', 'Hi! Here’s to friendly bids and affordable rent.'],
    joke: ['I packed light for the lap. Then I had to carry all these rent receipts.', 'My piece wants a shortcut. The rules insist on all forty spaces.'],
    aside: ['A small property can still make a big difference.', 'Quiet turns leave room to make a move later.'],
  },
  satoshi: {
    greeting: ['Hello from the Block Reward space. Ready to roll?', 'Glad you’re here. Let’s see where the next block takes us.'],
    joke: ['The bank says rent is inevitable. I’m waiting for a second opinion from the dice.', 'I picked up a Block Reward. No luck finding free parking.'],
    aside: ['The dice get the last word.', 'Every lap starts somewhere.'],
  },
  brendan: {
    greeting: ['Hi! Which piece did you pick?', 'Welcome! Let’s turn a few spaces into a thriving market.'],
    joke: ['I tried to trade my piece for a faster one. Both run on dice.', 'I listed a shortcut to the Moon. No takers since the rocket arrived.'],
    aside: ['I wonder which network will spark the first bidding war.', 'The best trade fills a gap on both sides.'],
  },
  charles: {
    greeting: ['Hello! Want to test a theory about dice?', 'Hi! I’m keeping a tally of doubles.'],
    joke: ['I submitted my opening move for peer review. My peers all bid against me.', 'My proof that I’d win had one tiny flaw. It assumed sixes.'],
    aside: ['There are six ways to roll seven. I like those odds.', 'I keep counting how many rolls would finish that set.'],
  },
  brock: {
    greeting: ['Hi! Who’s ready for an auction?', 'Hey! I’m here for the last-second bids.'],
    joke: ['I found the most stable thing on the board. My piece in Cold Storage.', 'I waved at the auctioneer and bought a network.'],
    aside: ['I wonder who’ll make the next bid.', 'That last second at auction feels like a whole lap.'],
  },
  gavin: {
    greeting: ['Hey! First lap? I can help with the rules.', 'Welcome! Anyone hoping to draw the Bitcoin Faucet card?'],
    joke: ['I turned on the faucet and out came a rent bill.', 'My practice roll went perfectly. How do I keep that one?'],
    aside: ['The first lap is a good time to try something new.', 'I’d take a few spare credits for the road.'],
  },
  sipa: {
    greeting: ['Hi! Got a lucky piece for this lap?', 'Hello! Keep your keys handy.'],
    joke: ['I kept a backup of my lucky roll. The dice refused to restore it.', 'I planted a seed and grew a tree of keys. Still looking for the door.'],
    aside: ['One more node could change the rent on that whole trip.', 'A small stake can pay off over a long game.'],
  },
  gav: {
    greeting: ['Hello! Ready to connect a few networks?', 'Hey! Which color set shall we build first?'],
    joke: ['I built a bridge between two networks. Turns out both ends charge rent.', 'I drew a shortcut on my map. The board ignored the update.'],
    aside: ['I like a trade that connects two sets.', 'A matching color makes a fine start to a network.'],
  },
  juan: {
    greeting: ['Hey! Room for another network?', 'Hi! I’m saving a spot for a hub.'],
    joke: ['I asked for extra storage. The board only had the cold kind.', 'I saved a copy of the map. Now I’m lost in two places.'],
    aside: ['I’d love to see a hub on that corner of the board.', 'A few well-placed nodes can earn their keep.'],
  },
  tavonia: {
    greeting: ['Hi! Which neighborhood are we building up?', 'Welcome! Let’s get some credits moving.'],
    joke: ['I tried to shop local. The dice sent me all the way to the Moon.', 'My credits love to travel. They keep visiting everyone else’s wallet.'],
    aside: ['I like a deal where we can both build something.', 'Sometimes one little trade brings a whole neighborhood to life.'],
  },
  obi: {
    greeting: ['Hi! Good to have you around the table.', 'Hey! Who’s up for sharing a network?'],
    joke: ['I held a meeting about rent. The landlords were all in favor.', 'I called a vote on my next move. The dice split three to four.'],
    aside: ['I wonder how many seats will end up sharing a color.', 'It’s fun when half the table owns a slice of the same network.'],
  },
  roasbeef: {
    greeting: ['Hey! Race you to the next Block Reward?', 'Hi! Looking for the quickest route around the board?'],
    joke: ['I found a route with zero fees. It goes straight through the middle of the board.', 'The fastest thing on this board is rent leaving my wallet.'],
    aside: ['I’d take the long way around that hub if I could.', 'One quick hop could land you right on that network.'],
  },
}
const defaultVoice = {
  greeting: ['Hey! Glad you’re at the table.', 'Hi! Ready for another lap?'],
  joke: ['The dice rolled right past my plans again.', 'I came for the dice and stayed for the wildly optimistic bids.'],
  aside: ['The next lap could shake things up.', 'There’s plenty of board left to play.'],
}

const normalized = text => typeof text === 'string'
  ? text.slice(0, 240).toLowerCase().replace(/[’‘]/g, "'").trim()
  : ''
const words = text => ' ' + text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' '
const hasWord = (text, term) => words(text).includes(words(term))

// Full names take precedence. “Gavin” is Andresen’s nickname and “Gav” is
// Wood’s. “Back” alone often refers to a move.
export function addressesCharacter(text, profile) {
  if (!profile) return false
  const exact = founders.find(f => hasWord(text, f.full))
  if (exact) return profile.nick === exact.nick
  if (hasWord(text, profile.nick)) return true
  return profile.full.split(' ').some(name => name !== 'Gavin' && name !== 'Back' && hasWord(text, name))
}

function mentionedAsset(text, original, BOARD) {
  // Prefer full names so "Bitcoin Cash" does not select Bitcoin.
  let match
  for (const place of BOARD) {
    if (!isAsset(place)) continue
    if (place.name === 'NEAR' && !/\bNEAR\b/.test(original) &&
      !/\b(near (rent|cost|price)|(?:buy|own|trade|stake|on|of|for) near)\b/.test(text)) continue
    if (hasWord(text, place.name) && (!match || match.name.length < place.name.length)) match = place
  }
  return match ?? BOARD.find(t => t.symbol && t.symbol.length >= 2 &&
    (hasWord(text, t.symbol) && (t.symbol.length > 2 || original.includes(t.symbol))))
}

function recentHuman(history, text, human) {
  let skipped = false
  for (let i = history.length - 1, stop = Math.max(0, history.length - 10); i >= stop; i--) {
    if (history[i]?.seat !== human) continue
    const previous = normalized(history[i].text)
    if (!previous) continue
    if (!skipped && previous === text) {
      skipped = true
      continue
    }
    return previous
  }
  return ''
}

function topicOf(text) {
  if (/\b(who are you|are you (really|actually)|are you (a |the )?real|is this really|your identity|pretend to be|impersonate|quote|endorse|pronouns)\b/.test(text)) return 'identity'
  if (/\b(real[- ](?:life|world|money|market)|financial advice|invest(?:ing|ment)?|portfolio allocation|(?:price|bitcoin|crypto|eth|btc) prediction|(?:moon|pump) tomorrow|(?:usd|dollar) price|buy on (?:an exchange|my account))\b/.test(text)) return 'finance'
  if (/\b(goes first|opening roll|turn order|tiebreak|tie break)\b/.test(text)) return 'order'
  if (/\b(who(?:'s| is) (?:ahead|winning|won)|who won|am i (?:ahead|winning)|what(?:'s| is) (?:the lead|the score))\b/.test(text)) return 'standings'
  if (/\b(good game|well played|gg|ggs|nicely played)\b/.test(text)) return 'sports'
  if (/\b(joke|funny|make me laugh|roast me|banter)\b|^(?:lol|lmao|haha+h*)[.!\s]*$/.test(text)) return 'joke'
  if (/\b(how (?:do (?:i|we)|to) (?:start|win|finish|end|play)|how (?:does|will) (?:this|the) game (?:start|end|work)|last (?:round|player)|game over|end (?:my|your|a|the) turn|bankrupt(?:cy)?|resign|elimination|genesis|block reward|starting (?:cash|credits)|end the game|when (?:is|does) (?:the )?game end)\b/.test(text)) return 'rules'
  if (/\b(doubles?|double spend|triples?)\b/.test(text)) return 'doubles'
  if (/\b(signals?|chance (?:cards?|decks?)|community(?: chest| cards?| decks?)?|rocket to the moon|fly to the moon|lose keys|lost keys)\b/.test(text) || /^chance[?!]*$/.test(text)) return 'signal'
  if (/\b(jail|cold storage|bail|slashed|slashing|sec space|exchange freeze|locked|unlock)\b/.test(text)) return 'jail'
  if (/\b(mortgag(?:e|ed|es|ing)|redeem|redemption)\b/.test(text)) return 'mortgage'
  if (/\b(ico|ipo|list(?:ing)? (?:a |my |the )?network|go public|public listing|dividends?)\b/.test(text)) return 'ipo'
  if (/\b(trade|trading|deal|counter(?:offer)?|swap|offer(?:s|ed)?|accept|declin(?:e|ed))\b/.test(text)) return 'trade'
  if (/\b(auction|bid(?:s|ding)?|outbid|opening bid|minimum bid)\b/.test(text)) return 'auction'
  if (/\b(tax(?:es)?|gas(?: fees?)?)\b/.test(text)) return 'tax'
  if (/\b(what|where|which)\b.*\b(ahead|next space|spaces? away|squares? away)\b/.test(text)) return 'route'
  if (/\b(stake|staking|unstake|build(?:ing)?|nodes?|hubs?|sets?|groups?|pair|trio|featured colou?r)\b/.test(text)) return 'stake'
  if (/\b(rent|fees?|owe|pay for landing)\b/.test(text)) return 'rent'
  if (/\b(shares?|stock market|bank market|amm|liquidity pool|spot price)\b/.test(text)) return 'market'
  if (/\b(dice|roll(?:s|ed|ing)?|doubles?|odds|whose turn|my turn|who goes next)\b/.test(text)) return 'roll'
  if (/\b(buy|purchase|cost|own|price|property|network)\b/.test(text)) return 'asset'
  if (/\b(ouch|rough|unlucky|bad luck|rip|oh no|that hurt)\b/.test(text)) return 'unlucky'
  if (/\b(thanks|thank you|cheers|nice one)\b/.test(text)) return 'thanks'
  if (/^(?:hey|hi|hiya|hello|howdy|yo|sup|what'?s up)(?:\b|$)/.test(text)) return 'hello'
  return 'table'
}

function auctionLines(state) {
  const a = state.auction
  const place = boardFor(state)[a?.id]
  if (place) {
    const description = a.kind === 'ipo' ? `the ${a.shares}% lot in ${place.name}`
      : state.route && place.kind==='property' ? `80 shares of ${place.name}` : place.name
    const minimum = minBid(state)
    if (a.live) return a.bidder >= 0
      ? [`The high bid for ${description} is ${a.bid} credits. Raise to ${minimum} before the seven-second clock runs out.`,
        `The live ask for ${description} is ${minimum} credits. Every accepted bid restarts the clock.`]
      : [`The live auction for ${description} opens at ${minimum} credits. Eligible players can bid right away.`,
        `The asking bid for ${description} is ${minimum} credits. The auction closes after seven quiet seconds.`]
    return a.bidder >= 0
      ? [`The high bid for ${description} is ${a.bid} credits. The next bid starts at ${minimum}.`,
        `${minimum} credits gets you back in for ${description}. The bid to beat is ${a.bid}.`]
      : [`Bidding for ${description} opens at ${minimum} credits. Anyone taking the first step?`,
        `${description[0].toUpperCase() + description.slice(1)} is up for auction. The opening bid is ${minimum} credits.`]
  }
  if (state.order) return ['A bank auction starts at half the list price. Eligible players can raise to the current ask without waiting for a turn.',
    'The auction closes after seven seconds with no new bid, or sooner if nobody can raise.']
  return ['A bank auction starts at half the list price. After that, each raise is at least 10% or 5 credits, whichever is higher.',
    'There’s no auction open right now. When one starts, you can bid or pass even if it’s someone else’s turn.']
}

function marketLines(state, place, human, text) {
  if (!state.route) return ['This table uses player IPOs. Once a network is listed, trade shares with another player.']
  if (isAsset(place) && place.kind !== 'property') return [`${place.name} is sold as a whole. Only colored networks have shares.`]
  const opening='The first purchase or winning bid is the IPO. The buyer gets 80 shares and the other 20 start a trading pool.'
  if (/\b(amm|liquidity pool)\b/.test(text)) return ['Each network has a pool of shares and credits. Buying pushes the price up and selling lowers it. The pool keeps 20% of every stake, even after unstaking.']
  if (state.marketClock && /\b(off.turn|before|when|often|time|cooldown|seconds|wait|while)\b/.test(text))
    return ['You can buy or sell pool shares on any turn, even while someone rolls. Each player can trade once every five seconds across all networks.']
  if (place?.kind !== 'property') return [opening]
  if (state.tiles[place.id].owner < 0)
    return [`${place.name} lists for ${place.price} credits. ${opening}`]
  const held=sharesOf(state,place.id,human), left=marketShares(state,place.id)
  if (state.tiles[place.id].mortgaged) return [`${place.name} is mortgaged. Its shares cannot trade until it’s redeemed.`]
  const holding=`You own ${held} shares of ${place.name}.`
  const selling=/\b(sell|selling|sold)\b/.test(text)
  const limit=selling ? held : left-1
  if (limit<=0) return [selling ? `You have no ${place.name} shares to sell.` : `${holding} The pool must keep its last share. Try a trade with another player.`]
  const requested=Number(text.match(/\b(\d+)\s+shares?\b/)?.[1])
  if (requested>limit) return [selling ? `${holding} You can’t sell more than you hold.` : `The ${place.name} pool has ${left} shares. Leave at least one, so you can buy up to ${limit}.`]
  const qty=requested || Math.min(limit,5)
  const quote=(selling ? marketProceeds : marketCost)(state,place.id,qty)
  if (!quote) return [`${holding} The pool can’t fill that order for whole credits.`]
  const spot=Number(marketUnit(state,place.id).toFixed(3))
  return [`${holding} Pool inventory is ${left}. Spot is ${spot} per share. ${selling?'Selling':'Buying'} ${qty} ${selling?'returns':'costs'} ${quote} ${quote===1?'credit':'credits'} in total.`]
}

function rentLines(state, place, visitor) {
  if (!place?.price) return ['Rent is due when you visit a rival’s active property. Check the space to see the current charge.',
    'Color sets, stakes, and the featured color raise network rent. Mortgaged spaces are free to visit.']
  const tile = state.tiles[place.id]
  if (!tile) return ['Pick a space on the board to see its rent.']
  if (tile.owner < 0) return [`${place.name} is unowned, so visiting it is free for now.`,
    `Nobody collects on ${place.name} yet. A buyer would set that rent meter running.`]
  if (tile?.mortgaged) return [`${place.name} is mortgaged, so it collects no rent.`,
    `The rent meter is off at ${place.name} until someone redeems it.`]
  if (sharesOf(state, place.id, visitor) === 100)
    return [`You own all of ${place.name}, so you don’t pay rent there.`, `Free stop for you. You own all of ${place.name}.`]
  const amount = rent(state, place.id, 7)
  const ownDividend = tile?.shares ? splitShares(state, place.id, amount)[visitor] ?? 0 : 0
  if (tile?.shares && place.kind !== 'pool') return [
    `${place.name} charges ${amount} credits before dividends. Your share would bring the charge to ${amount - ownDividend}.`,
    `A visit to ${place.name} costs you ${amount - ownDividend} credits after your cut of the dividend.`,
  ]
  if (place.kind === 'pool') return [`${place.name} charges ${amount / 7} credits per point on the visitor’s dice total.`,
    `A visitor rolling 7 would pay ${amount} credits at ${place.name}. That fee follows the dice total.`]
  return [`${place.name} currently charges ${amount} credits per visit.`,
    `A visit to ${place.name} would cost you ${amount} credits at the current rent.`]
}

function linesFor(topic, state, seat, voice, text, place, human) {
  const BOARD = boardFor(state), GROUPS = setsFor(state)
  const player = state.players[human]
  const bot = state.players[seat]
  const prison = state.order ? 'Cold Storage' : 'Validator Jail'
  switch (topic) {
    case 'identity':
      return ['I’m a fictional Coinopoly opponent. Happy to talk about this board or the move in front of us.',
        'This is a fictional table persona. Let’s keep it to our game.']
    case 'finance':
      return ['I can talk through in-game prices and rent. I don’t offer real-world investing advice.',
        'I can help work out what a space costs in game credits. Real investments are outside this table.']
    case 'standings': {
      if (state.phase === 'over') return state.winner === null
        ? ['It ended in a tie. Good game!']
        : [state.winner === human ? 'You won. Well played!' : state.winner === seat ?
          'My seat won that one. Good game!' : `Seat ${state.winner + 1} won. Good game!`]
      const top = Math.max(...state.players.filter(p => !p.out).map(p => p.balance))
      const leaders = state.players.filter(p => !p.out && p.balance === top)
      return leaders.length > 1
        ? [`The cash lead is tied at ${top} credits. Plenty of game left.`]
        : [`The cash leader has ${top} credits. That’s just cash on hand, so property and debts still matter.`]
    }
    case 'unlucky':
      return ['Rough break. A good lap can turn things around.', 'These dice have a talent for finding the expensive spaces.']
    case 'sports':
      return state.phase === 'over'
        ? ['Good game! Thanks for sharing the board.', 'Well played. That was a fun table.']
        : ['Well played! Let’s see what the next lap brings.', 'Good move. I’m keeping an eye on the next roll.']
    case 'joke':
      return voice.joke
    case 'rules':
      if (/\bend (?:my|your|a|the) turn\b/.test(text))
        return ['Roll and resolve your space first. Then choose End turn when you’re done managing your holdings.']
      if (/\b(genesis|block reward)\b/.test(text)) return ['Passing or landing on Block Reward pays up to 45 credits, depending on the bank’s surplus.',
        'Block Reward helps refill your cash with up to 45 credits from the bank.']
      if (/\b(start|starting)\b/.test(text)) return state.phase==='order'
        ? ['Everyone starts with 1,000 credits. This first two-dice roll sets our turn order. Only ties roll again.']
        : ['Everyone starts on Block Reward with 1,000 game credits.', 'We start with 1,000 credits each. The first roll is where the board comes alive.']
      return state.maxRounds === 0
        ? ['Last player standing wins. If a seat can’t cover a compulsory payment, it’s eliminated.',
          'In this game there’s no round limit. Stay in until the other seats are eliminated.']
        : [`This table runs for ${state.maxRounds} rounds. At the end, the bank buys back the assets and the largest balance wins.`,
          `The game ends after round ${state.maxRounds}. Liquidation proceeds count toward the final balance.`]
    case 'jail':
      if (state.route) return ['The SEC sends you to Cold Storage. Visiting is free. If locked, an even roll lets you move. An odd roll unlocks you but costs your move.']
      if (player?.locked) return ['You’re locked. Pay 25 credits before rolling or try for an even total. An odd total costs you this move.',
        `${prison} gives you a choice. Spend 25 credits to unlock or let an even roll do it for free.`]
      if (bot?.locked) return ['It’s my piece in jail this time. Twenty-five credits or an even roll gets it moving.',
        `I’ve got time to think about my next bid. My piece is still locked in ${prison}.`]
      return [`Just visiting ${prison} is free. If you’re locked, 25 credits or an even roll gets you moving.`,
        `The SEC space sends you to ${prison}. Pay 25 credits before rolling to unlock, or try for an even total.`]
    case 'mortgage': {
      if (!state.order) return ['This table has no mortgages. You can sell wholly owned holdings to raise cash.']
      const tile = state.tiles[place?.id]
      if (tile?.mortgaged) return [`${place.name} collects no rent while mortgaged. Redemption costs ${redeemCost(state,place.id)} credits.`]
      if (tile?.shares && !state.route) return [`${place.name} is listed, so it can’t be mortgaged even if a single seat holds every share.`]
      if (state.route && tile?.shares && !mortgageValue(state,place.id)) return [`${place.name} can’t be mortgaged. You need at least 80 shares and no other player shareholders. Pool shares are fine.`]
      if (tile?.owner === human) return [`Mortgaging ${place.name} advances ${mortgageValue(state,place.id)} credits. Redeeming it costs ${redeemCost(state,place.id)}.`]
      if (state.route) return ['Mortgage a network with at least 80 shares and no other player shareholders. It earns no rent until you redeem it.']
      return ['You can mortgage an unlisted asset you own outright. It collects no rent until you redeem it.',
        'A mortgage advances two-thirds of an eligible asset’s sale value, rounded down. Redeeming costs the advance plus 10%, rounded up.']
    }
    case 'market':
      return marketLines(state,place,human,text)
    case 'ipo':
      if (state.auction?.kind === 'ipo') return auctionLines(state)
      if (state.route) {
        if (/\bico\b/.test(text)) return ['After rolling, the operator can auction any number of their shares in one ICO per turn. No nodes required. The winner pays the seller and the pool stays intact.']
        if (/\bdividends?\b/.test(text)) return ['Each share earns 1% of the rent. You pay less when you land on a network you partly own. The bank gets the cut for unsold shares.']
        return ['Each colored network has one IPO. A purchase or winning bid gets you 80 shares and puts the other 20 in a trading pool. Buys raise the price and sales lower it.']
      }
      if (/\bdividends?\b/.test(text)) return ['When a listed network collects rent, shareholders split the payment according to their shares.',
        'Dividends follow the share split. If you land on a listed network you partially own, your own cut reduces what you pay.']
      return ['To list a network, run all three active networks in its color, with at least one node on each. Then auction a share lot.',
        'An IPO auctions part of an eligible network. Its investors get a cut of future rent, and the issuer receives the winning bid.']
    case 'trade': {
      if (state.marketClock && /\b(shares?|pools?|before|often|cooldown|while|off.turn)\b/.test(text))
        return ['Trade pool shares on any turn, even before you roll. You can send one order every five seconds across all networks.']
      if (state.route && (state.phase==='roll' || state.phase==='order')) return ['Roll first. Trades and all other financial decisions open after the turn’s roll.']
      const offer = state.offer
      if (offer?.type === 'request') return ['The table is asking for offers. The invited player can send one back or pass.',
        'That’s an invitation to propose terms. The invited seat has 30 seconds to respond.']
      if (offer) {
        const asset = BOARD[offer.id ?? offer.give?.[0] ?? offer.take?.[0] ?? offer.giveShares?.[0]?.id ?? offer.takeShares?.[0]?.id]
        const target = asset ? `The offer involving ${asset.name}` : 'That offer'
        const choices = state.order || state.maxRounds === 0 ? 'accept, counter, or decline' : 'accept or decline'
        return [`${target} is still open. Its recipient can ${choices}.`,
          `${target} is waiting on a reply. Only an accepted offer moves cash or holdings.`]
      }
      return ['I’m up for a deal. Send the terms through the Trade controls so both sides can review them.',
        'What would each of us get? Put the offer in Trade and we can compare the two sides.']
    }
    case 'auction':
      return auctionLines(state)
    case 'route': {
      const steps=Number(text.match(/\b(\d{1,2})\s+(?:spaces?|squares?|steps?)\b/)?.[1] ?? 1)
      const next=tileAtSlot(state,(boardSlot(state,player.position)+steps)%BOARD.length)
      return [`${BOARD[next].name} is ${steps} ${steps===1?'space':'spaces'} ahead of you.`]
    }
    case 'tax': {
      const tax=BOARD.find(t=>t.kind==='tax' && (t.fee!=null)===/\bgas\b/.test(text))
      if (!tax) return ['This earlier board has no income tax or gas fee spaces.']
      if (tax.fee!=null) return [`The Gas Fee costs ${tax.fee} credits each time you land there. The bank collects it.`]
      return [`Income Tax takes ${tax.percent}% of your cash, rounded up and capped at ${tax.cap} credits. With your current cash that would be ${feeDue(state,tax.id,human)}.`]
    }
    case 'rent':
      return rentLines(state, place, human)
    case 'stake': {
      const hot = GROUPS[state.hotGroup]?.name
      if (/\bfeatured\b/.test(text) && hot) return [`${hot} is featured this round. Its networks get an extra 50% of base rent.`]
      if (state.route) {
        const requested=GROUPS.findIndex(group=>hasWord(text,group.name))
        const asset=requested<0 ? place : BOARD.find(t=>t.group===requested)
        const count=asset ? groupSize(state,asset.id) : 0
        const threshold=buildThreshold(state)
        const build=`Hold at least ${threshold} shares in each network of the color, all unmortgaged, to build.`
        if (/\bunstake\b/.test(text)) return [`Hold at least ${threshold} shares in that active network to unstake. You recover 80% of the stake. The pool keeps the other 20%.`]
        if (/\bhubs?\b/.test(text)) return [`${build} Your fifth stake upgrades four nodes to a Validator hub.`]
        if (count) {
          const members=BOARD.filter(t=>t.group===asset.group).map(t=>t.name).join(', ')
          return [`${GROUPS[asset.group].name} is a ${count===2?'pair':'trio'} of ${members}. Operating the full set doubles base rent. ${build}`]
        }
        return [`Colors come in pairs and trios. ${build} Each stake adds 75% of base rent.`]
      }
      if (/\bhubs?\b/.test(text)) return ['Own all three unencumbered networks in a color outright to build. The fifth stake turns four nodes into a Validator hub.',
        'A Validator hub takes five stakes and adds a further 100% of base rent on top of the node boosts.']
      return ['Building each node requires owning all three unencumbered networks in its color outright. Each stake adds 75% of base rent.',
        'You need all three unencumbered networks of the color at 100% ownership to build. Releasing a stake refunds 80% of its cost.']
    }
    case 'doubles':
      if (state.order) return [state.doubles===2 ? 'Two doubles already. A third means a Double Spend Attack and a trip to Cold Storage.' :
        'Doubles earn an extra turn once play starts. Three in a row send you to Cold Storage for a Double Spend Attack.']
      return ['This table uses the earlier rules. Doubles count as a normal roll here.']
    case 'signal':
      if (/\b(?:lose|lost) keys\b/.test(text) || state.card?.title === 'Lose Keys') return state.order
        ? ['Draw Lose Keys and you go straight to Cold Storage. Moving there earns no additional Block Reward.']
        : ['Lose Keys is in the expanded Chance deck on opening-roll tables.']
      if (/\b(rocket|fly)\b/.test(text) || state.card?.rocket) return ['Rocket to the Moon flies your piece straight to The Moon. The flight itself pays no Block Reward.']
      return [state.order ? 'Chance and Community draws lean a little against the first player and toward the last. The dice still have the same odds.' :
        'Chance and Community each draw from a deck of nine historical events.']
    case 'order':
      if (state.order?.length) return [state.order[0]===seat ? 'I won the opening roll. Now let’s see if I can make it count!' :
        'Highest opening total goes first. Check the numbers by our names for the order.']
      return [state.order ? 'Highest total starts. Tied players roll again for their places.' : 'This table starts in seat order.']
    case 'roll': {
      if (state.route && /\b(idle|timer|automatic|auto|before|first|seconds?)\b/.test(text)) return ['Roll before buying, trading or building. If you’re idle for seven seconds the dice roll automatically.']
      if (state.phase==='order') return ['Roll for order first. Highest total gets the first move, and only tied players roll again.']
      const total = state.dice?.reduce((sum, die) => sum + die, 0) || 0
      if (state.phase === 'roll') {
        const who = state.actor === seat ? 'my' : state.actor === human ? 'your' : 'the active player’s'
        if (/\b(odds|likely|most common)\b/.test(text)) return ['Seven is the most common total on two dice. That still leaves thirty other ways to roll something else.']
        return [`It’s ${who} roll next. Let’s see where the dice take us.`, 'No preview from the dice. Two six-sided dice will decide the next move.']
      }
      return total
        ? [`The last roll was ${total}. The dice have done their part for this move.`, `A total of ${total} came up last. Now comes the decision.`]
        : ['We’re still waiting for the first roll.']
    }
    case 'asset':
      if (state.route && place?.kind==='property') return marketLines(state,place,human,text)
      if (!place?.price) return ['Which space are you looking at? Prices and rent are shown on the board.',
        'Which network do you have in mind? I can help read its price or rent.']
      if (state.tiles[place.id]?.owner < 0) return [`${place.name} is available at a list price of ${place.price} credits.`,
        `${place.name} costs ${place.price} credits at the bank. If it goes to auction, bidding opens at half that.`]
      if (sharesOf(state, place.id, human) > 0) return [`You already hold ${sharesOf(state, place.id, human)}% of ${place.name}.`,
        `${place.name} is already in your portfolio. Its list price is ${place.price} credits.`]
      return [`${place.name} already has an owner. It lists at ${place.price} credits, and you can ask for a trade.`,
        `The bank doesn’t have ${place.name} to sell right now. Someone at the table already holds it.`]
    case 'thanks':
      return ['Anytime. See you on the next lap.', 'You’re welcome! Good luck on the next roll.', ...voice.aside]
    case 'hello':
      return voice.greeting
    default:
      if (state.phase === 'over') return ['Good game! Thanks for playing.', 'That’s the last turn in the books. Well played.']
      if (state.phase === 'auction') return auctionLines(state)
      if (state.phase === 'offer') return linesFor('trade', state, seat, voice, text, place, human)
      if (place?.price && /\?/.test(text)) return linesFor('asset', state, seat, voice, text, place, human)
      if (state.phase === 'buy' && state.actor === human && BOARD[player?.position]?.price) return [
        `Looks like you can buy ${BOARD[player.position].name} or send it to auction.`, ...voice.aside,
      ]
      return voice.aside
  }
}

export function replyToChat({text, state, seat, profile, history = [], turnNumber = 0} = {}) {
  const message = normalized(text)
  if (!message || !Number.isInteger(seat) || !state?.players?.[seat] || !Array.isArray(state.tiles)) return ''
  const source = String(text).slice(0, 240)
  const past = Array.isArray(history) ? history : []
  const latest = past.at(-1)
  const human = Number.isInteger(latest?.seat) && latest.seat !== seat &&
    state.players[latest.seat] && normalized(latest.text) === message ? latest.seat : 0
  const nick = normalized(profile?.nick)
  const voice = Object.hasOwn(voices, nick) ? voices[nick] : defaultVoice
  const contextual = /^(?:and\s+)?(?:why|how much|how so|how come|what about (?:it|that|this)|what about .+)\??$/.test(message)
  const previous = contextual ? recentHuman(past, message, human) : ''
  let topic = topicOf(message)
  if (topic === 'table' && /\b(who (?:is|was)|real name)\b/.test(message) &&
      ((nick && hasWord(message, nick)) || /\bsatoshi nakamoto\b/.test(message))) topic = 'identity'
  if (topic === 'table' && previous) topic = topicOf(previous)
  const position = state.players[human]?.position
  const BOARD=boardFor(state)
  const mentioned = mentionedAsset(message, source, BOARD) ?? mentionedAsset(previous, previous, BOARD)
  const place = mentioned ?? BOARD[state.auction?.id ?? state.offer?.id ?? position]
  const candidates = linesFor(topic, state, seat, voice, message, place, human)
  const safeTurn = Number.isSafeInteger(turnNumber) ? Math.max(0, turnNumber) : 0
  const index = (safeTurn % candidates.length + seat) % candidates.length
  const recent = new Set(past.slice(-16).filter(m => m?.seat === seat).map(m => m.text))
  for (let offset = 0; offset < candidates.length; offset++) {
    const line = candidates[(index + offset) % candidates.length]
    if (!recent.has(line)) return line
  }
  // Exhausted phrasing for this exact context. Keep the answer and vary the
  // surrounding banter across longer conversations.
  for (let i = 0; i < candidates.length * voice.aside.length; i++) {
    const line = candidates[(index + i) % candidates.length]
    const extra = voice.aside[(safeTurn + Math.floor(i / candidates.length)) % voice.aside.length]
    const combined = line + ' ' + extra
    if (line !== extra && combined.length <= 240 && !recent.has(combined)) return combined
  }
  return candidates[index]
}
