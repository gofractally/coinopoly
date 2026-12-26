// The composer parses local input only. Neither received chat nor the parser
// itself executes a move. The session still authenticates and checks the move.
import { boardFor, boardSlot, isAsset, legalActions, auctionAsk, auctionCanBid } from './engine.js'

export const commandHelp = [
  ['/roll · /bail · /end', 'Roll for order or movement (/r) or end your turn (/e). Bail applies only to earlier boards.'],
  ['/buy · /auction', 'Buy the space you landed on at list price (/b) or put it up for auction (/a).'],
  ['/bid [amount] · /raise · /pass', 'Raise your hand at the current ask. A typed price must match in live auctions.'],
  ['/inspect BTC · /tiles · /markets', 'Use a name, ticker or board number, e.g. Bitcoin Cash, BCH or #37.'],
  ['/stake Hive · /unstake Hive', 'Build or remove a node. Shortcuts include /st Hive and /u Hive.'],
  ['/mortgage Hive · /redeem Hive', 'Borrow against a property (/m Hive) or repay the mortgage.'],
  ['/sell Hive bank · /sell BTC 5 for 15 to @bob', 'Sell an eligible holding to the bank or offer shares to a player.'],
  ['/buy BTC 5 for 15 from @bob', 'Offer credits for another player’s shares. On an unowned network, /buy purchases the first 80 shares.'],
  ['/market Hive 4 · /cashout Hive 4', 'Review the total price to buy or sell four shares in the automated market.'],
  ['/ico Hive 20 50', 'Auction 20 of your existing shares to players. The opening price is 50 credits for the lot. Omit the price to review.'],
  ['/sell BTC 3 · /buy ETH 5', 'Review a share sale (/s BTC 3) or purchase. You can also type sell Bitcoin 3 without a slash.'],
  ['/sell BTC 3 for 15 to @bob', 'Offer three shares for 15 credits in total. Use “from” when buying.'],
  ['/offer @bob Hive:5 20 for EOS:4 BTC:3', 'Give 5 Hive shares and 20 credits for 4 EOS and 3 BTC shares. Use /o for short and @2 for seat two.'],
  ['/trade · /ask · /offers', 'Open the trade editor, invite offers from the table or see pending offers.'],
  ['/yes · /no · /cancel', 'Accept (/y), decline (/n) or withdraw. Add the offer number, e.g. /yes 2.'],
  ['/counter 40 for EOS:10', 'Give 40 for ten EOS shares in response to the current trade. Use /c for the editor.'],
  ['/portfolio · /who @bob', 'See your holdings (/p) or inspect another player.'],
  ['/bank · /shares · /activity · /card', 'See the bank, Portfolio, recent moves or the latest card.'],
  ['/pause · /agree · /deny · /resume', 'Request, approve or decline a pause, or resume play.'],
  ['/camera · /reset · /fast · /sound', 'Change view, reset the camera, toggle bot speed or toggle audio.'],
  ['/rules · /proof · /settings', 'Read the rules, see the signed game or open settings.'],
  ['/resign · /exit', 'Review the confirmation before resigning or leaving.'],
]

const aliases = new Map(Object.entries({
  '?':'help', h:'help', commands:'help', r:'roll', dice:'roll', unlock:'bail', e:'end', done:'end',
  b:'buy', s:'sell', a:'auction', hand:'raise', st:'stake', u:'unstake', m:'mortgage',
  i:'inspect', tile:'inspect', o:'offer', c:'counter', invite:'ask', y:'yes', accept:'yes',
  n:'no', decline:'no', cancel:'no', p:'portfolio', holdings:'portfolio', profile:'who',
  agree:'pause', approve:'pause', unpause:'resume', deny:'denyPause', reset:'cameraReset',
}))
const screens = new Set(['help','portfolio','resume','denyPause','resign','rules','bank','activity',
  'shares','offers','sound','markets','tiles','card','fast','camera','cameraReset','settings','exit','proof'])

function check(value, message) {
  if (!value) throw Error(message)
}

function number(token, label = 'amount', max = Number.MAX_SAFE_INTEGER) {
  const n = Number(token)
  check(/^\d+$/.test(token) && n > 0 && n <= max,
    'Enter a positive whole '+label+(max < Number.MAX_SAFE_INTEGER ? ' up to '+max : '')+'.')
  return n
}

function cash(token) {
  return number(token?.replace(/^[$◈]/, ''), 'credit amount')
}

function done(words) {
  check(!words.length, 'Unexpected arguments. See /help for examples.')
}

