# Coinopoly

[Play Coinopoly in Home](http://home.alice.localhost:4920/@oply/) on this Mac. For a wallet-free game, open **Coinopoly.html**. The local Home preview uses disposable users and test tokens. A separate build targets the local tix31 chain. Keep real assets and account credentials out of the preview.

Coinopoly puts 22 networks in eight color sets around a 40-space circuit. Its four exchanges sit at the midpoints of the sides, connected by a cyan line. A network’s outer stripe identifies its set. The inner bar shows who owns its 100 shares. Gray marks the trading pool.

## Start playing

1. Pick a piece and one to three opponents, then choose **Play solo**. Set your rivals, strategy and game length. Select **Start game** to begin. In Home and installed offline play, **Resume solo game** continues your last signed position. **Shares practice** opens with stakes in BitShares, Hive and EOS so you can try trading immediately.
2. Roll for turn order, then roll to move. High total starts. Doubles earn an extra turn. Three in a row send you to Cold Storage. The roll and end-turn controls each have a seven-second clock. Open a panel to pause it.
3. Buy a network or let the table bid. The winner gets 80 shares. The other 20 go into its pool with one quarter of the price paid. Use **Portfolio** to inspect your holdings or invest in another network. Trade pool shares at any time, even while somebody else rolls. Each Buy adds one share, each Sell subtracts one and **Send** confirms your quoted trade. Each person and computer has an independent five-second wait between trades across all networks. You can also enter a quantity.
4. Own at least 80 shares of each network in a complete, unmortgaged set to build. The fifth stake creates a Validator hub. Need cash? Sell shares to the pool or auction a lot in an ICO. Check [all prices, rent and trade rules](RULES.md).
5. In fixed rounds, finish with the most cash after the bank buys back holdings. In elimination, be the last player standing. Ranked play uses a fixed order and a fixed roll schedule.

## Play together

Run **Open Coinopoly in Home.command** beside **Coinopoly-Home.zip** to start the local preview. Open a different window for each seat. Anyone who can use this Mac’s preview can act as a test user. Stopping the ledger discards its balances and results.

| Local account | Open a seat |
| --- | --- |
| @alice | [Alice in Home](http://home.alice.localhost:4920/@oply/) |
| @bob | [Bob in Home](http://home.bob.localhost:4920/@oply/) |
| @carol | [Carol in Home](http://home.carol.localhost:4920/@oply/) |
| @door | [Door in Home](http://home.door.localhost:4920/@oply/) |

- **Private game.** Choose **New game → Invite** and enter one to three accounts. Each pair connects over WebRTC. Review the roster and terms in the [waiting room](WAITING-ROOM.md). Ready up, then approve practice, ranked work or the private table’s ante separately. Voice requires microphone permission.
- **Public games.** Where Lobby is connected, request a seat using an [invitation or short code](INVITATIONS.md). Public listings and posts leave a ledger record. A publicly funded game takes deposits before pairing. If the roster fails to activate within five minutes of filling, each depositor can recover their own payment.
- **Funded settlement.** A private table checks connections before requesting deposits. A cooperative exit splits the pot by signed cash balances. Early exit does not liquidate property. If a dispute starts, confirm the exact claim or submit newer unanimous evidence before its five-minute deadline. Each newer checkpoint clears every earlier confirmation. Missing the current deadline forfeits your share. See [Wallet, disputes and refunds](ESCROW.md).
- **Offline play.** Open the installed Home game online once and wait for **Offline ready**. Resume solo or use [LAN practice](OFFLINE.md) for two to four nearby devices. Local URLs above work only on the preview computer.

## OPLY play rules

Review [the OPLY rules](services/terms/oply.txt) before using the token. Open **OPLY ranks → Play rules** to read them again. Confirm the rules and approve acceptance in Wallet before requesting your first 1,000.00 OPLY. Receiving a pending gift does not count as acceptance. Practice is free and needs no tokens. Never sell tokens, trade them for anything, make side bets or offer prizes of value.

## Ranked OPLY

**Ranked OPLY · PoWeR Play** is free to enter. Two to four distinct accounts agree to a fixed number of rounds and opt in after WebRTC verification. Seat order is fixed. There are no opening rolls or bonus turns. Each seat independently searches for a proof on every signed roll, including the other players’ rolls. The game can continue while proofs are pending.

Only complete games with a verified proof schedule and every signature count. The ledger divides 1,000.00 OPLY per seat in proportion to closing credits. Your score changes by your allocation minus 1,000.00. For example, a two-player finish of 1,200 and 800 adds +200 and −200 to the respective scores. The public leaderboard shows cumulative net and completed games. Claiming your allocation later does not change your score.

Open **OPLY ranks**. Review **Play rules** and accept in Wallet before you mint 1,000.00 test OPLY into your own inbox whenever you like. Collect into Wallet or send from Wallet to another player. Transfers to @ex are blocked. Minting, gifts, practice, solo, funded tables and unfinished games have no effect on rank.

A search can use up to six workers. CPU load can increase heat and battery use. Pause or stop at any time. Missing work or signatures prevent the entire table from scoring. The local preview uses simulated rounds and pays no real PSI. Read [how mining works](MINING.md) and [what the signatures establish](PROTOCOL.md).

## Chat and computer players

Type `/help` in chat to see commands. Built-in and tournament opponents run locally. A compatible Home can offer optional model sharing, banter and text review with separate permissions. Voice is unfiltered. See [model data and integration](AI.md) and [terms and chat safety](appstore/terms.md).

### Snapshot sources

[The board snapshot](src/market.js) is fixed at December 25, 2026. No live prices enter the game. Peers check the board, decks, groups and fees before accepting a match. Each change to these definitions creates a different version for replay.

- [CoinGecko markets](https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false) supplied the USD market caps and worldwide ranks for the 22 networks.
- The [BitShares, Hive and EOS quotes](https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitshares,hive,eos,vaulta&order=market_cap_desc&per_page=250&page=1&sparkline=false) were retrieved on December 25. BitShares’ last reported update was December 23. EOS uses the market cap of Vaulta (A) after the [network’s token change](https://vaulta.gitbook.io/vaulta-guides/user-guides/support/faqs/vaulta). The calculation excludes the legacy EOS token.
- [CoinGecko’s Peercoin data](https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=namecoin,peercoin&order=market_cap_desc&per_page=250&page=1&sparkline=false) recorded $8,440,107 and worldwide rank 1,157 at 20:43:51 UTC.

## Existing games

Start this package on an empty test ledger. The public lobby and paid seats use table IDs 5–8. OPLY scores and work use IDs 9 and 10. An older standalone installation used IDs 5 and 6 for different records. Do not upgrade a populated instance without checking the table layout, settling its open games and migrating the records. Keep old evidence with its originating verifier. New tables use only the circuit defined by `CIRCUIT`. Incompatible solo saves are left untouched until you start a new game.

## Project guide

Coinopoly runs as `@oply` with queries at `@oply+1`. The token issued by `@oply` is named `oply` and displayed as OPLY. An earlier deployment used a different issuer. That token, balances, game records and browser saves remain separate. Signed proof formats retain their original verification domains. `src/engine.js` implements the rules, `src/protocol.js` and `src/table.js` coordinate play, and `services/`, `shared/` and `client/` provide the PsiDE service and wallet integration. See [the event decks and historical sources](HISTORY.md) and [the listing](appstore/listing.md).
