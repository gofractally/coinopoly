# How to play Coinopoly

Pick your piece and number of opponents on the opening screen. Choose **Play solo** to review your rivals and strategy, then **Start game**. In Home, **Invite friends**, **Public lobby** and **Local network** open multiplayer setup. Opening the app never starts a turn.

**Portfolio** shows your investments alongside **Shares**, where ownership pies show how many shares each player and the bank’s pool hold. Look for the **80%** indicator to see which holdings meet the building threshold. After you roll, **Trade** opens the offer editor, **Buy / sell** lists market quotes, player offers and bank options, **Stake** shows construction choices and **ICO** lets you auction your shares. Other players can see that you’re preparing a trade. Your draft stays private.

Roll manually or wait seven seconds for an automatic roll. Clicking or typing restarts the roll timer, and opening a dialog pauses it. This includes opening rolls and tiebreaks. After doubles, finish managing your properties, then tap **Roll again** to end the turn and roll in one step. **End turn** and **Roll again** each have a seven-second countdown. Earlier boards with pre-roll choices still show **Take extra turn**. A dialog freezes the remaining time and a signed change starts a fresh countdown. Automatic actions use the same signatures as manual ones and require no extra ledger transaction.

Each seat starts at **Block Reward** with **1,000 credits**. Choose a game length when you create the table.

- **Elimination** continues until one player remains. A compulsory payment that the player cannot cover after emergency financing knocks them out. Having zero cash alone does not. A player may resign when they control the current decision, after the opening rolls. Eliminated players skip future turns, return wholly owned holdings to the bank, and forfeit their cash and fractional holdings. The remaining players invested in a network divide forfeited shares in proportion to their existing holdings. Shares in the pool stay there. If no player holds shares, the network returns to the bank. The last surviving player wins and the bank buys back that player’s remaining assets.
- **Fixed rounds** end after the selected 1–32 rounds. The bank buys back every asset and divides the proceeds of listed networks among their shareholders. The largest closing balance wins. Equal leaders share first place.

The game credits track the match. The ante and settlement token are separate terms. An agreed early exit uses the signed cash balances at that point. Assets and shares still held on early exit carry no settlement value. Each eligible player’s share of the pot is proportional to their final cash balance. See [ESCROW.md](ESCROW.md) for rounding, disputes and missing players.

## Turn order and play

Unranked tables begin with **opening rolls**. Each player rolls two dice without moving a piece. The highest total goes first. Tied players reroll within their group until all positions are resolved. Ranked games skip opening rolls and use fixed seat order with one roll per seat each round. In all games, seat IDs, pieces and share ledgers stay the same. A round ends once the last active player finishes all of their rolls.

1. **Roll first.** Every device verifies the pair before your piece moves clockwise. The animation cannot change the result. Passing or landing on Block Reward mines a block worth up to 45 credits.
2. **Resolve the space.** Buy at list price or open an auction. A network purchase gives you 80 of its 100 shares. Exchanges and mining pools are sold whole. Visiting a network costs its rent less your own dividend.
3. **Manage assets** during the purchase decision or before ending the turn. You have up to eight portfolio moves per turn. Sending a turn-based offer uses one even if the recipient declines. You can chat before rolling. Buying property from the bank, building and managing assets wait for the signed roll. Share orders against a pool are independent of the turn and use none of the eight moves.
4. **End your turn** when you’re done. In an unranked game, doubles give you another turn after you resolve the space. Three consecutive doubles trigger **Double Spend Attack** and send you directly to Cold Storage before movement or a payout. Entering Cold Storage cancels an extra roll.

### Table chat, pause and clocks

Table chat is available during play. In solo practice, fictional opponents can reply to you. They have offline replies, and an approved model can reply if you explicitly enable it for an eligible Home AI table. See [AI.md](AI.md).

Pause stops all gameplay clocks. Solo pauses immediately. At a peer table, all active seats must agree, and either side can resume. Pause does not suspend an escrow dispute or settlement deadline.

The separate **practice idle limit** defaults to 120 seconds. The game API accepts zero to disable it or 75–3,600 seconds. After a minute without activity the remaining time appears. A move or the current actor’s chat refreshes this clock. Expiry can trigger a roll, auction, pass, decline or end. It never buys, bids or forfeits a seat. Funded and reward tables skip this longer practice timeout. The seven-second roll and end timers on new tables are independent.