// Prefer the longest board name ("Bitcoin Cash" over "Bitcoin"). A player
// name that overlaps another name plus an asset always needs a seat number.
function match(words, choices, kind) {
  let longest = 0
  const ids = new Set()
  for (const [alias, id] of choices) {
    if (!alias) continue
    for (let n = 1; n <= words.length; n++) {
      const part = words.slice(0,n).join(' ')
      if (part.length > alias.length) break
      if (part !== alias.toLowerCase() || (n < longest && kind!=='player')) continue
      if (n > longest && kind!=='player') ids.clear()
      longest = Math.max(longest,n)
      ids.add(id)
    }
  }
  check(ids.size, 'Unknown '+kind+'. Use '+(kind==='player'?'@name or a seat such as @2.':'a board name, ticker or number such as #39.'))
  check(ids.size === 1, 'Ambiguous '+kind+'. Use '+(kind==='player'?'a seat such as @2.':'a board number.'))
  words.splice(0,longest)
  return ids.values().next().value
}

function tileNames(state) {
  const BOARD = boardFor(state)
  return BOARD.flatMap(t => [
    ['#'+boardSlot(state,t.id),t.id], [t.symbol,t.id],
    [t.name,BOARD.find(b=>b.name===t.name).id],
  ])
}

function tile(words, state, inspect = false) {
  const BOARD = boardFor(state)
  const id = match(words, tileNames(state), 'space')
  check(inspect || isAsset(BOARD[id]), BOARD[id].name+' is a special space. Only networks, exchanges and pools can be traded.')
  return id
}

function player(words, state, names) {
  if (/^@\d+$/.test(words[0])) return number(words.shift().slice(1),'seat',state.players.length)-1
  if (words[0]) words[0] = words[0].replace(/^@/,'')
  const choices = state.players.flatMap(({name},i) =>
    [name,names[i]].filter(n=>typeof n==='string').map(n=>[n.replace(/^@/,''),i]))
  return match(words, choices, 'player')
}

function terms(words, type, to, state) {
  const action = { type, to, give:[], take:[], giveCash:0, takeCash:0 }
  const seen = new Set()
  for (const side of ['give','take']) {
    while (words.length && words[0]!=='for') {
      if (/^[$◈]?\d/.test(words[0]) || words[0]==='cash') {
        check(!action[side+'Cash'], 'Use one cash amount per side.')
        if (words[0]==='cash') words.shift()
        action[side+'Cash'] = cash(words.shift())
        if (['cash','credit','credits'].includes(words[0])) words.shift()
      } else {
        const id = tile(words,state)
        check(!seen.has(id), 'Include each property or share lot only once.')
        seen.add(id)
        if (words[0] === ':') {
          words.shift()
          const lots = action[side+'Shares'] ??= []
          lots.push({id,shares:number(words.shift(),'share count',100)})
        } else action[side].push(id)
      }
      if (words[0]===',' || words[0]==='+') {
        words.shift()
        check(words.length && words[0]!=='for','Include another item after the separator.')
      }
    }
    check(action[side].length || action[side+'Cash'] || action[side+'Shares'], 'Include credits, property or shares on both sides.')
    if (side==='give') check(words.shift()==='for','Separate the two sides with “for”, e.g. /offer @bob 20 for Hive.')
  }
  done(words)
  return {action}
}

function market(cmd, words, state, me, names) {
  const BOARD = boardFor(state)
  const buy = cmd === 'buy', ipo = cmd === 'ipo'
  if (!words.length && buy) return {action:{type:'buy'}}
  if (!words.length && ipo) return {ui:'readyIPOs'}
  const id = tile(words,state)
  const asset = state.tiles[id]
  if (buy && asset.owner < 0) {
    check(state.phase === 'buy' && state.players[me].position === id, 'Buy an unowned property when you land on it.')
    if (words.length) check(cash(words.shift())===BOARD[id].price, 'The list price is '+BOARD[id].price+' credits.')
    done(words)
    return {action:{type:'buy'}}
  }
  if (cmd==='sell' && ((!words.length && !asset.shares) || (words.length===1 && words[0]==='bank')))
    return {action:{type:'sell',id}}
  const listed = ipo || !!asset.shares
  const move = {type: ipo ? 'ipo' : buy ? 'buyShares' : 'sellShares', id}
  if (listed && words.length) move.shares = number(words.shift(),'share count',ipo ? 99 : 100)
  if (ipo && state.route && move.shares) check(move.shares<=asset.shares?.[me],'You can only auction shares you hold.')
  const priced = words[0]==='for'
  if (priced) {
    words.shift()
    move.price = cash(words.shift())
  } else if (words.length && !['to','from'].includes(words[0]) && !words[0].startsWith('@')) move.price = cash(words.shift())
  if (!ipo && words.length) {
    if (words[0] === (buy ? 'from' : 'to')) words.shift()
    move.to = player(words,state,names)
    check(me !== move.to && !state.players[move.to].out,'Choose another active player.')
  }
  done(words)
  if (!listed) {
    if (!buy && priced && move.to!=null) return {action:{type:'offer',id,to:move.to,price:move.price}}
    check(buy && move.price && asset.owner !== me && (move.to==null || move.to===asset.owner),
      'No listed shares. Use /sell NAME bank or /offer PLAYER NAME for PRICE.')
    return {action:{type:'trade',to:asset.owner,give:[],giveCash:move.price,take:[id],takeCash:0}}
  }
  if (asset.pool && !move.price && move.to==null && move.shares)
    return {ui:buy?'marketBuy':'marketSell',id,shares:move.shares}
  if (!ipo && !buy && move.shares) check(move.shares<=asset.shares[me], 'You do not hold that many shares.')
  if (!ipo && move.to==null) {
    const peers = state.players.flatMap((p,i)=> i!==me && !p.out && (!buy || asset.shares[i]) ? [i] : [])
    if (peers.length===1) move.to=peers[0]
  }
  // Never invent a price or pick an arbitrary counterparty. Show the same
  // lot review used by the property card with the known values filled in.
  if (!move.price || !move.shares || (!ipo && move.to==null)) return {ui:'lot',...move}
  return {action:move}
}

