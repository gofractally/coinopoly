# How to play Cryptopoly

**The last player standing wins.** Everyone starts at Genesis with 1,000 credits. A round goes through each active player in the opening order, including any extra turns. There is no round limit in a normal game. Play continues until everyone except one player has resigned or gone bankrupt. The bank then buys back the winner’s remaining assets.

## Who goes first?

Each player rolls two dice without moving. The highest total starts, followed by the next highest. Only tied players roll again. A tie-break sets the order within its group, so a higher tie-break cannot overtake a player who won outright. Opening rolls do not count toward doubles. The numbers alongside names show the order, which also governs bidding and invitations. Departing players are skipped.

During play, roll doubles and finish the landing as usual. Choose **Take extra turn** to roll again. A third double in a row triggers a **Double Spend Attack**. Go directly to Validator Jail without moving around the board or collecting a Genesis payout. Going to jail ends the streak. A double that releases you from jail also earns another turn unless your landing sends you back.

## Leaving a game

- Choose **Game settings → Resign game** when the game is waiting for your decision, including a bid or a trade response. You permanently leave play and forfeit your credits and wholly owned assets. Your opponents continue if two or more remain. A resignation during bidding removes you from the auction. A pending trade involving you ends without exchanging assets.
- **Bankruptcy** happens when you cannot cover a required payment after the game automatically mortgages and sells eligible holdings. You pay what you can and leave the game. Spending your last credit on an investment or paying a bill in full leaves you in play.
- Choose **Game settings → Exit and settle** to propose ending the table for everyone. An agreed early close uses the signed cash balances at that point. Sell assets, release stakes or trade shares first if you want their proceeds reflected in cash. Game credits are separate from the ante and settlement token. Settlement distributes the pot in proportion to eligible cash balances, subject to the settlement rules for rounding, disputes and missing players.

An eliminated player receives no further turns, event payments or dividends. Their shares in a jointly held network pass proportionally to its remaining holders. If all remaining players invested their cash, the game keeps at least one credit circulating for settlement.

## Your turn

1. **Manage assets** before rolling, when deciding whether to buy, or before ending your turn. You can make up to eight portfolio moves per turn. Opening a negotiation costs one move even if the offer is declined.
2. **Roll two dice** and follow the track clockwise. The same dice determine your move on every device. Passing or landing on Genesis pays up to 45.
3. **Resolve the space.** Buy an unowned network, exchange or mining pool for its list price or open an auction. An active rival asset collects rent automatically. Landing on an asset you own outright is free. A shareholder pays only the other holders’ part of the rent.
4. **End your turn** when you're done managing your portfolio. Keep some cash on hand for other players' auctions.

### Clocks and pause

The **Turn idle timeout** defaults to two minutes. Choose 75 or 90 seconds, 2, 3, 5 or 10 minutes, or **Off**. Changing **Idle timeout for new games** in Game settings affects future tables only. Each completed move starts a new decision. In solo and connected peer practice an expired human turn rolls the dice, sends an unbought asset to auction, passes on a bid or ends the turn, depending on the current decision.

At a wallet table an idle clock signals a delay. You can request an exit or use the dispute process. An idle turn does not automatically authorize a funded move or a resignation. **Trade responses have their own 30-second deadline**, even with the decision timer off. When a response expires, the responding client submits a decline through the normal match protocol. A disconnected client cannot send a response.

Choose **Pause** to stop immediately in solo practice. At a peer table choose **Request pause**. Both players must agree before the clocks freeze. **Resume** continues the decision and offer clocks with the time that remained. Use **Chat** to discuss a deal or leave a note. Chat does not extend an offer. Settlement and dispute deadlines run separately.

## Price, rent and risk

The 40 spaces include 27 networks, four exchanges, two mining pools and seven other spaces. The networks run clockwise from the smallest to the largest market capitalization in the [board snapshot](src/market.js). The snapshot uses Vaulta’s capitalization for EOS and stays fixed for the match so every device uses the same prices and order. Rank 27, BitShares, costs 80 credits and charges 32 base rent. Each step up in market size adds 10 credits to the price and 4 to base rent. Rank 1, Bitcoin, costs 340 and charges 136 base rent.

Each color covers three adjacent networks. No group crosses a corner. The featured color rotates down the table, starting with Light blue in round one and repeating every nine rounds.

| Color | Board spaces | Networks in clockwise order | Prices |
| --- | --- | --- | ---: |
| Light blue | 1–3 | BitShares, Hive, EOS | 80–100 |
| Violet | 7–9 | Optimism, Cosmos, Polygon | 110–130 |
| Mint | 11–13 | Arbitrum, Polkadot, Algorand | 140–160 |
| Orange | 16–18 | Sui, Avalanche, NEAR | 170–190 |
| Cobalt | 21–23 | Litecoin, Bitcoin Cash, Stellar | 200–220 |
| Rose | 24–26 | Cardano, Chainlink, Monero | 230–250 |
| Lime | 27–29 | Dogecoin, Zcash, Hyperliquid | 260–280 |
| Coral | 31–33 | TRON, Solana, XRP Ledger | 290–310 |
| Gold | 37–39 | BNB Chain, Ethereum, Bitcoin | 320–340 |

