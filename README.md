# Cryptopoly

![The 40-space board with the light-blue trio and four game pieces](appstore/screenshots/board.png)

Cryptopoly is a property trading game built with PsiDE's native Rust service profile. The track has 27 networks in nine color sets, four exchanges, two mining pools, eight Signal events, four playing pieces and a rotating rent bonus. The skyline, board textures, pawn models, dice and short synthesized sound effects are generated locally. The bundled fonts, WebGL library and interface icons are credited in [THIRD_PARTY.txt](THIRD_PARTY.txt).

## Start playing

Open the source in PsiDE, build it and choose **Test UI**. You can also build the standalone HTML edition below. No installation, API key, wallet or network connection is needed for solo practice. Press **Roll dice**. Tap a space for the price, rent and group. Use **Portfolio** to stake, sell, mortgage, redeem or offer properties to another seat. Space rolls or ends your turn. Escape closes a panel.

**New game** lets you choose a Lambo, Pizza, Doge or Rocket. Each seat uses a distinct model. If both people pick the same piece, the host keeps it and the other player gets the first free piece. Check both assignments before accepting. In a solo game, choose one to three computer opponents. The last player left wins. Choose an idle timeout or turn it off. A direct trade can include credits, properties and IPO shares. Ask the table to hear offers from all players in order. Under **Game settings** you can accelerate the bots, mute the effects or disable motion. In a narrow window the plus button opens **New game** and the grid gives you a larger list of every space.

Choose **New game → Solo → Choose your rivals** for Bytemaster, Vitalik, CZ, Toly, coblee and Satoshi. Character profiles include dated milestones, a short bio and sources. Tap a portrait to read one while playing. In **Chat**, address a rival by name or let the table take turns replying. The portraits and dialogue are fictional portrayals. They imply no endorsement. All six characters work offline.

Your opening roll decides who moves first. Tied players roll again for their places. During play, doubles earn another turn and the third consecutive double sends you straight to Validator Jail. [The rules](RULES.md) explain the small Signal card adjustment for early and late turns.

In Home, use **New game → Solo → Strategy → AI via Home** to choose a different model or the built-in strategy for each practice opponent. Choose **Watch AI vs AI** to give every seat to a computer. Step one action at a time or run one round. The default stays offline. Read [AI.md](AI.md) for setup, data sharing and the permission tests.

Each player receives 1,000 game credits. The Ψ marks on the board and sidebar denote game credits. The ante is a separate token amount that determines the size of the pot. In the standalone version both are simulated. The last surviving player wins. An early agreement settles cash as it stands, so sell first if you want the resale value included.

### Staking

Choose **Staking** immediately after buying a network, or open it in **Portfolio**. Each gold coin is one stake. You can place two. A stake costs half the network’s list price in game credits and adds 75% of its base rent. Hive costs 90, so each stake locks 45 credits and adds 27 in rent per visit. Unstaking gives back 36. The full stake stays in reserve until you unstake or sell. A transfer includes any stakes. A mortgage suspends both rent and stake changes. Staking applies only to networks. It never moves money in the wallet.

## How the board is ranked

