# Coinopoly

**New game → Market Mode** enables continuous share trading, rent dividends, bull and bear Chance cards and a portfolio showing closing claims. Available for solo, LAN and signed WebRTC practice. See [Market Mode](MARKET.md) for the rules and verification checks.

**Select a network on the board.** Its ownership bar uses each player's color. Raise or lower your order by one share with **Buy +1** and **Sell −1**. Four plus taps and a minus make a purchase of three. Nothing leaves the ticket until you press **Send**, even while another piece moves.

**Bid whenever you like during an auction.** A new high bid gives everyone at least five seconds to respond, up to one minute total. The highest affordable bid wins. [Auction rules](RULES.md#managing-assets) explain the tie order and how to hold a bid.

Every network has a maximum of 100 whole shares. Each player can complete one share trade every five seconds across the board. The trade button counts down automatically. You can still roll, check prices and manage your portfolio during that time.

![Coinopoly’s 40-space board with the light-blue network trio beside Block Reward](appstore/screenshots/screenshot-1.webp)

Build a network, take it public and collect your share of the rent. Coinopoly is a 3D property trading game built with PsiDE’s native Rust service profile. Its 40 spaces include 27 networks in nine color sets, four exchanges and two mining pools. The game draws its city skyline, pieces and dice locally and synthesizes its sound effects. [Third-party credits](THIRD_PARTY.txt) cover the bundled fonts, WebGL library and interface icons.

## Start playing

[Open Coinopoly inside Home](http://home.oply.localhost:4906/@cryptopoly/) on this Mac. Run **Open Coinopoly in Home.command** beside **Coinopoly-Home.zip** to restart the preview. Sign-ins and tokens in this local fixture are disposable. The app stays in a separate Home iframe. Click the four-corners button and choose **Allow once** to fill the window. Select the account button at the top right to leave full screen.

**Solo chat in Home.** Open **Chat**, then address Nova, Atlas or Echo by name. Offer a price for a property or shares. Negotiate in chat, then select **Accept deal** or type **deal** to sign the terms on the card. Enable **Let local AI choose moves** in Game settings to let opponents approach you or each other, negotiate counteroffers, choose auction bids and manage their holdings. In new solo games, opponents can negotiate and trade during any turn, including before the first roll. In Market Mode they also decide whether to buy, sell or hold shares. Each player can post once every three seconds. If you send a binding offer from a property, use **Retract** in Chat to withdraw it before acceptance. See [AI setup](AI.md).

**App identity.** Coinopoly retains service account `@cryptopoly`, storage keys, proof identifiers and payment memos. The local preview uses a fresh ledger and the new named token `cryptopoly.oply`. Archived CPL receipts keep their original labels. Old balances have not been converted.

**Offline play.** Install Home, open Coinopoly once while connected, and check **Offline ready**. Home remembers successful logins and confirmed roles. Resume solo practice or start a local WebRTC game for two to four people. See [offline setup, storage and LAN games](OFFLINE.md).

Select **Roll dice**. The opening table has three computer opponents and 12 rounds. Under **New game → Solo**, choose one to three opponents, one to 32 rounds and a piece. Choose **Lambo, Anon, Doge, Rocket, Whale, Bull or Bear**. Anon wears a porcelain mask. A hooded Satoshi introduces the Chance and Community cards and hosts the game guide. Each seat gets a different piece.

| What you want to do | Control |
| --- | --- |
| Inspect a space | Click or tap it, or open the grid to see all 40 spaces |
| Read all 18 cards | Choose **Browse both decks** in Help, or inspect a Chance or Community space to open its nine cards |
| Orbit the 3D board | Drag with a mouse or one finger |
| Pan | Shift-drag or move two fingers together |
| Zoom | Scroll or pinch |
| Restore the camera | Select **Reset view** or use the angle button to toggle overhead view |
| Roll or end your turn | Press Space |
| Close a panel | Press Escape |

Use **Game settings** to adjust sound and animation speed or enable quick computer turns. Without WebGL 2, the game uses a 2D Canvas board with the same rules.

Each standard seat starts with 1,000 game credits. The ◈ symbols on the board and in **Portfolio** show credits. The token ante sets the size of the settlement pot separately. Both are simulated in the standalone edition. At the end of the last round, the bank buys back all holdings and splits public networks’ proceeds among their shareholders. The highest cash balance wins. An early exit settles signed cash balances as they stand. Sell holdings or release stakes first to include their value.

### Try an IPO on your first turn

1. Choose **New game → Solo**. Under **Starting position**, select **IPO practice · light-blue set built**, then **Start game**. You own BitShares, Hive and EOS with one node each. Their purchase and node costs leave you 595 credits.
2. Select **Start IPO** and choose Hive. For example, offer 25 shares at an opening bid of 27 credits for the whole lot. Select **Open auction**. The computer players decide whether to bid.
3. If the lot sells, you receive the winning bid and keep 75 of the 100 shares. Open **Shares → Hive** to see the split. While you operate the full set in the first round, Hive earns 117 in rent per visit. With 75 shares you receive 88 and the buyer receives 29.
4. Use **Buy shares** to propose a buyback or **Sell shares** to offer another lot. The recipient can accept or decline. A network issues shares only once. If nobody bids at the IPO, it stays private and you can try again on your next turn.

The preset is for solo practice. In a standard game, operate all three networks of one color and build at least one node on each to unlock an IPO. You can auction 1–99% of one eligible network per turn. The issuer operates the network while holding at least one share. If the operator sells out, control passes to the largest remaining holder. Rent and final sale proceeds follow the shares.

### Build nodes and a Validator hub

**Own all three networks of one color outright before building.** Open a network in **Portfolio** and choose **Stake node**. Each of the first four stakes costs half the list price and adds 75% of base rent. A fifth stake at the same cost converts four nodes into a **Validator hub**, adding another 175% of base rent. Selling one share blocks new construction across that color until you own the entire set again. You can still unstake, sell to the bank or trade any individual network you own outright.

**Unstake** returns 80% of the most recent stake. On Hive, each stake costs 45 credits and releases 36. Existing stakes transfer with ownership. The bank reserves the full principal until release. If you run short on a payment, only assets you own outright can be sold automatically. These decisions use game credits and never request a wallet transfer.

## Prices and market caps

**Market caps** ranks the 27 selected networks by their recorded USD market cap. Bitcoin ranks first. Each provider’s worldwide rank includes assets outside the game. CoinGecko and CoinPaprika track different sets of assets.

**Board position sets the price.** Starting with BitShares at 80 credits and 32 base rent, each successive network costs 10 more and charges 4 more in base rent. The light-blue trio of BitShares, Hive and EOS opens the board. Peercoin, Namecoin and Litecoin form the violet trio of early networks. Ethereum, Bitcoin Cash and Bitcoin close the board in gold. These three trios have fixed positions. The remaining networks run from smaller to larger market caps. Bitcoin Cash, for example, ranks 13th by market cap but occupies the second most expensive space.

Operating all three networks of a color doubles base rent. The featured color rotates each round and adds another 50% of base rent. See [all nine sets and their prices](RULES.md#price-rent-and-risk).

### Snapshot sources

[The board snapshot](src/market.js) is fixed at December 25, 2026. No live prices enter the game. Peers check the board, decks, groups and fees before accepting a match. Each change to these definitions creates a different version for replay.

- [CoinGecko markets](https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false) supplied the USD market caps and worldwide ranks for every network except Namecoin.
- The [BitShares, Hive and EOS quotes](https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitshares,hive,eos,vaulta&order=market_cap_desc&per_page=250&page=1&sparkline=false) were retrieved on December 25. BitShares’ last reported update was December 23. EOS uses the market cap of Vaulta (A) after the [network’s token change](https://vaulta.gitbook.io/vaulta-guides/user-guides/support/faqs/vaulta). The calculation excludes the legacy EOS token.
- [CoinGecko’s Peercoin data](https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=namecoin,peercoin&order=market_cap_desc&per_page=250&page=1&sparkline=false) recorded $8,440,107 and worldwide rank 1,157 at 20:43:51 UTC.
- [CoinPaprika’s Namecoin data](https://api.coinpaprika.com/v1/tickers/nmc-namecoin) recorded $10,407,594 and worldwide rank 3,116 at 20:40:05 UTC.

### Other spaces

Mt. Gox, Kraken, Bullish and Coinbase collect fees according to how many exchanges their owner operates. Foundry USA and AntPool collect a multiple of the dice total. These [exchanges](https://www.coingecko.com/en/exchanges) and [mining pools](https://hashrateindex.com/hashrate/pools) are separate from the color sets. Their in-game prices and fees are fictional.

Pass or land on **Block Reward** to mine a block worth up to 45 credits from the bank surplus. **The Moon** is a safe stop opposite Block Reward. **SEC** sends you to **Validator Jail**. Pay 25 to leave or roll an even total to move.

The two **Chance** spaces (4 and 36) share one nine-card deck. **Community** (14) has its own nine cards. Draw **Rocket to the Moon** and fly directly to The Moon without another Block Reward. **Block Found** pays up to 50 credits, with the other players covering any bank shortfall from their cash. [See both decks and the history behind all 18 cards](HISTORY.md).

## Play with two to four people

Use the local sandbox on this Mac. Its root page previews the [App Store listing](appstore/listing.md). Open one tab per player using the account buttons. Alice can invite `bob, carol, door` together. The two-view PsiDE editor can also run a pair of accounts side by side. Separate peer connections carry the conversation and signed moves. No one needs to share an invite code for a named game.

- **Free practice** is the default. Choose any simulated currency label. No payment, mining or ranking change occurs.
- **Ranked OPLY · PoWeR Play** appears on supported networks. Each player opts in separately after WebRTC verification. All players mine every signed roll at the same time, even during other players’ turns. Up to six CPU workers per player adapt to device speed and load. The dice never wait for a proof. Open **PoWeR Play** to see progress by player. Pause and resume beside the chat, or open **Exit** to stop and forfeit rewards. Everyone must finish the full schedule and sign the result. Keep the tabs open until each player claims. There is no ante.
- **PsiDE test wallet** uses existing balances. Each test account can play with test PSI. Alice and Bob also have CHIPS. Pick other eligible tokens by number. The wallet approves the exact amount separately. A game using previously earned OPLY redistributes that pot without issuing new tokens.

### OPLY and ranks

**Get OPLY** by opening **OPLY ranks → Mint 1,000 OPLY free**. Repeat as often as you like, including before your first game. Each request delivers 1,000.00 OPLY to your account’s inbox. Choose **Collect** to accept the token and move it into your wallet. Use **Send OPLY** for a gift. Transfers to `@ex` are blocked by the issuer. Neither minting nor transferring requires PoWeR Play.

**Play for rank** with **New game → Invite → Ranked OPLY · PoWeR Play**. A completed, verified game splits 1,000.00 OPLY per player in proportion to final cash. Each player’s score changes by their share minus 1,000.00. The service records all results together before anyone claims. A 1,200.00 payout adds 200.00 to that player’s score. An 800.00 payout subtracts 200.00 from theirs. A tie can add zero and still counts as a completed game.

**OPLY ranks** lists cumulative net winnings and completed game counts. Minting, gifts, collections, wallet-funded games, practice, solo, LAN, failed proofs and early exits do not change the standings. Each extra account needs its own roll proofs. Multiple accounts can still share one computer, and colluding players can sign false results. See [issuance, ranking and transfer rules](ESCROW.md#free-games-and-oply).

The local ledger checks real work over simulated PoWeR Play rounds. It cannot pay real PSI. A separately configured network requires a compatible PoWeR Play service and a funded PSI round. Every qualifying submission credits the authenticated miner’s own account. Winning, losing or leaving a match cannot reassign the credit. Open **Signed state → How mining works** or tap **PoWeR Play** at an enrolled table to inspect your work. See [what the work establishes](MINING.md). See [the opt-in build procedure](ESCROW.md#optional-native-power-play-integration).

![Two players at a private WebRTC table](appstore/screenshots/screenshot-5.webp)


### Try a private table with two accounts

1. In the updated PsiDE editor, open the source folder and **Build**. With **@alice** selected, choose **Reset → Reset + CHIPS** if you want a second token for this test. Reset discards the previous test ledger. Then choose **Peer → @bob**. The two Home views share the new ledger. On the development Mac, the separate **Open Coinopoly Sandbox.command** launcher opens two tabs with the same test asset choices.
2. In Alice's view, choose **Invite**. Type `bob` or use **Contacts**. Pick a piece, rounds and **PsiDE test wallet**. Choose a token, check its ID and issuer and enter the amount for each player. Try **2.50 CHIPS** per seat. The total pot is 5.00 CHIPS. You can choose **Free practice** instead and label a simulated stake without a payment.
3. Choose **Send invitation**. Bob has 90 seconds to accept. Choose a piece and **Join room**. A connection check verifies the signed table terms and the two browsers' WebRTC certificates. The host has first choice of piece. Check both assignments in the room.
4. Type in **Table chat** or choose **Join voice**. Voice is optional. Each player grants microphone permission separately. In a deployed Home dock the account must first allow Coinopoly under **May use the camera and microphone**. Coinopoly requests audio only. **Mute** pauses outgoing sound, the speaker icon silences the other player and the red phone leaves voice. **Add contact** suggests the authenticated opponent to Contacts for review. Preview contacts last for this test session only.
5. Check the names, token, amount, pot and round count. Choose **Ready up** on each side, then **Approve test ante** separately. The invitation and ready check never spend a token. To change the terms, leave and propose another table. When both players fund the table, both sign the opening position. **Chat** stays available beside the board.
6. Keep the tabs open. Private session keys disappear on reload. Choose **Signed state → Export proof** for a signed record. Messages and audio stay out of it. Choose **Exit** to propose an agreed close or open a dispute.

The named flow uses the same `dock.peer` API as Chat. See [account introductions](INVITATIONS.md), [waiting-room design](WAITING-ROOM.md) and [wallet and contact permissions](ESCROW.md). The installed preview simulates provider routing with disposable accounts. The live Contacts app and live provider are outside this local test.

### Play on a local network

Choose **New game → Play on the local network**. Offline, choose **Host LAN** or **Join LAN** under **New game**. Each seat exchanges one invitation and one answer file with the host. WebRTC then connects every pair. All devices sign the game, and text chat stays at the table. The nickname is unverified and cannot be added to Contacts. This mode has no transactions or earnings.

The separate **Host code** and **Join code** options in connected Home are for two-party CP1 invitations. They use a different format. Compare the full table ID, terms and pieces before starting any game. Firewalls can block a direct route.

### Exit and verify a game

For an agreed close, all players sign the exit. In a wallet match, choose **Submit signed exit** to settle immediately. During a dispute, submit or acknowledge the latest proof within five minutes to keep your share. A newer signed proof restarts the timer. An acknowledgment alone leaves the deadline unchanged. Anyone can finalize after the deadline. Eligible players can then claim their allocations. The entire pot, including the bank’s share and forfeited antes, is divided in proportion to eligible cash balances. If all eligible balances are zero, the split is equal. Practice uses local clocks and moves no tokens.

Use **Signed state → Verify saved proof** for a current match. The separate **Verify Coinopoly.html** viewer also supports the earlier 36-space, 40-space staking and 40-space IPO editions. Open the viewer and choose an exported JSON proof. Replay checks the signed history and balances. It cannot establish whether a newer checkpoint exists or funds were transferred. Keep all players on the same version during a match. Wallet recovery uses the current rules only. See [the protocol guide](PROTOCOL.md) for details.

## Use the PsiDE project

The source folder is ready for PsiDE's **Open folder**, **Build** and **Test UI** commands. Use an SDK supporting the native `service-v1` profile. The release ZIP includes the source under `source/`, compiled service, Home client, query service and site. Run **Verify** in PsiDE to rebuild it. A byte match establishes reproducibility only.

For a wallet exercise, use **Open Coinopoly Sandbox.command** beside **Coinopoly-PsiDE.zip** on the development Mac. It opens Alice and Bob on one disposable ledger. Select **PsiDE test wallet** in both tables. Approve each test transfer separately. Keep the launcher running until both players claim. Use **New game → Recover test escrow** after a reload. Recovery lets you settle from the latest backup or submit newer evidence. It cannot resume play.

**No live deployment is included.** The service, client and UI pin the supplied release to the local fixture. The browser checks use both disposable PSI and custom CHIPS. The source also accepts eligible numeric token IDs, in minimum units, subject to the asset checks in the contract. The separate network-target build tool accepts a chain ID supplied by the developer. It writes a new project without publishing, signing or funding it. See [ESCROW.md](ESCROW.md) for the commands, network restrictions and review still needed. Do not rely on the demo for custody of real assets.

## Source map

| Location | Role |
| --- | --- |
| [RULES.md](RULES.md), `src/engine.js` | Game rules, operator bitsets, share allocation and local bot policy |
| [HISTORY.md](HISTORY.md), `src/events.js`, `src/market.js` | Card effects, historical sources and the fixed board snapshot |
| `src/board.js`, `src/city.js`, `src/art.js`, `src/pieces.js`, `src/fallback.js`, `src/audio.js` | 3D board and camera, city, dice, pieces, Canvas fallback and sound |
| [INVITATIONS.md](INVITATIONS.md), `src/invitations.js`, `src/mesh.js`, `ui/message-schema`, `src/rooms.js`, `src/social.js` | Account invitations, waiting room, private text and audio |
| [PROTOCOL.md](PROTOCOL.md), `src/protocol.js`, `src/table.js`, `src/power.js`, `src/receipts.js` | Peer sessions, dice, signatures, verification, recovery |
| `src/main.js`, `src/style.css`, `ui/` | Browser controls and Home wallet binding |
| [ESCROW.md](ESCROW.md), `services/`, `shared/`, `client/` | Wallet approval, token escrow and settlement |
| [AI.md](AI.md), `src/strategy.js`, `src/ai-client.js`, `tools/ai-service.mjs` | Optional capability-based AI host and client |
| `tests/` | Engine, dice, AI, wallet, UI, WebRTC and dispute tests |

## Rebuild the legacy developer test page

Use current Node.js and esbuild 0.28.2 in a separate tools directory. The script creates a new file and refuses to overwrite an existing file. The standalone entry omits the Home wallet bridge.

```sh
node --test tests/*.test.mjs
npm install --prefix ../build-tools esbuild@0.28.2
ESBUILD_MODULE="$PWD/../build-tools/node_modules/esbuild/lib/main.js" \
  node tools/standalone.mjs ../Coinopoly-rebuilt.html
```

The standalone edition embeds its fonts, graphics code and WebGL dependency. Keep third-party licenses with redistributed copies. For the full PsiDE build and browser tests, follow the linked guides. The standard PsiDE editor test uses `tests/home.json`. The supplied `tests/pside-home.mjs` also invokes those checks directly in Chrome and verifies the compiled plugin's identity.

With Playwright Core and Chrome available, run `node tests/pieces-ui.mjs ../Coinopoly.html` from this folder. It checks piece selection, node and hub controls, IPOs, share trading and signed history in WebGL and Canvas. You can point `PLAYWRIGHT_MODULE` at the absolute path to Playwright Core’s `index.mjs`.
