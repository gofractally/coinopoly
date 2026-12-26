# Coinopoly Market Mode

Select **New game**, keep the table on **Free practice** and turn on **Market Mode**. The host chooses the rules. Solo, account invitations, manual WebRTC codes and LAN tables use the same rules for two to four seats. For an immediate staking and IPO example, select **IPO practice** as well. Standard games remain the default.

## Trading during play

While someone else is playing, select **Trade** next to their turn or roll. The dice and computer players keep moving. Prices and share limits update with each signed move while the ticket keeps your quantity. A roll that has already been signed affects prices and rent even if the piece is still moving. A later trade cannot change that roll’s rent.

Open a network on the board or from **Market**. The quantity starts at zero. **Buy +** adds one share and **− Sell** subtracts one. Four buys and one sell (`++++−`) leave **+3**. A negative quantity sells shares. You can adjust it while another player rolls or during your countdown.

**Only Send submits a trade.** At zero it stays disabled. Check the side, quantity and total including fees, then press **Send** once. A buyer pays at most the displayed amount. A seller receives at least the displayed amount. If the terms cannot be met, the order expires and nothing changes hands.

**One trade per player every five seconds.** The clock starts when a trade completes. Buying five shares together counts as one trade. Buying one share in each of five networks takes at least 20 seconds from the first fill to the last. Switching sides, changing networks or ending a turn leaves the clock running. You can check prices and choose a quantity during the countdown. When the button unlocks, press it to trade. Nothing is submitted automatically.

- Players and bots have separate clocks. A negotiated sale or successful IPO starts the clock for both buyer and seller. Other players can keep trading.
- Passing, bidding, declining an offer or missing a quote leaves the clock unchanged. Initial title purchases, forced sales to cover rent and closing payouts are outside this rule. You can still roll, build and take other actions.
- Supply is capped at **100 whole shares per network**, including the relay and any unclaimed title. Available quantities can be smaller when shares are reserved or the relay needs to retain inventory.
- **Next rolls** sorts networks by expected gross rent. Each player takes one independent roll at today’s prices. A seven has six ways to occur, a two or twelve has one. The estimates assume full payment and no bail. An unclaimed network shows potential income after purchase. Player positions affect the forecast. Trades, paid rent and market cards change the actual quotes.
- **Portfolio** shows cash, network reserve claims and estimated closing value. The last figure includes eligible stake and venue refunds. **Activity** records fills and missed trades.
- Cash backing a bid and the cash or shares backing an offer are held until it resolves. Each seat can submit eight orders per turn. Each submitted order counts even if the price changes. Automatic passes cost nothing.
- The 3% fee rounds up to the next cent and is shared by owned exchanges. Owning two of three owned exchanges earns two thirds. If nobody owns an exchange the fee goes to the bank. Each side of a negotiated share trade pays its own fee.

## Auctions and the ownership bar

