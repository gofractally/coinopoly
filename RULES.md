# How to play Coinopoly

These are the standard rules. Turn on [Market Mode](MARKET.md) during practice setup for continuous trading, pro-rata reserve payouts and two additional Chance cards.

**Finish with the most credits.** Each seat starts at Block Reward with 1,000 credits. A round gives every player one turn. At the end of the last round, the bank automatically buys back every asset. The proceeds of each public network go to its shareholders. The largest closing balance wins. Equal leaders share first place.

Game credits are units of score. The ante and settlement token are separate match terms. An early exit uses the signed cash balances at that point. To include a holding in an early payout, sell it or release its stakes before requesting a close. Shares that you still hold at early close have no cash value in the settlement. At settlement, each eligible player's share of the pot is proportional to their final cash balance. See the settlement documentation for how signatures, rounding, disputes and missing players are handled.

## Your turn

1. **Manage assets** before rolling, when deciding whether to buy, or before ending your turn. You can make up to eight portfolio moves per turn. A declined turn-based offer counts as one move. New solo games in Home handle [chat deals](AI.md#negotiate-in-chat) separately from those eight moves.
2. **Roll two dice** and follow the track clockwise. The same dice determine your move on every device. Passing or landing on Block Reward mines a block worth up to 45 credits.
3. **Resolve the space.** Buy an unowned network, exchange or mining pool for its list price or open an auction. Rent is automatic on other players’ assets. Visiting a public network costs the rent less your share of the dividend. Visiting your wholly owned asset is free.
4. **End your turn** when you're done managing your portfolio. Keep some cash on hand for other players' auctions.

## Price, rent and risk

The 40 spaces include 27 networks, four exchanges, two mining pools and seven other spaces. In **Market caps**, rank 1 means the largest USD market cap among the 27 networks in the [fixed snapshot](README.md#snapshot-sources). The light-blue, violet and gold sets have fixed locations. The other six sets run clockwise from smaller to larger networks.

The first network costs 80 credits and charges 32 base rent. Each successive network costs 10 more and charges 4 more, up to Bitcoin at 340 and 136. A network’s price follows its position on the board. For example, Ethereum ranks second by market cap and costs 320, while Bitcoin Cash ranks 13th and costs 330.

Each color covers three adjacent networks. No group crosses a corner. The featured color rotates down the table, starting with Light blue in round one and repeating every nine rounds.

| Color | Board spaces | Networks in clockwise order | Market cap ranks | Prices |
| --- | --- | --- | --- | ---: |
| Light blue | 1–3 | BitShares, Hive, EOS | 27, 24, 23 | 80–100 |
| Violet | 7–9 | Peercoin, Namecoin, Litecoin | 26, 25, 14 | 110–130 |
| Mint | 11–13 | Cosmos, Polygon, Arbitrum | 22, 21, 20 | 140–160 |
| Orange | 16–18 | Polkadot, Algorand, Sui | 19, 18, 17 | 170–190 |
| Cobalt | 21–23 | Avalanche, NEAR, Stellar | 16, 15, 12 | 200–220 |
| Rose | 24–26 | Cardano, Chainlink, Monero | 11, 10, 9 | 230–250 |
| Lime | 27–29 | Dogecoin, Zcash, TRON | 8, 7, 6 | 260–280 |
| Coral | 31–33 | Solana, XRP Ledger, BNB Chain | 5, 4, 3 | 290–310 |
| Gold | 37–39 | Ethereum, Bitcoin Cash, Bitcoin | 2, 13, 1 | 320–340 |

### Network rent bonuses

| Factor | Rent added to the base |
| --- | ---: |
| Current round's featured group | 50% |
| Two active networks of that color | 25% |
| All three active networks of that color | 100% in place of the two-network bonus |
| Each of the five stakes | 75% |
| Validator hub, in addition to all five stakes | 100% |

All bonuses add together. A network listed at 120 charges 48 base rent. If you own two networks in that group and it is featured, rent rises to 84. Completing the set raises rent to 120. Adding one node raises it to 156.

### Nodes and Validator hubs

**You must own 100% of all three networks of a color to build.** The game checks before every stake, including the hub upgrade. If you trade a network or sell even a single share, existing buildings stay in place. You can build again once you own the whole set outright.

Each of your first four stakes builds one node on the selected network. The fifth stake converts the four nodes into a **Validator hub**. Each stake costs half the list price in game credits. The bank holds the full principal in reserve until release.

A four-node network earns four times its base rent before color and featured-round bonuses. The hub raises this to 5.75 times base rent. For example, Hive starts at 36. Its four nodes raise the rent to 144 and the hub raises it to 207, before other bonuses.

A 100% owner can **Unstake** to release the most recent stake. The owner gets 80% of its cost, rounded down to whole credits. The rest goes to the bank surplus. Unstaking a hub leaves four nodes. Two stakes on Hive cost 90 credits. Releasing one returns 36 and leaves 45 staked. Selling to the bank or finishing the last round refunds each remaining stake on the same terms.

### Taking a network public

To open an initial public offering (IPO), operate all three networks in one color and build at least one node on each. Select one private network, choose **1 to 99 shares** and set a positive opening price for the entire lot. Other players bid for the lot. The issuer cannot bid.

- **Winning bid.** The winner pays the issuer directly. The network issues exactly 100 shares. The winner gets the offered shares and the issuer keeps the rest. There is no second issuance, even after a complete buyback.
- **No bids.** The network stays private and no credits move. Each player can attempt one IPO on their turn, successful or otherwise. Starting an IPO counts as one portfolio move.
- **Further offerings.** You can list another network in the same color on a later turn if you still operate the set and each network has at least one node.

In the practice IPO scenario, the first player spends 270 credits on BitShares, Hive and EOS and 135 on one node for each. That player starts with 595 credits and can open an IPO immediately. The other players start with 1,000 each. The bank holds 405.

### Trading shares and collecting dividends

**One trade every five seconds per player.** Trade whole shares only, up to 100 total per network. A completed share sale starts a five-second wait for both parties across all networks. IPO awards and sales of all 100 listed shares count. The same rule applies to computer players. Unsuccessful offers and automatic sales to pay rent leave the timer unchanged. You can still roll and take other actions.

**Reading the board.** The bar on the inner edge of a property shows ownership in seat colors. One solid color means one owner. Segments show proportions and small dots mark holdings under 5%. The outer stripe marks the color group. Select a network to check exact amounts.

**Trading.** Offer to sell any whole number of shares you own or ask another shareholder to sell you some of theirs. Set a single price for the whole lot within the buyer’s balance. The other player can accept or decline. Trades move existing shares between players. They preserve the network’s listing and nodes.

**Control.** The issuer operates the network while holding at least one share. If the operator sells out, control moves to the largest remaining holder, with ties going to the earliest seat. Control determines color-set rent bonuses. Releasing a stake or selling one network requires 100% ownership of that network only.

**Dividends.** Divide rent and scheduled liquidation proceeds by the share count. Pay each holder their whole credits first. Give any credits left over to the holders with the largest fractional remainders, breaking ties by seat order. For example, a 65/35 split on 117 rent pays 76 and 41. When the 35% holder visits, that player owes only the other holder’s 76. If cash is still short after automatic sales, divide the actual payment among the other holders using the same rounding rule.

### Exchanges and mining pools

Exchanges and pools support buying, auctions, offers and sales. Their own fee schedules apply. Only networks support staking, public offerings and color bonuses.

| Asset class | Spaces | Price each | Fee for a visit |
| --- | --- | ---: | --- |
| Exchanges | Mt. Gox (5), Kraken (15), Bullish (19), Coinbase (35) | 180 | 20, 45, 80 or 125 credits for one, two, three or four active exchanges |
| Mining pools | Foundry USA (6), AntPool (34) | 140 | Three times the visitor’s dice total for one active pool, eight times for both |

Count only the active holdings of the player who owns the space. For example, landing on Foundry USA with a total of 9 costs 72 if its owner also runs AntPool. If someone else owns AntPool, the fee drops to 27.

### Managing assets

**Live auctions.** Everyone can bid at once, including the visitor who opened a bank auction. The minimum is half the list price. An IPO uses the issuer’s minimum for the lot and excludes the issuer.

1. Enter an amount and press **Bid** or Enter. You can raise repeatedly. Beat the displayed high bid by at least one credit in standard play or 0.01 credit in Market Mode.
2. Choose **Pass** to leave without bidding, or **Hold bid** to make your existing offer final. A bid cannot be lowered or withdrawn.
3. Bidding starts with ten seconds. A new high bid leaves at least five seconds to respond, up to one minute from opening. Your clock locks your last bid or passes for you. If all challengers finish, the leader locks automatically.
4. The highest affordable bid wins. Simultaneous ties start with the turn owner in round one, then shift one extra seat clockwise per round. The first tied player in that order wins. The winner pays the bank for a title or the issuer for an IPO. If nobody bids, nothing changes hands.

Every player confirms the same result. A missing connection can delay confirmation beyond the bidding timer. Older saves keep their original turn-by-turn bidding.

**Live offers in solo Home games.** Players can negotiate throughout the round. Each player can post one message every three seconds. The latest card with each opponent shows the terms. A chat suggestion alone cannot move your assets. Accept a card or send a binding offer from a property. The proposer can retract until the other player accepts, including while the chat timer runs. A counter replaces the prior offer. A completed agreement leaves the current turn and any auction in progress. Bids still reserve cash, and the five-second share timer applies to both parties.

**Transfers.** Offer a wholly owned asset to another seat for a positive whole number of credits within the buyer’s balance. The buyer can accept or decline. In [solo chat](AI.md#negotiate-in-chat), you can also request a whole asset from a computer player. The player selling it must agree to the price. All stakes and the original bank valuation transfer with the asset.

**Sales.** The bank guarantees 80% of the original bank purchase or auction price, capped at 80% of list and rounded down. A sale returns this amount plus the refunds for any stakes. The bank clears all stakes on sale. If a listed network returns to the bank, the next buyer receives all 100 existing shares.

**Shortfalls.** If you owe more than you hold in cash, the game sells wholly owned assets until you can pay or run out. It chooses the smallest sale that covers the shortfall or the largest available if none can. It leaves shared assets in place. The creditor receives what you can cover. You can recover from zero through rewards and dividends. Payments to the bank always leave at least one credit in circulation across all players.

## Other spaces

**Validator Jail** on space 10 is safe to visit. Landing on **SEC** on space 30 or drawing **Exchange Freeze** sends you to jail and locks your validator. Pay 25 before your next roll to unlock it. Otherwise, an even total unlocks it and moves you immediately. An odd total costs you that move and releases you for the following turn.

**The Moon** on space 20 is a safe stop with no fee or payout. **Rocket to the Moon** flies you there directly. The flight skips all intervening spaces and earns no extra Block Reward. You keep any reward earned on the original roll.

### Chance and Community

Spaces 4 and 36 draw from the same nine **Chance** cards. Space 14 draws from nine **Community** cards. The previous and current dice, round, seat and landing space determine the draw. All nine cards in that deck are available every time, so a card can repeat. Inspect an event space to open its deck, choose **Browse both decks** in Help or read [the 18 cards and their sources](HISTORY.md).

The bank reserves the credits it owes for guaranteed asset sales. **Block Reward** and ordinary bank payouts use only the surplus and can pay zero. Three special rules apply to cards.

- **Block Found** pays up to 50. If the surplus falls short, the other players contribute one credit each in turn order, starting with the next player. Repeat until the reward is paid or the others run out of cash. Nobody sells an asset to cover this card.
- **Bitcoin Pizza Day** and **Bitcoin Faucet** give the same amount to each opponent. If you lack cash, divide what you have equally in whole credits and keep the remainder. These gifts never force a sale.
- **Staking Rewards** counts the stakes on every network you operate. Each hub counts as five stakes. **Market Crash** counts each network you operate once, regardless of buildings. Exchanges and mining pools never count toward either card.

## Integrating a strategy

The engine in `src/engine.js` supports two to four seats and one to 32 rounds. `legalActions(state)` returns valid intents for `state.actor`, who can differ from the turn owner during a trade or auction. During a live auction, use the [session bidding API](PROTOCOL.md#live-auctions). The sequential bid and pass intents are for older games and simulations. `botAuctionBid(state, seat)` provides an independent computer bid and `auctionWinner(state, bids)` checks the full vector and returns the winning seat or −1. A buyer may receive a custom offer up to their balance. Call `botAction(state)` for a local decision. The built-in strategy weighs opponents' positions, expected rent, reserve values, remaining rounds and cash needed for future turns. It needs no network or API key.

A different strategy can pick an intent from the same public state and send it through the normal match protocol. The protocol supplies the dice for a roll. Keep secrets and signing keys outside the strategy. `applyAction(state, action)` validates the completed action and returns a fresh state. `ownershipMasks(state)` returns compact bitsets for bank holdings and the assets operated by each seat. For public networks use `sharesOf(state, id, seat)` for ownership, `canIPO(state, id, seat)` for offering eligibility and `splitShares(state, id, amount)` for per-seat payouts. Bit i maps to space i on the board. Each mask is an exact 40-bit nonnegative integer, including Bitcoin at bit 39. Use `Math.floor(mask / 2 ** i) % 2` to read a bit without JavaScript’s 32-bit truncation.

For a network at space `id`, `stakeCost(state, id)` quotes the cost of one additional stake and `unstakeValue(state, id)` quotes one available refund. A zero quote means the network cannot accept or release a stake in its current condition. `totalStaked(state, id)` returns the full principal of every stake on that network. Only legal `stake` and `unstake` actions can change the count during management.

Run the rules checks with `node --test tests/engine.test.mjs` on a current Node.js installation.

### Let a host choose moves

A trusted host can expose `globalThis.cryptopolyStrategy.choose(request, signal)` to use a shared policy. The host receives a copy of the public game state and an ordered list of legal moves. It returns the zero-based index of one move, synchronously or by promise. An invalid index, a rejection or a two-second timeout selects the built-in strategy.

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