export function parseCommand(text, state, me, names = []) {
  const line = text.trim().toLowerCase()
  // A bare command must have a board name and a quantity. Ordinary table
  // chat such as “sell Bitcoin to me” or “roll” is never a move.
  const slash = line.startsWith('/')
  if (!slash && !/^(buy|sell)\s+.+\s+\d+$/.test(line)) return null
  const raw = slash ? line.slice(1) : line
  const words = raw.match(/@?"[^"]+"|[,:+"]|[^"\s,:+]+/g) ?? []
  check(!words.includes('"'), 'Use complete, nonempty quoted names.')
  for (let i=0; i<words.length; i++) words[i] = words[i].replace(/"/g,'')
  const verb = words.shift() || 'help'
  const cmd = verb==='ico' ? 'ipo' : aliases.get(verb) ?? verb
  if (!slash && !tileNames(state).some(([key])=>key && key.toLowerCase()===words.slice(0,-1).join(' '))) return null
  if (cmd==='market' || cmd==='cashout') {
    const id=tile(words,state)
    check(state.tiles[id].pool, 'This property has no active share market.')
    const shares=words.length ? number(words.shift(),'share count',99) : undefined
    done(words)
    return {ui:cmd==='market'?'marketBuy':'marketSell',id,shares}
  }
  if (['buy','sell','ipo'].includes(cmd)) {
    const result = market(cmd,words,state,me,names)
    check(slash || !result.action,'Use /buy to confirm the price or include a slash to send an offer.')
    return result
  }
  if (['offer','trade','counter'].includes(cmd)) {
    const counter = cmd==='counter'
    if (!words.length) return {ui:counter?'counter':'trade'}
    if (counter) check(state.offer?.to===me, 'Wait for an offer addressed to you.')
    const to = counter ? state.offer.from : player(words,state,names)
    check(to!=null && to!==me && !state.players[to].out, 'Choose another active player or wait for an offer.')
    check(!/\d,\d/.test(raw), 'Enter amounts without thousands separators.')
    return terms(words,counter?'counter':'trade',to,state)
  }
  if (cmd==='pause') {
    const vote = words.shift() ?? 'yes'
    check(['yes','no','agree','deny','decline','cancel'].includes(vote), 'Use /pause yes or /pause no.')
    done(words)
    return {ui:['yes','agree'].includes(vote)?'pause':'denyPause'}
  }
  if (['yes','no'].includes(cmd)) {
    const id = words.length ? number(words.shift().replace(/^#/,''),'offer number') : undefined
    done(words)
    return id == null ? {ui:cmd} : {ui:cmd,id}
  }
  if (cmd==='who' || cmd==='inspect') {
    const id = cmd==='who' ? words.length ? player(words,state,names) : me : tile(words,state,true)
    done(words)
    return {ui:cmd,id}
  }
  if (['stake','unstake','mortgage','redeem'].includes(cmd)) {
    const id = tile(words,state)
    done(words)
    return {action:{type:cmd,id}}
  }
  if (cmd==='bid' || cmd==='raise') {
    check(state.phase==='auction','Wait for an auction.')
    const ask = auctionAsk(state)
    const amount = words.length ? cash(words.shift()) : ask
    done(words)
    if (state.auction.live) {
      check(amount===ask,'The current asking price is '+ask+' credits.')
      check(auctionCanBid(state,me),'You cannot bid on this lot right now.')
      return {ui:'raise',id:ask}
    }
    check(legalActions(state).some(a=>a.type==='bid'),'You cannot bid on this lot right now.')
    return {action:{type:'bid',amount}}
  }
  done(words)
  if (cmd==='pass' && state.auction?.live) return {ui:'pass'}
  if (cmd==='pass' && state.phase==='offer') return {ui:'no'}
  if (screens.has(cmd)) return {ui:cmd}
  if (['roll','bail','auction','end','pass','ask'].includes(cmd))
    return {action:{type:cmd==='ask'?'openTrade':cmd}}
  throw Error('Unknown command. Type /help for shortcuts.')
}