### Network rent bonuses

| Factor | Rent added to the base |
| --- | ---: |
| Current round's featured group | 50% |
| Two active networks of that color | 25% |
| All three active networks of that color | 100% in place of the two-network bonus |
| Each stake, up to two | 75% |

All bonuses add together. A network listed at 120 charges 48 base rent. If you hold two active networks in that group and it is featured, rent rises to 84. One stake raises it to 120.

### Staking

You can stake credits on any active network you own outright, even without a complete set. Each stake costs half the list price. A network can hold two stakes. While a stake is active, its full principal stays in reserve and the network earns 75% more base rent per stake.

Use **Unstake** to release the most recent stake. You receive 80% of its cost, rounded down to whole credits. The other 20% goes to the bank surplus. For example, two stakes on Hive cost 90 credits. Unstaking once returns 36 credits and leaves 45 staked. Selling the network or settling it at the end of play refunds each remaining stake on the same terms.

### Exchanges and mining pools

Exchanges and pools support buying, auctions, offers, sales and mortgages. Their own fee schedules apply. Only networks support staking and color bonuses.

| Asset class | Spaces | Price each | Fee for a visit |
| --- | --- | ---: | --- |
| Exchanges | Coinbase (5), Kraken (15), OKX (20), Binance (35) | 180 | 20, 45, 80 or 125 credits for one, two, three or four active exchanges |
| Mining pools | Foundry USA (6), AntPool (34) | 140 | Three times the visitor’s dice total for one active pool, eight times for both |

Count only the active holdings of the player who owns the space. For example, landing on Foundry USA with a total of 9 costs 72 if its owner also runs AntPool. If AntPool is mortgaged, the fee drops to 27. If Foundry USA itself is mortgaged, the visit is free.

## Auctions

Read the auction card before bidding. It shows the asset, list price, projected rent or fee, and opening or next minimum bid. The footer identifies the leader, their bid and whose decision comes next. Network projections include the bidder’s existing color holdings and the current round’s featured color. Mining pool fees depend on the visitor’s roll. An IPO card identifies the issuer and the share lot, and shows the rent for the entire network.

- A **property auction** starts at half the list price. The next eligible seat bids first. The player who opened the auction may bid when their seat comes around.
- **Bid** at least the displayed minimum. Each raise adds at least 10% of the current bid rounded up, with a minimum increase of 5 credits. **Pass** withdraws you for this auction. Players who cannot cover the next minimum automatically pass.
- The last high bidder pays the bank and gets the property. If nobody bids, it stays unowned.

## Trading

Choose **Trade** while managing your portfolio. You can also select a property and choose **Build a trade** or **Trade shares**. The turn owner is always one side of the negotiation.

1. For a direct offer, choose an active opponent under **Trade with**. Fill in **You give** and **You receive**, then select **Send offer**. Each may contribute several properties, IPO shares and credits in the same deal. Each side must contribute something, and each must have its offered cash available before the exchange. A quick sale can also offer one active property for a cash price.
2. Choose **Ask the table for offers** to invite the other active players in turn order. Each can choose **Make offer** or **Pass**. The turn owner can accept, decline or counter. Declining advances to the next invited player. Accepting completes the deal and ends the invitation. After everyone passes, the original turn resumes.
3. **Counter** replaces the previous terms. Review both sides from your own perspective before sending. Each invitation, offer and counter starts a fresh 30-second response clock. Decline or expiry leaves balances and holdings unchanged.
4. **Accept** exchanges everything at once. Whole properties keep their stakes and original bank valuation. You can transfer only unmortgaged assets you own outright, or shares you hold in an active public network. Each property or share lot can appear only once in the deal.

For example, you could offer Hive and 20 credits for EOS and 10 shares of a public network. Neither side moves anything until both sides agree. Each direct proposal and counter uses one of the turn’s eight management moves. An open trade costs one move including the first response from each invited player. Further counters use another move each. At the limit you can still accept or decline.

## IPOs and public networks

To open an **initial public offering**, own all three networks in a color outright, keep them active and place at least one stake on each. Select a private network in that set and choose **Open an IPO**. Offer 1 to 99 shares and enter a positive opening price for the entire lot. You may attempt one IPO per turn. It uses one management move.

Other players bid under the usual raise and pass rules. The issuer cannot bid. The high bidder wins when no challengers remain or on the twentieth bid. They pay the issuer directly. The network issues 100 shares, with the issuer keeping the rest. With no bids, no money moves and the network stays private. Once listed, it cannot issue again, even after a buyback. If the bank takes it back, a future buyer receives all 100 shares.

