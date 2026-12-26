# How to play Cryptopoly

At the end of a turn, the shortcuts show available moves. **Trade** opens the offer editor. **Buy / sell** lists property offers, share lots, bank sales and mortgages. **Stake** shows which networks can add or release a stake. **IPO** lists networks eligible to go public. Opening a shortcut only previews options. In multiplayer, others see a short status while you review these choices. They do not see the draft.

When **End turn** appears, the bar beneath it counts down seven seconds. Tap to finish immediately. Opening a dialog to read a card or manage a trade freezes this countdown. After a signed change, the new end position gets seven seconds. The same applies to **Take extra turn**, which leaves rolling the next pair of dice to the player. The countdown uses the regular signed action and creates no separate transaction.


Each seat starts at **Block Reward** with **1,000 credits**. Choose a game length when you create the table.

- **Elimination** continues until one player remains. A compulsory payment that the player cannot cover after emergency financing knocks them out. Having zero cash alone does not. A player may resign when they control the current decision, after the opening rolls. Eliminated players skip future turns, return wholly owned holdings to the bank, and forfeit their cash and fractional holdings. The remaining holders of each listed network divide the forfeited shares in proportion to their existing shares. The last surviving player wins and the bank buys back that player’s remaining assets.
- **Fixed rounds** end after the selected 1–32 rounds. The bank buys back every asset and divides the proceeds of listed networks among their shareholders. The largest closing balance wins. Equal leaders share first place.

The game credits track the match. The ante and settlement token are separate terms. An agreed early exit uses the signed cash balances at that point. Assets and shares still held on early exit carry no settlement value. Each eligible player’s share of the pot is proportional to their final cash balance. See [ESCROW.md](ESCROW.md) for rounding, disputes and missing players.

## Turn order and play

Modern tables begin with **opening rolls**. Each player rolls two dice without moving a piece. The highest total goes first. Tied players reroll within their group until all positions are resolved. The opening order governs play, and seat IDs, pieces and share ledgers stay the same. A round ends once the last active player finishes all of their rolls.

1. **Manage assets** before rolling, while deciding whether to buy, or before ending your turn. You have up to eight portfolio moves per turn. Sending an offer uses a move even if the recipient declines.
2. **Roll two dice** and follow the track clockwise. All devices verify the same dice. The signed move determines how the dice tumble once both values have been verified. Changing animation speed or skipping the animation has no effect on the result. Passing or landing on Block Reward mines a block worth up to 45 credits.
3. **Resolve the space.** Buy an unowned property at list price or send it to auction. You pay rent on an active rival property. Visiting a listed network costs its rent less your own share of the dividend. Visiting your wholly owned asset is free.
4. **End your turn** when you’re done. On a modern table, doubles give you another turn after you resolve the space. Three consecutive doubles trigger **Double Spend Attack** and send you directly to Cold Storage before movement or a payout. Entering Cold Storage cancels an extra roll.

### Table chat, pause and clocks

Table chat is available during play. In solo practice, fictional opponents can reply to you. They have offline replies, and an approved model can reply if you explicitly enable it for an eligible Home AI table. See [AI.md](AI.md).

Pause stops all gameplay clocks. Solo pauses immediately. At a peer table, all active seats must agree, and either side can resume. Pause does not suspend an escrow dispute or settlement deadline.

Practice turn idle time defaults to **120 seconds** and can be turned off or set to **75–3,600 seconds** through the game API. The countdown appears after a minute without activity in the current UI. A move or the current actor’s chat refreshes the turn clock. In supported practice sessions, expiry can advance the current actor with a roll, auction, pass, decline or end. It never buys, bids, or forfeits a seat. Funded and reward tables do not auto-advance idle turns. The independent auction and offer clocks still run.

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

**You must own 100% of every network in the pair or trio, with none mortgaged, to build.** The game checks before every stake, including the hub upgrade. If you trade a network or sell even a single share, existing buildings stay in place. You can build again once you own the whole set outright and have redeemed any mortgages.

A player who buys one Hive share receives a portion of Hive’s existing rent and can negotiate a buyback. Even that single share blocks new construction across Light blue. To add another node, the operator must buy back the last share and meet the other building requirements. The node costs 45 credits and adds 27 per paying visit. The displayed share price changes only when a qualifying trade or IPO sets a price.