[Live auctions](RULES.md#managing-assets) accept bids from all eligible seats together. Titles open at half the current list price, rounded up to a cent. An IPO uses the issuer’s opening price. A bid reserves your cash, including the IPO buyer fee. A pending buy also reduces your bidding limit. You can still trade with your remaining balance. If a crossing trade makes a bid unaffordable at confirmation, everyone counts that bid as zero. The five-second rule applies to the completed IPO transfer, so its signatures may take a few extra seconds.

The inner bar on each held network shows player shares in seat colors. Light gray represents the relay and dark gray represents the bank’s unclaimed title. A colored dot marks a holding below five shares. Open the property to see exact quantities.

## Network ownership and rent

Each network has 100 shares. The relay starts with 20. The other 80 belong to the first player to buy the title or win its auction. The payment funds the reserve. An IPO is an auction of up to 80 shares the operator already owns. Buying from the relay can take an operator over 80. Hold 81 or more in **each** of the three matching networks before building or unstaking.

Split rent according to all 100 shares at the time of landing. Each player’s dividend goes directly to their wallet. Only the relay’s fraction increases the reserve. A visiting shareholder pays after credit for their own dividend. A shortfall first triggers venue sales, then emergency sales of network shares through the relay. The game uses the smallest lot that can cover the bill on a single network. If no single lot is enough, it sells the lot with the highest net proceeds and repeats. Uncovered rent is reduced proportionally.

For example, if the founder has 40 shares, another player has 10 and the relay holds 50, a full 80-credit rent gives them 32, 8 and 40 respectively. The 10-share player would owe 72 net as the visitor. At closing, only the 50 shares held by players divide the funded reserve. The founder receives 80% of it, the other holder 20%.

## Bull and bear cards

The two market cards appear only in the eleven-card Chance deck. Community keeps its original nine. There is no card purchase. A separate die determines the size of the move by adding four to its face. A four on Bear market takes an index of 100 to 92. A network listed at 200 now costs 184, and a base rent of 80 becomes 73.60. All 27 networks move together. Wallets stay level. The multiplier compounds, so a 10% rise and a subsequent 10% fall leave the index at 99.

The same signed dice contributions supply independently sampled movement dice, market die and Chance index. Rejection sampling maps random bytes to the six or eleven outcomes. The signed roll resolves the entire draw. No trading window opens between card and die.

## Pricing and closing

For a relay holding X shares and a pricing balance R, the balance after a net purchase of q shares is R × (X / (X − q)) to the power ¼, with the exponent applied to the ratio only. A sale uses negative q. Before a title is sold, the list price is included in R for quoting. Only funded credits are available to pay a seller. The engine computes the new reserve in integer cents using fourth powers, rounding toward the relay. Before a title is sold, at least two relay shares remain. Afterward, at least one share must remain both inside and outside the relay.

Closing divides each network’s actual balance and stake refunds pro rata among its outside shares. It never sells those shares through the curve or adds a closing fee. Early exits use the same valuation. The issued game credits can change with the market. The simulation’s pot stays fixed. Signed balances are normalized to a total of 1,000 weight units per seat. The pot, including any bank share, is divided by those weights with deterministic remainder allocation.

## Fair ordering and failure handling

Each peer uses its own monotonic clock to check the five seconds since the preceding confirmed trade for each participating player. A device waits to sign if an IPO award or another device’s approval arrives early. New Market Mode games bind the five-second rule into the opening state. On each repeat fill, every signer confirms a link to that player’s preceding fill. Replay checks the links, signatures and share totals. An exported file alone cannot prove elapsed real time. Solo saves store the remaining wait locally. Older signed games retain their original verification format.

1. **Send** starts settlement. The current actor coordinates a short 100 ms collection interval across the WebRTC connections. An off-turn request contains no trading details. A request overtaken by a normal move can be retried at the same protected price.
2. Each seat, including every automatic pass, commits to its order with a fresh random salt. The signed context binds the table, previous checkpoint, next sequence, seat and rotating priority.
3. All devices sign the same complete list of commitments before opening. Every device checks each signed opening against the approved list. Each peer replays the same calculations, then signs the state. A peer cannot substitute a different order after approval.
4. All fills on a network in that batch use one average price for net demand. Balanced demand crosses at the opening spot. The engine checks every possible subset of orders, preferring the greatest number of complete fills, then the most shares. Ties rotate clockwise from the current turn. The game ignores client timestamps. Network delay can still affect which trades arrive in the same batch.
5. Missing approval after 30 seconds stops an incomplete exchange without a penalty. Once all signatures are available, a reveal obligation exists. Devices retry missing openings every five seconds. A valid signature on a conflicting opening is separately verifiable evidence. An unsigned or damaged packet alone cannot cause an immediate forfeit.
6. After five minutes without a valid reveal, remaining peers calculate a local practice result from the last unanimous checkpoint. Missing seats receive zero. Each device can observe only what reached it. A network partition can leave devices with different local results. A timeout creates no signed proof of absence. The normal game export retains the last agreed state and includes a separately verifiable conflicting opening if one exists.

Open **Signed state** to verify or export the transcript. Solo uses local keys for every seat. Neither a local timeout nor a peer vote can authorize a real transfer in this mode. Wallet escrow and PoWeR Play remain limited to standard rules. A funded version would need a ruleset binding and neutral submission and timeout process for openings.

## Checks

Run from the Coinopoly source folder with Node 22.13 or later. Browser checks use Chrome and Playwright Core. When the module is elsewhere, set PLAYWRIGHT_MODULE to its absolute index.mjs path.

    node --test tests/*.test.mjs
    node tests/market-ui.mjs ../Coinopoly.html
    node tests/market-live.mjs ../Coinopoly.html
    node tests/market-peers.mjs
    node tests/auction-peers.mjs

The browser tests use disposable seats, signed WebRTC connections and simulated balances. No external accounts or tokens are required.