**Control.** The operator keeps control while holding at least one share. If they sell out or leave, the largest remaining holder takes over, with ties going to the earliest seat. The operator’s active set determines color bonuses. Existing stakes continue earning rent. Staking, unstaking, mortgaging and selling to the bank require 100% ownership of that network.

**Dividends.** Rent and bank liquidation proceeds follow share counts. Each holder receives whole credits first. Remaining credits go to the largest fractional remainders, breaking ties by seat order. With 65 and 35 shares, a 10-credit payment splits 7 and 3. A visitor holding the 35 shares pays only 7. If the visitor cannot cover the bill, the other shareholders split the actual payment in proportion to their holdings.

## Sales, borrowing and shortfalls

**Sales.** The bank guarantees 80% of the original bank purchase or auction price, capped at 80% of list and rounded down. A sale returns this amount plus the refunds for any stakes, less any outstanding redemption cost. The bank clears all stakes on sale.

**Mortgages.** Borrow two thirds of the guaranteed sale value, rounded down. Mortgaged assets earn no rent, do not count toward sets or fee tiers and cannot be offered. Existing stakes remain locked until you redeem or sell. You cannot stake or unstake while mortgaged. Redeeming costs the advance plus 10%, rounded up. You can still sell the asset. The bank deducts the redemption cost from your proceeds.

**Shortfalls.** If you owe more than your cash balance, the game automatically mortgages wholly owned assets, then sells mortgaged holdings as needed. It selects the smallest amount that covers the shortfall or the largest available if none can. It cannot mortgage or sell a jointly held network to pay one shareholder’s debt. If you still fall short, you go bankrupt.

## Other spaces

- **Validator Jail** is safe to visit. Landing on **Slashed** or drawing Double signing sends you there and locks your validator. Pay 25 before your next roll to unlock it. Otherwise, an even total unlocks it and moves you immediately. An odd total costs one move and releases you for the following turn.
- **Signal** draws one of eight events. These include grants, unexpected fees, rewards tied to the size of your portfolio, payments between validators, and lockup. The signed dice and game state determine the card. To offset first-move advantage, the first active player in the order has about one in ten favorable draws replaced by the paired unfavorable card. The last active player gets the reverse on about one in ten unfavorable draws. Middle players keep the original draw. The pairs are Bug bounty and Gas fee, Uptime streak and Storage renewal, Public goods and Referral pool, Airdrop and Double signing. The correction never changes either die.
- The **Gas fee** card costs 35. The **Airdrop** card pays up to 60. Landing on **Epoch bonus** pays up to 40 plus 12 per active asset.
- The bank holds the credits needed for guaranteed sales in reserve. All bank rewards, including Genesis and Signal payouts, draw from the remaining surplus. They can pay zero early in a game.

## Integrating a strategy

The engine in `src/engine.js` supports two to four seats. Use `createGame(names, 0, {openingRoll:true})` for the current rules and play until one survivor remains. Legacy sessions with an explicit limit of 1 to 32 rounds retain their original rules. Players can recover from zero, the bank settles holdings after the last turn, and equal leaders share first place. The engine’s omitted-argument default remains 12 for compatibility.

`legalActions(state)` lists the standard decisions for `state.actor`, which can differ from the turn owner during a trade or auction. The suggested bid is the minimum. The explicit controls for resignation, opening a negotiation and composing custom terms are separate from the standard menu. A trade invitation uses `state.offer.type === 'request'`. Its recipient may decline or send a counter. Check `player.out` for `'resigned'` or `'bankrupt'` and ignore these seats in turn forecasts.

Call `botAction(state)` for a local decision. The built-in strategy uses a rolling twelve-turn rent forecast in elimination games. For listed networks, use `sharesOf(state, id, seat)` for ownership, `splitShares(state, id, amount)` for dividends and `canIPO(state, id, seat)` to check listing eligibility. The ownership masks identify operators.

A different strategy can pick an intent from the same public state and send it through the normal match protocol. The protocol supplies the dice for a roll. Keep secrets and signing keys outside the strategy. `applyAction(state, action)` validates the completed action and returns a fresh state. `ownershipMasks(state)` returns compact bitsets for bank holdings, each seat and all mortgages. Bit i maps to space i on the board. Each mask is an exact 40-bit nonnegative integer, including Bitcoin at bit 39. Use `Math.floor(mask / 2 ** i) % 2` to read a bit without JavaScript’s 32-bit truncation.

For a network at space `id`, `stakeCost(state, id)` quotes the cost of one additional stake and `unstakeValue(state, id)` quotes one available refund. A zero quote means the network cannot accept or release a stake in its current condition. `totalStaked(state, id)` returns the full principal of every stake on that network. Only legal `stake` and `unstake` actions can change the count during management.

Run the rules checks with `node --test tests/engine.test.mjs tests/elimination.test.mjs tests/protocol.test.mjs` on a current Node.js installation.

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