Each of your first four stakes builds one node on the selected network. The fifth stake converts the four nodes into a **Validator hub**. Each stake costs half the list price in game credits. The bank holds the full principal in reserve until release.

A four-node network earns four times its base rent before color and featured-round bonuses. The hub raises this to 5.75 times base rent. For example, Hive starts at 36. Its four nodes raise the rent to 144 and the hub raises it to 207, before other bonuses.

A 100% owner of an unmortgaged network can **Unstake** to release the most recent stake. The owner gets 80% of its cost, rounded down to whole credits. The rest goes to the bank surplus. Unstaking a hub leaves four nodes. Two stakes on Hive cost 90 credits. Releasing one returns 36 and leaves 45 staked. Selling to the bank or liquidating at game completion refunds each remaining stake on the same terms.

### Taking a network public

To open an initial public offering (IPO), operate every network in the color set with at least one node on each. Select one private network, choose **1 to 99 shares** and set a positive opening price for the entire lot. Other players bid for the lot. The issuer cannot bid.

- **Winning bid.** The winner pays the issuer directly. The network issues exactly 100 shares. The winner gets the offered shares and the issuer keeps the rest. There is no second issuance, even after a complete buyback.
- **No bids.** The network stays private and no credits move. Each player can attempt one IPO on their turn, successful or otherwise. Starting an IPO counts as one portfolio move.
- **Further offerings.** You can list another network in the same color on a later turn if you still operate the set and each network has at least one node.

In the practice IPO scenario, the first player spends 270 credits on BitShares, Hive and EOS and 135 on one node for each. That player starts with 595 credits and can open an IPO on their first turn. The other players start with 1,000 each. The bank holds 405.

### Table commands and private offers

Press `/` during play or enter `/help` in chat. The command list includes move shortcuts, auctions, asset management, pause requests and views. Only your own input runs commands. Messages from other players appear as plain text. Use `/p` for your portfolio or select a holding above chat. Net worth uses cash plus the current bank sale value of your share of each asset.

- `/r` rolls the dice and `/e` ends your turn. `/buy` buys the property you just landed on. `/raise` bids the current live asking price.
- `sell Bitcoin 3` opens a three-share sale review for listed Bitcoin. `/sell BTC 3 for 15 to @bob` offers three shares for 15 credits total.
- `/offer @bob Hive 20 for EOS BTC:3` offers Hive and 20 credits in exchange for EOS and three Bitcoin shares. You can also use the seat number, e.g. `@2`. Enter whole credit amounts without commas.
- On a modern multiplayer table any active player can send another player a private offer, even during someone else’s turn. Open `/offers` to see pending quotes. Use **Yes**, **No** or **Counter** in chat, or enter `/yes 2`, `/no 2` or `/counter 40 for Hive`. Use `/cancel 2` to withdraw your own quote. The number identifies the offer on your screen.
- An offer lasts 30 seconds. An unanswered quote can survive a move if the players, offered assets and funds remain eligible. Finish opening rolls, an auction or a turn-based offer before accepting. The accepted terms must still match the current signed position. Only the signed exchange changes holdings. The current player keeps the turn.
- In solo play, send offers to bots on your turn. Use `/ask` to invite offers in order.

### Trading shares and collecting dividends

**Last price.** A winning IPO bid or accepted cash offer sets the displayed price per share. For example, 30 credits for 40 shares displays 0.75. Buyers see a green flash on the property and sellers see red. Other players see the side that made the offer or the winning IPO bid. A bundled swap highlights each affected network and leaves the last cash quote intact. Declined offers and bids that have yet to settle leave prices unchanged.

**Trading.** Offer a package of cash, wholly owned assets and listed share lots. Both sides must contribute something. A listed lot can contain any whole number of shares the seller owns. The recipient can accept the package as a single transaction, send a counteroffer, or decline. Use **Ask the table for offers** to invite players in turn order. Declining moves to the next eligible player. An acceptance ends the invitations. Every new offer or counter gets **30 seconds**. Expiry declines it. Chat and ordinary turn activity do not reset this deadline.

Trades preserve the listing, nodes and original purchase basis. Mortgaged assets cannot be included. Historical tables retain single-asset offers and share-lot trades.

**Control.** The issuer operates the network while holding at least one share. If the operator sells out, control moves to the largest remaining holder, with ties going to the lowest seat ID. Control determines color-set rent bonuses. Releasing a stake or selling one network requires 100% ownership of that network only.

