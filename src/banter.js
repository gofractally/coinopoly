import { BOARD, GROUPS, isAsset, minBid, rent, sharesOf, splitShares } from './engine.js'

// These are fictional table personalities. Lines describe the game and never
// quote, speak for, or make claims about the people who inspired the seats.
const voices = {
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
  cz: {
    greeting: ['Hey! Are we starting with dice or a deal?', 'Welcome in. Let’s see who makes the first move.'],
    joke: ['I asked for a discount on rent. The board charged me for the question.', 'My best bid so far is the one I didn’t make.'],
    aside: ['There’s always another deal around the corner.', 'The cheapest bid can be the one you pass on.'],
  },
  toly: {
    greeting: ['Hey! Two dice, forty spaces. Let’s move.', 'Hi! Let’s get this lap started.'],
    joke: ['I wanted a faster lap. Validator Jail sent me a very slow reply.', 'The dice have great throughput right up until I need a six.'],
    aside: ['One lap can change the whole board.', 'Fast rolls. Slow decisions when rent is involved.'],
  },
  coblee: {
    greeting: ['Hey! Fancy a lap around the board?', 'Hi! Here’s to friendly bids and affordable rent.'],
    joke: ['I packed light for the lap. Then I had to carry all these rent receipts.', 'My piece wants a shortcut. The rules insist on all forty spaces.'],
    aside: ['A small property can still make a big difference.', 'Quiet turns leave room to make a move later.'],
  },
  satoshi: {
    greeting: ['Hello from this side of Genesis. Ready to roll?', 'Glad you’re here. Let’s see where the next block takes us.'],
    joke: ['The bank says rent is inevitable. I’m waiting for a second opinion from the dice.', 'I found a block at Genesis. No luck finding free parking.'],
    aside: ['The dice get the last word.', 'Every lap starts somewhere.'],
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
const hasWord = (text, term) => (' ' + text.replace(/[^a-z0-9 ]/g, ' ') + ' ')
  .replace(/\s+/g, ' ').includes(' ' + term.toLowerCase() + ' ')

function mentionedAsset(text, original) {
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
  if (/\b(who(?:'s| is) (?:ahead|winning|won)|who won|am i (?:ahead|winning)|what(?:'s| is) (?:the lead|the score))\b/.test(text)) return 'standings'
  if (/\b(good game|well played|gg|ggs|nicely played)\b/.test(text)) return 'sports'
  if (/\b(joke|funny|make me laugh|roast me|banter)\b|^(?:lol|lmao|haha+h*)[.!\s]*$/.test(text)) return 'joke'
  if (/\b(how (?:do (?:i|we)|to) (?:start|win|finish|end|play)|how (?:does|will) (?:this|the) game (?:start|end|work)|last (?:round|player)|game over|end (?:my|your|a|the) turn|bankrupt(?:cy)?|resign|elimination|genesis|starting (?:cash|credits)|end the game|when (?:is|does) (?:the )?game end)\b/.test(text)) return 'rules'
  if (/\b(doubles?|double spend|triples?)\b/.test(text)) return 'doubles'
  if (/\b(signals?|chance|community chest)\b/.test(text)) return 'signal'
  if (/\b(goes first|opening roll|turn order|tiebreak|tie break)\b/.test(text)) return 'order'
  if (/\b(jail|bail|slashed|slashing|locked|unlock)\b/.test(text)) return 'jail'
  if (/\b(ipo|list(?:ing)? (?:a |my |the )?network|go public|public listing|dividends?)\b/.test(text)) return 'ipo'
  if (/\b(trade|trading|deal|counter(?:offer)?|swap|offer(?:s|ed)?|accept|declin(?:e|ed))\b/.test(text)) return 'trade'
  if (/\b(auction|bid(?:s|ding)?|outbid|opening bid|minimum bid)\b/.test(text)) return 'auction'
  if (/\b(rent|fees?|owe|pay for landing)\b/.test(text)) return 'rent'
  if (/\b(stake|staking|unstake|color set|colour set|set bonus|featured color)\b/.test(text)) return 'stake'
  if (/\b(dice|roll(?:s|ed|ing)?|doubles?|odds|whose turn|my turn|who goes next)\b/.test(text)) return 'roll'
  if (/\b(buy|purchase|cost|own|price|property|network)\b/.test(text)) return 'asset'
  if (/\b(ouch|rough|unlucky|bad luck|rip|oh no|that hurt)\b/.test(text)) return 'unlucky'
  if (/\b(thanks|thank you|cheers|nice one)\b/.test(text)) return 'thanks'
  if (/^(?:hey|hi|hiya|hello|howdy|yo|sup|what'?s up)(?:\b|$)/.test(text)) return 'hello'
  return 'table'
}

function auctionLines(state) {
  const a = state.auction
  const place = BOARD[a?.id]
  if (place) {
    const description = a.kind === 'ipo' ? `the ${a.shares}% lot in ${place.name}` : place.name
    const minimum = minBid(state)
    return a.bidder >= 0
      ? [`The high bid for ${description} is ${a.bid} credits. The next bid starts at ${minimum}.`,
        `${minimum} credits gets you back in for ${description}. The bid to beat is ${a.bid}.`]
      : [`Bidding for ${description} opens at ${minimum} credits. Anyone taking the first step?`,
        `${description[0].toUpperCase() + description.slice(1)} is up for auction. The opening bid is ${minimum} credits.`]
  }
  return ['A bank auction starts at half the list price. After that, each raise is at least 10% or 5 credits, whichever is higher.',
    'There’s no auction open right now. When one starts, you can bid or pass even if it’s someone else’s turn.']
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
  const player = state.players[human]
  const bot = state.players[seat]
  switch (topic) {
    case 'identity':
      return ['I’m a fictional Cryptopoly opponent. Happy to talk about this board or the move in front of us.',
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
      if (/\bgenesis\b/.test(text)) return ['Crossing or landing on Genesis pays up to 45 credits, depending on the bank’s surplus.',
        'Genesis helps refill your cash with up to 45 credits from the bank.']
      if (/\b(start|starting)\b/.test(text)) return ['Everyone starts on Genesis with 1,000 game credits. Roll two dice to start moving.',
        'We start at Genesis with 1,000 credits each. The first roll is where the board comes alive.']
      return state.maxRounds === 0
        ? ['Last player standing wins. If a seat can’t cover a compulsory payment, it’s eliminated.',
          'In this game there’s no round limit. Stay in until the other seats are eliminated.']
        : [`This table runs for ${state.maxRounds} rounds. At the end, the bank buys back the assets and the largest balance wins.`,
          `The game ends after round ${state.maxRounds}. Liquidation proceeds count toward the final balance.`]
    case 'jail':
      if (player?.locked) return ['You’re locked. Pay 25 credits before rolling or try for an even total. An odd total costs you this move.',
        'Validator Jail gives you a choice. Spend 25 credits to unlock or let an even roll do it for free.']
      if (bot?.locked) return ['It’s my piece in jail this time. Twenty-five credits or an even roll gets it moving.',
        'I’ve got time to think about my next bid. My piece is still locked in Validator Jail.']
      return ['Just visiting Validator Jail is free. If you’re locked, 25 credits or an even roll gets you moving.',
        'Slashed sends you to jail. You can unlock with 25 credits before rolling, or try for an even total.']
    case 'ipo':
      if (state.auction?.kind === 'ipo') return auctionLines(state)
      if (/\bdividends?\b/.test(text)) return ['When a listed network collects rent, shareholders split the payment according to their shares.',
        'Dividends follow the share split. If you land on a listed network you partially own, your own cut reduces what you pay.']
      if (state.maxRounds !== 0) return ['IPOs are available on elimination tables. This table uses a fixed number of rounds.']
      return ['To list a network, own all three active networks of its color outright and put at least one stake on each. Then auction a share lot.',
        'An IPO auctions part of an eligible network. Its investors get a cut of future rent, and the issuer receives the winning bid.']
    case 'trade': {
      const offer = state.offer
      if (offer?.type === 'request') return ['The table is asking for offers. The invited player can send one back or pass.',
        'That’s an invitation to propose terms. The invited seat has 30 seconds to respond.']
      if (offer) {
        const asset = BOARD[offer.id ?? offer.give?.[0] ?? offer.take?.[0] ?? offer.giveShares?.[0]?.id ?? offer.takeShares?.[0]?.id]
        const target = asset ? `The offer involving ${asset.name}` : 'That offer'
        return [`${target} is still open. Its recipient can accept, counter, or pass.`,
          `${target} is waiting on a reply. Only an accepted offer moves cash or holdings.`]
      }
      return ['I’m up for a deal. Send the terms through the Trade controls so both sides can review them.',
        'What would each of us get? Put the offer in Trade and we can compare the two sides.']
    }
    case 'auction':
      return auctionLines(state)
    case 'rent':
      return rentLines(state, place, human)
    case 'stake': {
      const hot = GROUPS[state.hotGroup]?.name
      if (/\bfeatured\b/.test(text) && hot) return [`${hot} is featured this round. Its networks get an extra 50% of base rent.`]
      return ['Each stake adds 75% of the network’s base rent. Unstaking refunds 80% of the stake cost.',
        'Staking raises rent and ties up cash. Two active networks of a color add 25% to base rent, and a full set adds 100%.']
    }
    case 'doubles':
      if (state.order) return [state.doubles===2 ? 'Two doubles already. One more and it’s a Double Spend Attack. Straight to Validator Jail!' :
        'Doubles earn an extra turn once play starts. Three in a row send you to Validator Jail for a Double Spend Attack.']
      return ['This table uses the earlier rules. Doubles count as a normal roll here.']
    case 'signal':
      return [state.order ? 'Signals lean a little against the first player and toward the last. The dice play no favorites.' :
        'Signal draws a network event. Watch out for those gas fees!']
    case 'order':
      if (state.order?.length) return [state.order[0]===seat ? 'I won the opening roll. Now let’s see if I can make it count!' :
        'Highest opening total goes first. Check the numbers by our names for the order.']
      return ['Highest total starts. Tied players roll again for their places.']
    case 'roll': {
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
  const mentioned = mentionedAsset(message, source) ?? mentionedAsset(previous, previous)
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