## Price, rent and risk

The 40 spaces include 22 networks in eight color sets, four exchanges, two mining pools, six card spaces, two fees and four corners. Dots on a network’s stripe show the size of its set. The cyan line connects the exchanges at the middle of each side. Open any property or auction card to see what a visitor would pay at each level of development.

Board position sets the purchase price. Base rent is 40% of that price. In **Market caps**, rank 1 means the largest USD market cap among the 22 networks in the [fixed snapshot](README.md#snapshot-sources). The featured color starts at Copper in round one and cycles through all eight colors in order.

| Color | Spaces | Networks in clockwise order | Market cap ranks | Prices |
| --- | --- | --- | --- | --- |
| Copper | 1, 3 | Peercoin, Litecoin | 21, 13 | 60–70 |
| Light blue | 6, 8, 9 | BitShares, Hive, EOS | 22, 20, 19 | 80–100 |
| Orchid | 11, 13, 14 | Cosmos, Polkadot, Algorand | 18, 17, 16 | 130–150 |
| Orange | 16, 18, 19 | Cardano, Chainlink, Monero | 11, 10, 9 | 170–190 |
| Coral | 21, 23, 24 | Dogecoin, Zcash, TRON | 8, 7, 6 | 210–230 |
| Gold | 26, 27, 29 | NEAR, Solana, XRP Ledger | 14, 5, 4 | 250–270 |
| Green | 31, 32, 34 | Avalanche, BNB Chain, Ethereum | 15, 3, 2 | 290–310 |
| Cobalt | 37, 39 | Bitcoin Cash, Bitcoin | 12, 1 | 330–340 |

**Income Tax Due** on space 4 charges 10% of your cash, rounded up to a maximum of 100 credits. **Gas Fee** on space 38 charges 75 credits. Both payments go to the bank.

### Network rent bonuses

| Factor | Rent added to the base |
| --- | ---: |
| Current round's featured group | 50% |
| Two active networks of a trio | 25% |
| Complete active pair or trio | 100% in place of the two-network bonus |
| Each of the five stakes | 75% |
| Validator hub, in addition to all five stakes | 100% |

All bonuses add together. Hive charges 36 base rent. If Light blue is featured and you operate two of its networks, Hive charges 63. Completing the set raises that to 90. One node on Hive brings the total to 117.

### Nodes and Validator hubs

**Hold at least 80 shares of every active network in the color set.** You need the complete pair or trio and no mortgages. The game checks before each upgrade. Selling down to 79 shares stops building across that set. Buying four shares from the pool leaves the operator’s 80 untouched.

Each stake costs half the network’s list price. The first four stakes build nodes. The fifth turns them into a **Validator hub**. Each node adds 75% of base rent. With four nodes, Hive’s base 36 grows to 144. The hub brings it to 207 before bonuses.

Every stake adds 20% of its cost to that network’s trading pool. The operator can **Unstake** on an unmortgaged network with at least 80 shares in that network alone. The refund is 80% of the stake. The pool keeps its contribution. Unstaking a hub leaves four nodes.

### IPO, market and ICO

**IPO.** Buying a network from the bank at list price or winning its auction is the initial public offering. You receive 80 shares and become the operator. The bank reserves one quarter of the actual sale price as cash in a new market with 20 shares. Every network has its own pool.

**Trade at any time.** Open a listed network before rolling, during another player’s turn, or while a bid or roll is underway. Each player, including each computer, can execute one whole-share order every five seconds across all networks. A buy and a sale share the same timer. You can edit a draft during that wait. Other players can still fill their own orders. A rejected order costs no credits and starts no timer. Paused games, disconnected tables and finished games cannot trade.

A signed fill does not consume a turn, stop a roll or restart the turn or auction timer. The current winning bid and shares pledged for sale remain reserved. Check an updated price before sending again if a competing order changes your total. A direct cash-for-shares deal uses both participants’ trading slots on acceptance.

**Pool controls.** Choose Buy from pool or Sell to pool. Each Buy adds one share to your draft and each Sell subtracts one. At zero there is no order. Keep tapping to reverse direction if eligible. You can also type a whole quantity, drag the slider or use Max. Review the total, cash after trading, price impact and any loss of building rights. Only **Send** submits the displayed trade. On the board, the inner bar shows each seat’s share in its color and the pool’s share in gray.

**Pool prices.** The automated market maker uses a constant-product formula. Let `Q` be credits in the pool, `M` the number of pooled shares and `n` your lot size. The spot price is `Q / M`. Buying costs `ceil(Q × n / (M − n))` credits. Selling pays `floor(Q × n / (M + n))`. Each trade leaves at least one share in the pool and at least one with players. Zero-credit trades are unavailable. Check the whole-lot quote. Larger orders move the price more, so multiplying the spot price by your quantity can understate what you’ll pay.

**A Hive example.** Hive sells for 90. Its pool opens with 22.5 credits and 20 shares, or 1.125 credits per share. Assume no intervening trades.

| Move | Credits exchanged | Pool credits | Pool shares |
| --- | --- | ---: | ---: |
| Another player buys four shares | Pays 6 after rounding up | 28.5 | 16 |
| The operator completes the set and stakes 45 on Hive | 9 enter the pool | 37.5 | 16 |
| The investor sells those four shares back | Receives 7 after rounding down | 30.5 | 20 |

The investor gained one credit despite price impact. Selling immediately before the stake would have returned only five. Prices can move against you and profits are never guaranteed. Unstaking returns 36 credits to the operator and leaves the nine-credit contribution in the pool.

**ICO.** Once per turn, the operator of an unmortgaged network can offer one lot containing anywhere from a single share to their entire holding. Choose the opening price for the lot. Other players bid and the winner pays the operator. An unsuccessful auction consumes the attempt but transfers nothing. You can sell part of your original 80 to the pool first, then auction some or all of the rest. No complete set or nodes are required. The ICO transfers existing shares and leaves the pool unchanged.

**Shares practice** starts you with 80 shares each of BitShares, Hive and EOS. Purchases cost 270 credits and one node on each costs 135, leaving you 595 credits. Other players start with 1,000 each.

### Table commands and private offers

Press `/` during play or enter `/help` in chat. The command list includes move shortcuts, auctions, asset management, pause requests and views. Only your own input runs commands. Messages from other players appear as plain text. Use `/p` for your portfolio or select a holding above chat. Net worth uses cash plus the current bank sale value of your share of each asset.

- `/r` rolls the dice and `/e` ends your turn. `/buy` buys the property you just landed on. `/raise` bids the current live asking price.
- `/market Hive 4` previews buying four shares from the pool. `/cashout Hive 4` previews selling four back. `/ico Hive 20 50` offers 20 of your shares at an opening bid of 50 for the lot.
- `/sell BTC 3 for 15 to @bob` offers three shares for 15 credits total. `/offer @bob Hive:5 20 for EOS:4 BTC:3` offers five Hive shares and 20 credits for four EOS shares and three Bitcoin shares. Use `@2` for seat two.
- On multiplayer tables, open `/offers` for private quotes. Use **Yes**, **No** or **Counter** or type `/yes 2`, `/no 2`, `/counter 40 for Hive:5` or `/cancel 2`. The number identifies the offer on your screen.
- An offer lasts 30 seconds. An unanswered quote can survive a move if both parties can still pay and their offered assets remain eligible. Players can negotiate off turn. Acceptance waits for the current roll and the end of any auction or turn-based offer. Only a signed exchange changes holdings. The current player keeps the turn.
- In solo play, send offers to bots on your turn. Use `/ask` to invite offers in order.

### Trading shares and collecting dividends

**Prices.** A green flash marks a purchase and red marks a sale. The pool’s spot price follows its current reserves. A cash deal between players can set a different price for a particular lot. A bundled swap has no separate price per share.

**Trading.** Offer a package of cash, wholly owned assets and listed share lots. Both sides must contribute something. A listed lot can contain any whole number of shares the seller owns. The recipient can accept the package as a single transaction, send a counteroffer, or decline. Use **Ask the table for offers** to invite players in turn order. Declining moves to the next eligible player. An acceptance ends the invitations. Every new offer or counter gets **30 seconds**. Expiry declines it. Chat and ordinary turn activity do not reset this deadline.

Trades preserve the listing, nodes and original purchase basis. Mortgaged assets cannot be included.

**Control.** Operating a network counts toward color-set rent bonuses. The operator keeps control below 80 shares until another player reaches 80 or the operator sells out. In the latter case the largest remaining player holding takes over, with ties going to the lowest seat ID. The bank never operates a network through its pool.

**Dividends.** Split rent and final liquidation proceeds across all 100 shares. The bank receives the portion for pooled shares outside the trading pool. Pay whole credits first and distribute the remainder by largest fractional share, breaking ties in seat order with the bank last. For 100 rent and an 80/4/16 split, the operator receives 80, the investor four and the bank 16. The investor pays only 96 when visiting. If the visitor cannot pay in full, use the same rounding rule for the amount collected.

### Exchanges and mining pools

Exchanges and pools support buying, auctions, offers, mortgages and sales. Their own fee schedules apply. Only networks support staking, public offerings and color bonuses.

| Asset class | Spaces | Price each | Fee for a visit |
| --- | --- | ---: | --- |
| Exchanges | Mt. Gox (5), Kraken (15), Bullish (25), Coinbase (35) | 180 | 20, 45, 80 or 125 credits for one, two, three or four active exchanges |
| Mining pools | Foundry USA (12), AntPool (28) | 140 | Three times the visitor’s dice total for one active pool, eight times for both |

Count only the active holdings of the player who owns the space. For example, landing on Foundry USA with a total of 9 costs 72 if its owner also runs AntPool. If someone else owns AntPool, the fee drops to 27.

### Managing assets

**Live auctions.** A bank auction starts at half the list price. With no bids in seven seconds the bank halves the ask again, rounding down. At list price 340 the asks are 170, 85, 42, 21, 10, 5, 2 and 1. Unaffordable prices are skipped. The player who opened a bank auction may bid. An ICO starts at the operator’s minimum, never discounts and excludes the seller from bidding. Each raise adds 10% rounded up, with a minimum of five credits. The current leader cannot bid again until outbid. Each confirmed bid restarts the seven-second window. The auction closes when time runs out or no rival can afford the next ask. Without bids the seller keeps the asset.

**Bank sales.** To sell or mortgage a network, hold at least 80 shares with no other player invested. The bank values a sale at 80% of the original price paid, capped at 80% of list and rounded down, plus stake refunds and less mortgage redemption. Your payout follows your share of the sale. Returning a network to the bank closes its pool. The next purchase starts a fresh 80/20 IPO.

**Mortgages.** The advance is two-thirds of the gross bank valuation, rounded down. A mortgage locks trading and stakes and disables rent and ownership bonuses. Redeem for 110% of the advance, rounded up. Exchanges and mining pools must be wholly owned for a mortgage or sale.

**Shortfalls.** The game first mortgages eligible assets and then sells eligible holdings. It seeks the smallest amount that covers the shortfall or the largest available if none does. It cannot force a sale of another player’s shares. An uncovered compulsory payment eliminates a player in an elimination game. Payments to the bank keep at least one credit in circulation.

## Ranked OPLY

Choose **Free OPLY** to play without mining on any supported chain, including networks without PoWeR Play. Each player signs in through Home. Free OPLY uses the same rules and payout schedule as ranked play. It never changes standings.

**Ranked OPLY · PoWeR Play** is free to enter. Two to four distinct accounts agree to a fixed number of rounds and opt in after WebRTC verification. Seat order is fixed. There are no opening rolls or bonus turns. Each seat independently searches for a proof on every signed roll, including the other players’ rolls. The game can continue while proofs are pending.

Coinopoly funds a virtual pool of 1,000.00 OPLY per seat. Each participant must finish every scheduled turn and sign the completed game. A full game lasts at least 600 seconds by chain time and at least 10 rounds, each with a turn per player. The bank buys back assets at closing. The pool is divided in proportion to final net worth. Leftover hundredths go to the largest fractional remainders in seat order. The service places each share in that player’s Coinopoly inbox. An abandoned or shorter game releases its allocation without issuing tokens, debiting players or changing scores.

Only a qualifying PoWeR Play finish adds your allocation minus 1,000.00 to your public score. At a two-player table, 1,200 and 800 in closing net worth earn 1,200 and 800 OPLY. With PoWeR Play their scores change by +200 and −200 respectively. Without PoWeR Play both scores stay unchanged.

Open **OPLY ranks** to see your pending balance at `@oply/yourname`. To withdraw, review the [OPLY play rules](services/terms/oply.txt), confirm your agreement and approve the withdrawal in Wallet. You can leave winnings there and keep playing. Withdrawals, gifts, practice, solo, funded tables and unfinished games have no effect on rank.

A search can use up to six workers. CPU load can increase heat and battery use. Pause or stop at any time. Missing work or signatures prevent the entire table from scoring. The local preview uses simulated rounds and pays no real PSI. [Mining details](MINING.md) explain how the browser budgets CPU time.

## Other spaces

**Cold Storage** on space 10 is safe to visit. **SEC** on space 30 and the **Exchange Freeze** and **Lose Keys** cards send you there and lock your validator. An even total unlocks it and moves you immediately. An odd total costs you that move and releases you for the following turn.

**The Moon** on space 20 is a safe stop with no fee or payout. **Rocket to the Moon** flies you there directly. The flight skips all intervening spaces and earns no extra Block Reward. You keep any reward earned on the original roll.

### Chance and Community

Spaces 7, 22 and 36 draw from the same ten **Chance** cards. Spaces 2, 17 and 33 draw from nine **Community** cards. Each draw is derived from the previous and current dice, round, seat and landing space. A card can repeat. About one in ten eligible favorable draws for the first active seat flips to an adverse card, and about one in ten eligible adverse draws for the last active seat flips to a favorable card. Middle seats and Rocket to the Moon are unaffected. The adjustment leaves the signed dice unchanged. Open a deck on the board, browse both in Help or read [the cards and their sources](HISTORY.md).

The bank sets aside credits for trading pools, stake refunds and eligible asset sales. **Block Reward** and ordinary bank payouts use only the surplus and can pay zero. Three special rules apply to cards.

- **Block Found** pays up to 50. If the surplus falls short, the other players contribute one credit each in turn order, starting with the next player. Repeat until the reward is paid or the others run out of cash. Nobody sells an asset to cover this card.
- **Bitcoin Pizza Day** and **Bitcoin Faucet** give the same amount to each opponent. If you lack cash, divide what you have equally in whole credits and keep the remainder. These gifts never force a sale.
- **Staking Rewards** counts the stakes on every network you operate. Each hub counts as five stakes. **Market Crash** counts each network you operate once, regardless of buildings. Exchanges and mining pools never count toward either card.

## Integrating a strategy

The engine in `src/engine.js` supports two to four seats, elimination (`maxRounds: 0`) and one to 32 fixed rounds. Pass `{ openingRoll: true, liveMarket: true }` as the third argument to `createGame(names, maxRounds, options)` or `createIpoGame(names, maxRounds, options)` for unranked play. Use `boardFor(state)` to look up persistent tile IDs. Translate between visible positions and IDs with `tileAtSlot(state, slot)` and `boardSlot(state, id)`. Use `setsFor(state)` for the correct version of the color sets. `legalActions(state)` lists turn intents. Use `marketActions(state, seat)` for the independent pool choices and `marketQuote(state, seat, type, id, shares)` for a specific order. Check `session.marketRemaining(seat)` in milliseconds and pass the quote to `session.tradeMarket(quote)`. In solo games the local seat strategy uses `botMarketAction(state, seat)`. The actor can differ from the turn owner during a trade. For live auctions, use `auctionAsk(state)` and `auctionCanBid(state, seat)` to get the exact ask and eligible seats. Use `botAuctionBid(state, seat)` for a local bidder and `botAction(state)` for a local move. The built-in strategy weighs opponents' positions, expected rent, reserve values, remaining rounds and cash needed for future turns. It needs no network or API key.

A different strategy can pick an intent from the same public state and send it through the normal match protocol. The protocol supplies the dice for a roll. Keep secrets and signing keys outside the strategy. `applyAction(state, action)` validates the completed action and returns a fresh state. `ownershipMasks(state)` returns compact bitsets for bank holdings and the assets operated by each seat. It includes a mortgage mask. For public networks use `sharesOf(state, id, seat)` for ownership, `canIPO(state, id, seat)` for offering eligibility and `splitShares(state, id, amount)` for per-seat payouts. Bit i maps to asset ID i. Use boardSlot for visible positions. Use `Math.floor(mask / 2 ** i) % 2` to read a bit without JavaScript’s 32-bit truncation.

For a network at space `id`, `stakeCost(state, id)` quotes the cost of one additional stake and `unstakeValue(state, id)` quotes one available refund. A zero quote means the network cannot accept or release a stake in its current condition. `totalStaked(state, id)` returns the full principal of every stake on that network. Only legal `stake` and `unstake` actions can change the count during management.

See [computer strategies and model permissions](AI.md) for integration details.