**Dividends.** Divide rent and scheduled liquidation proceeds by the share count. Pay each holder their whole credits first. Give any credits left over to the holders with the largest fractional remainders, breaking ties by seat ID. For example, a 65/35 split on 117 rent pays 76 and 41. When the 35% holder visits, that player owes only the other holder’s 76. If emergency financing leaves a shortfall, the other holders divide the actual payment using the same rounding rule.

### Exchanges and mining pools

Exchanges and pools support buying, auctions, offers, mortgages and sales. Their own fee schedules apply. Only networks support staking, public offerings and color bonuses.

| Asset class | Spaces | Price each | Fee for a visit |
| --- | --- | ---: | --- |
| Exchanges | Mt. Gox (5), Kraken (15), Bullish (25), Coinbase (35) | 180 | 20, 45, 80 or 125 credits for one, two, three or four active exchanges |
| Mining pools | Foundry USA (12), AntPool (28) | 140 | Three times the visitor’s dice total for one active pool, eight times for both |

Count only the active holdings of the player who owns the space. For example, landing on Foundry USA with a total of 9 costs 72 if its owner also runs AntPool. If someone else owns AntPool, the fee drops to 27.

### Managing assets

**Live auctions.** A bank auction starts at half the list price. With no bids in seven seconds the bank halves the asking price again, rounding down to whole credits. A property listed at 340 starts at 170, then 85, 42, 21, 10, 5, 2 and 1. Prices nobody can afford are skipped. An unbid final credit leaves the property with the bank. An IPO starts at the issuer’s chosen minimum and never falls below it. Any active, eligible player can raise at the displayed price. This includes the player who opened a bank auction. The high bidder and an IPO issuer cannot raise. After the first bid, each increase is 10% of the high bid rounded up, with a minimum increase of 5 credits. Every confirmed bid restarts the **seven-second** window. Once bidding begins, the auction closes when the timer runs out or nobody can meet the next ask. The winner pays the bank or the IPO issuer. Without bids, the bank keeps its asset and a proposed IPO issues no shares.

**Sales.** The bank guarantees 80% of the original bank purchase or auction price, capped at 80% of list and rounded down. A sale also returns the stake refunds and clears the stakes. Any mortgage redemption cost is deducted. If the bank acquires a listed network, its next buyer receives all 100 existing shares.

**Mortgages.** On a modern table, borrow against a wholly owned unlisted asset. The advance is two-thirds of its bank sale value including stake refunds, rounded down. A mortgaged asset collects no rent, provides no set or tier bonus, and cannot be traded. Existing stakes stay locked. Redemption costs 110% of the advance, rounded up. Redeeming restores the asset; selling is also available. A listed network cannot be mortgaged even if you own all 100 shares.

**Shortfalls.** The game first mortgages eligible assets, then sells wholly owned assets if needed. It picks the smallest advance or sale that covers the shortfall, or the largest available if none does. It does not sell a shareholder’s fractional holdings. A compulsory shortfall after financing eliminates a player in an elimination game. Payments to the bank keep at least one credit in circulation across the table.

### Historical and reward tables

Older signed games keep the board they started on, including their original prices, exchanges, events and sets. The 27-network board includes Namecoin, Arbitrum, Polygon, Sui and Stellar. Earlier fixed-round tables retain seat-order play without opening rolls or extra turns for doubles. They sell assets to cover shortfalls without mortgaging. Their auctions rotate eligible seats, a pass withdraws, and the high bidder wins when nobody can raise or on the twentieth bid. These rules also apply to the fixed schedules required by free PoWeR Play. Replaying an older proof uses the rules and board it signed.

## Other spaces

**Cold Storage** on space 10 is safe to visit. **SEC** on space 30 and the **Exchange Freeze** and **Lose Keys** cards send you straight there and lock your validator. Historical tables call this space Validator Jail. Pay 25 before your next roll to unlock it. Otherwise, an even total unlocks it and moves you immediately. An odd total costs you that move and releases you for the following turn.

**The Moon** on space 20 is a safe stop with no fee or payout. **Rocket to the Moon** flies you there directly. The flight skips all intervening spaces and earns no extra Block Reward. You keep any reward earned on the original roll.

### Chance and Community