**Market caps** opens the ranking. Choose any network for its set, board rank, worldwide rank, market cap, price and current rent. Clockwise from Genesis, the selected networks go from BitShares (#27) to Bitcoin (#1). Prices rise by 10 credits and base rent by 4 per rank. Each set consists of three consecutive properties. Holding all three active networks doubles base rent. See [the nine sets and the complete rules](RULES.md).

[The snapshot](src/market.js) records USD capitalization and worldwide ranking from [CoinGecko](https://www.coingecko.com/en) on December 25, 2026, using [the markets endpoint](https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false). Board rank is relative to the 27 selected networks. Worldwide rank includes assets outside the game. The game makes no pricing requests. Both peers check the board, group definitions and fee schedules before accepting a match. Changing them creates a different game version for replay.

The three light-blue spaces immediately after Genesis are BitShares (80), Hive (90) and EOS (100). The [additional CoinGecko quotes](https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitshares,hive,eos,vaulta&order=market_cap_desc&per_page=250&page=1&sparkline=false) were fetched on December 25. BitShares’ latest reported value in that response was dated December 23. The board keeps the EOS name and uses Vaulta (A) for market cap since the [network changed its native token](https://vaulta.gitbook.io/vaulta-guides/user-guides/support/faqs/vaulta). No legacy EOS token capitalization is added.

Coinbase, Kraken, OKX and Binance collect fees according to how many exchanges their owner operates. Foundry USA and AntPool collect a multiple of the dice total. These [exchanges](https://www.coingecko.com/en/exchanges) and [mining pools](https://hashrateindex.com/hashrate/pools) are separate from the color sets. Their in-game prices and fees are fictional.

## Play with another person

Start with two browsers on the same network. WebRTC uses an ordered data channel, with manual signaling and no third-party servers configured by default. Some networks will require a separately configured ICE server or relay. No camera or microphone is used.

1. Choose **New game → Host** and create a private invitation. Copy the code to your opponent.
2. The second player chooses **New game → Join**, pastes the code and sends the resulting answer back to the host.
3. The host pastes the answer and selects **Check connection**. Compare the table ID, ante, token, accounts and rounds. The game exchanges signed challenges before it enables acceptance. Both players accept separately.
4. Select **Signed state** to replay and verify the game or save a JSON proof. Each move requires every seat's signature. Both players contribute a fresh reveal for each roll. The matching 3D dice animate after verification.
5. Choose **Exit**. Agree together to close now or use a dispute if your opponent has gone offline. Keep the tab open while playing. Private session keys do not survive a reload.

An eligible player's allocation is their share of all eligible cash balances times the full pot. The pot includes any value in the bank and any forfeited stake. During a dispute you must submit or acknowledge the latest proof within five minutes to qualify. A newer signed proof restarts the timer. A response alone does not. After the deadline anyone can finalize, then each eligible player claims their allocation. In practice, each browser simulates its own clock and no token is transferred.

## Use the PsiDE project

The source folder is ready for PsiDE's **Open folder**, **Build** and **Test UI** commands. Use an SDK supporting the native `service-v1` profile. The release ZIP includes the source under `source/`, compiled service, Home client, query service and site. Run **Verify** in PsiDE to rebuild it. A byte match establishes reproducibility only.

To build and verify from this source folder with Node.js 22.13 or newer, set `CLPSI_PSIDE_SDK` to the prepared SDK directory containing `pside.mjs` and `sdk/`. Use a new output folder outside the project.

```sh
sdk="$CLPSI_PSIDE_SDK"
node "$sdk/pside.mjs" build . --out ../Cryptopoly-build --release
node "$sdk/pside.mjs" verify ../Cryptopoly-build
node --test tests/*.test.mjs
```

For a wallet exercise, run `node tools/sandbox.mjs "$sdk" ../Cryptopoly-build`. Open the printed Alice and Bob addresses on one disposable ledger. Select **PsiDE test wallet** in both tables. Approve each test transfer separately. Keep the launcher running until both players claim. Use **New game → Recover test escrow** after a reload. Recovery lets you settle from the latest backup or submit newer evidence. It cannot resume play.

**No live deployment is included.** The service, client and UI pin the supplied release to the local fixture. The browser test uses disposable PSI. A separate service test exercises a custom token. The source also accepts eligible numeric token IDs, in minimum units, subject to the asset checks in the contract. The separate network-target build tool accepts a chain ID supplied by the developer. It writes a new project without publishing, signing or funding it. See [ESCROW.md](ESCROW.md) for the commands, network restrictions and review still needed. Do not rely on the demo for custody of real assets.

## Source map

| Location | Role |
| --- | --- |
| [RULES.md](RULES.md), `src/engine.js` | Deterministic transitions, property bitsets and local bot policy |
| `src/board.js`, `src/art.js`, `src/pieces.js`, `src/fallback.js`, `src/audio.js` | 3D board and dice, vector textures, projected Canvas fallback and sound |
| [PROTOCOL.md](PROTOCOL.md), `src/protocol.js`, `src/receipts.js` | Peer sessions, dice, signatures, verification, recovery |
| `src/main.js`, `src/style.css`, `ui/` | Browser controls and Home wallet binding |
| [ESCROW.md](ESCROW.md), `services/`, `shared/`, `client/` | Wallet approval, token escrow and settlement |
| [AI.md](AI.md), `src/home-ai.js`, `client/ai.rs` | Home AI permissions and solo strategy |
| `tests/` | Engine, dice, AI, wallet, UI, WebRTC and dispute tests |

## Rebuild the standalone edition

Use current Node.js and esbuild 0.28.2 in a separate tools directory. The script creates a new file and refuses to overwrite an existing file. The standalone entry omits the Home wallet bridge.

```sh
node --test tests/*.test.mjs
npm install --prefix ../build-tools esbuild@0.28.2
ESBUILD_MODULE="$PWD/../build-tools/node_modules/esbuild/lib/main.js" \
  node tools/standalone.mjs ../Cryptopoly-rebuilt.html
```

The standalone edition embeds its fonts, graphics code and WebGL dependency. Keep third-party licenses with redistributed copies. For the full PsiDE build and browser tests, follow the linked guides. The standard PsiDE editor test uses `tests/home.json`. The supplied `tests/pside-home.mjs` also invokes those checks directly in Chrome and verifies the compiled plugin's identity.


With Playwright Core and Chrome available, run `node tests/pieces-ui.mjs ../Cryptopoly.html` from this folder to check the models, staking controls and signed history on both WebGL and Canvas. You can point `PLAYWRIGHT_MODULE` at the absolute path to Playwright Core's `index.mjs`.

The supplied **Verify Cryptopoly.html** supports exported transcripts from this board and the earlier 36-space edition. Keep everyone on a single version for a given match. In-game play and wallet recovery use the current rules only.