Spaces 7, 22 and 36 draw from the same ten **Chance** cards. Spaces 2, 17 and 33 draw from nine **Community** cards. Each draw is derived from the previous and current dice, round, seat and landing space. A card can repeat. On modern tables, about one in ten eligible favorable draws for the first active seat flips to an adverse card, and about one in ten eligible adverse draws for the last active seat flips to a favorable card. Middle seats and Rocket to the Moon are unaffected. The adjustment leaves the signed dice unchanged. Historical Chance has nine cards and no adjustment. Open a deck on the board, browse both in Help or read [the cards and their sources](HISTORY.md).

The bank reserves the credits it owes for guaranteed asset sales. **Block Reward** and ordinary bank payouts use only the surplus and can pay zero. Three special rules apply to cards.

- **Block Found** pays up to 50. If the surplus falls short, the other players contribute one credit each in turn order, starting with the next player. Repeat until the reward is paid or the others run out of cash. Nobody sells an asset to cover this card.
- **Bitcoin Pizza Day** and **Bitcoin Faucet** give the same amount to each opponent. If you lack cash, divide what you have equally in whole credits and keep the remainder. These gifts never force a sale.
- **Staking Rewards** counts the stakes on every network you operate. Each hub counts as five stakes. **Market Crash** counts each network you operate once, regardless of buildings. Exchanges and mining pools never count toward either card.

## Integrating a strategy

The engine in `src/engine.js` supports two to four seats, elimination (`maxRounds: 0`) and one to 32 fixed rounds. Pass `{ openingRoll: true }` as the third argument to `createGame(names, maxRounds, options)` or `createIpoGame(names, maxRounds, options)` for modern rules. Use `boardFor(state)` to look up persistent tile IDs. Translate between visible positions and IDs with `tileAtSlot(state, slot)` and `boardSlot(state, id)`. Use `setsFor(state)` for the correct version of the color sets. `legalActions(state)` lists available intents. The actor can differ from the turn owner during trade or a historical auction. For live auctions, use `auctionAsk(state)` and `auctionCanBid(state, seat)` to get the exact ask and eligible seats. Use `botAuctionBid(state, seat)` for a local bidder and `botAction(state)` for a local move. The built-in strategy weighs opponents' positions, expected rent, reserve values, remaining rounds and cash needed for future turns. It needs no network or API key.

A different strategy can pick an intent from the same public state and send it through the normal match protocol. The protocol supplies the dice for a roll. Keep secrets and signing keys outside the strategy. `applyAction(state, action)` validates the completed action and returns a fresh state. `ownershipMasks(state)` returns compact bitsets for bank holdings and the assets operated by each seat. On modern tables it includes a mortgage mask. For public networks use `sharesOf(state, id, seat)` for ownership, `canIPO(state, id, seat)` for offering eligibility and `splitShares(state, id, amount)` for per-seat payouts. Bit i maps to space i on the board. Each mask is an exact 40-bit nonnegative integer, including Bitcoin at bit 39. Use `Math.floor(mask / 2 ** i) % 2` to read a bit without JavaScript’s 32-bit truncation.

For a network at space `id`, `stakeCost(state, id)` quotes the cost of one additional stake and `unstakeValue(state, id)` quotes one available refund. A zero quote means the network cannot accept or release a stake in its current condition. `totalStaked(state, id)` returns the full principal of every stake on that network. Only legal `stake` and `unstake` actions can change the count during management.

Run the rules checks with `node --test tests/engine.test.mjs` on a current Node.js installation.

### Let a host choose moves

A trusted host can expose `globalThis.cryptopolyStrategy.choose(request, signal)` to use a shared policy. The host receives a copy of the public game state, the public move history when available, and an ordered list of legal moves. It returns the zero-based index of one move, synchronously or by promise. An invalid index, a rejection or a two-second timeout selects the built-in strategy.

```js
globalThis.cryptopolyStrategy = {
  async choose({task, state, moves}, signal) {
    if (task !== 'cryptopoly.move.v1' || signal.aborted) return -1
    if (state.phase === 'buy' && state.players[state.actor].balance > 500)
      return moves.findIndex(move => move.type === 'buy')
    return -1
  }
}
```

Install only trusted host code. The hook runs in the same JavaScript realm as the game. The supplied strategy is local. If you add an external model, keep credentials at its service and send only the public fields it needs.

The optional `node tests/engine-browser.mjs` check requires Chrome and `playwright-core`. It checks the visible pips for every dice pair and clicks every board space in WebGL and Canvas rendering.
