# Coinopoly

A free 3D property game for 1–4 players on Psibase. Buy blockchains, collect rent from a rival’s properties, raise cash with an ICO and negotiate over WebRTC. [Read the rules](RULES.md) or [see the App Store listing](appstore/listing.md).

## Run this checkout’s tests

Open the `gofractally/coinopoly` checkout in PsiDE and choose **Tests** → **Run all**. From the same folder, run `psidk test .` or list cases with `psidk test . --list`. Both runners use [tests/suite.json](tests/suite.json) and the sources in this checkout. No deployment is required.

The suite covers trading, network binding, protocol replay, incremental saves and AI. The worker mining and full Chrome storage reload checks still use their separate runners.

To check the real IndexedDB implementation, run `node tests/solo-storage-browser.mjs` with Node 22+, Playwright Core and its WebKit and Chromium browsers. It starts a disposable loopback server and uses fresh profiles to exercise migration, interrupted writes, signed recovery, stale tabs and cleanup. See [Offline play](OFFLINE.md) for how saves are stored.

## Build with PsiDE

The repository root is a complete PsiDE project. Open the folder containing `app.toml` in PsiDE or use its GitHub importer with `gofractally/coinopoly`. Choose the matching SDK for this branch and build the project. The game, services, icons, sound code, interface definitions, tests and play rules live here. No parent Psibase source checkout, signing keys or external AI service is needed to build.

For a command-line build, use the native `psidk` from the PsiSDK installation whose `ide/sdk/cargo.lock` matches `pside.lock`. Build and verify from an unmodified checkout. No chain, source edits, network ID or signing credentials are required.

```sh
export PSIDK_HOME=/path/to/installed/PsiSDK
export PATH="$PSIDK_HOME:$PATH"
psidk build . --release --out ../coinopoly-build --zip ../Coinopoly.zip
psidk verify ../Coinopoly.zip
psidk test .
```

### Check the target providers

The public lobby uses Chat’s `postAppRoom`. Signed messages use Contacts’ `verifyApp`. The release SDK interface snapshot predates these actions and the change to 32-byte claim verifiers. Use schemas from the actual target network. `transact.getTransaction` and `verify-r1.verifySys` must both use the full stored-code hash in each claim. Coinopoly reads the verifier from the installed R1 code row, enforces a successful one-byte result, and projects only the chain ID and time from the native status row.

For an offline check, put each compiled service schema in a directory as `chat.json`, `contacts.json`, `tokens.json`, `transact.json` and `verify-r1.json`. The helper also accepts the `NAME/interfaces/NAME/service.schema.json` layout of built account folders. Missing or different interfaces fail the check.

```sh
python3 tools/build.py --providers ../target-schemas --check-only
```

To do the same check and then produce a verified archive in one step, replace `--check-only` with `--out ../checked-coinopoly`. The helper uses Python 3.9+ and calls native `psidk` for all compilation and verification. Compare the installed interfaces against the intended network before enabling transactions.

### Service tests

With Node.js 22.13+ and a local installation of the same SDK, exercise the active ledger binding, isolation from foreign payment requests, room policy and compiled settlement code.

```sh
export PSIDE_SDK="$PSIDK_HOME/ide"
node tests/network-portability.mjs "$PSIDE_SDK" ../coinopoly-build
node tests/lobby-policy-chain.mjs "$PSIDE_SDK" ../coinopoly-build
```

The end-to-end settlement test requires a freshly booted, disposable local psinet with auth-any test accounts, an installed Coinopoly and the matching psibase CLI. It checks the chain ID before creating accounts or issuing a token. It funds two seats, verifies rollback of incorrect transfers, checks both R1 calls in the trace and collects the resulting balances. The test makes persistent records on that test ledger.

```sh
PSINET_HOST=playtest.localhost node tests/playground-settlement.mjs "$PSIDE_SDK" \
  "$PSIBASE" "$SOCKET" "$EXPECTED_CHAIN_ID" --disposable
```

The additional live event integration scripts (`lobby-chain.mjs`, `ante-chain.mjs` and `escrow.mjs`) require an SDK simulator that passes block time as the third parameter of the host's four-argument `events` callback. Older simulators report an error after the first successful submission on a subscribed stream.

The default release disables synthetic work. Use a separate output tree to exercise test-only PoWeR Play receipts. The simulator bundled with this SDK omits native checker code rows and still has account-based claims. Its lab build uses the matching SDK checker while the release always requires the native stored-code verifier. Never deploy the lab build.

```sh
node tools/power-mode.mjs --disposable-lab --out ../coinopoly-lab
cd ../coinopoly-lab
psidk build . --release --out ../coinopoly-lab-build
node tests/table-chat-receipt.mjs "$PSIDE_SDK" ../coinopoly-lab-build
node tests/cpl.mjs "$PSIDE_SDK" ../coinopoly-lab-build
node tests/token.mjs "$PSIDE_SDK" ../coinopoly-lab-build
node tools/sandbox.mjs "$PSIDE_SDK" ../coinopoly-lab-build 4873
```

Open the [local store](http://127.0.0.1:4873/) while the sandbox is running. Use its player links for multiplayer or [play solo](http://127.0.0.1:4873/play/). Stopping the sandbox discards its test ledger.

The command-line tests use a disposable VM. For browser tests install Playwright Core separately, set `PLAYWRIGHT_MODULE` to its absolute `index.mjs` path and install Chrome. Run `node tests/protocol-mesh.mjs "$PSIDE_SDK"` for two to four browser peers. Keep dependencies, build outputs, local configurations and credentials outside the checkout.

The same default bundle runs on compatible networks. Home supplies the chain ID at runtime. The client and service enforce that ID on signed game terms. Use the disposable lab variant only in the test VM. See [deployment and escrow](ESCROW.md), [network work](MINING.md) and [offline builds](OFFLINE.md) before targeting another network. This development project is for play with valueless test tokens only.

## Start playing

1. Pick a piece and one to three opponents, then choose **Play solo**. Set your rivals, strategy and game length. Select **Start game** to begin. In Home and installed offline play, **Resume solo game** continues your last signed position. **Shares practice** opens with stakes in BitShares, Hive and EOS so you can try trading immediately.
2. Roll for turn order, then roll to move. High total starts. After doubles, finish managing your properties and tap **Roll again** to take your extra turn. Three in a row send you to Cold Storage. The roll and end-turn controls each have a seven-second clock. Open a panel to pause it.
3. Buy a network or let the table bid. The winner gets 80 shares. The other 20 go into its pool with one quarter of the price paid. Use **Portfolio** to inspect your holdings or invest in another network. Trade pool shares at any time, even while somebody else rolls. Each Buy adds one share, each Sell subtracts one and **Send** confirms your quoted trade. Each person and computer has an independent five-second wait between trades across all networks. You can also enter a quantity.
4. Own at least 80 shares of each network in a complete, unmortgaged set to build. The fifth stake creates a Validator hub. Need cash? Sell shares to the pool or auction a lot in an ICO. Check [all prices, rent and trade rules](RULES.md).
5. In fixed rounds, finish with the most cash after the bank buys back holdings. In elimination, be the last player standing. Ranked play uses a fixed order and a fixed roll schedule.

## Play together

For a game in PsiDE, launch its Home previews with separate test accounts. For a local browser game, open a separate window per player using the sandbox links printed above.

- **Private game.** Choose **New game → Invite** and enter one to three accounts. Each pair connects over WebRTC. Review the roster and terms in the [waiting room](WAITING-ROOM.md). Ready up, then choose practice, a free OPLY game, optional ranked work or a separate deposit for a funded table. Voice requires microphone permission.
- **Public games.** Where Lobby is connected, request a seat using an [invitation or short code](INVITATIONS.md). Public listings and posts leave a ledger record. A publicly funded game takes deposits before pairing. If the roster fails to activate within five minutes of filling, each depositor can recover their own payment.
- **Funded settlement.** A private table checks connections before requesting deposits. A cooperative exit splits the pot by signed cash balances. Early exit does not liquidate property. If a dispute starts, confirm the exact claim or submit newer unanimous evidence before its five-minute deadline. Each newer checkpoint clears every earlier confirmation. Missing the current deadline forfeits your share. See [Wallet, disputes and refunds](ESCROW.md).
- **Offline play.** Open the installed Home game online once and wait for **Offline ready**. Resume solo or use [LAN practice](OFFLINE.md) for two to four nearby devices. Local URLs above work only on the preview computer.

## OPLY play rules

Playing free games requires no Wallet acceptance or deposit. Review the [OPLY rules](services/terms/oply.txt) before withdrawing a gift or winnings. Never sell tokens, trade them for anything, make side bets or offer prizes of value.

## Ranked OPLY

Choose **Free OPLY** to play without mining on any supported chain, including networks without PoWeR Play. Each player signs in through Home. Free OPLY uses the same rules and payout schedule as ranked play. It never changes standings.

**Ranked OPLY · PoWeR Play** is free to enter. Two to four distinct accounts agree to a fixed number of rounds and opt in after WebRTC verification. Seat order is fixed. There are no opening rolls or bonus turns. Each seat independently searches for a proof on every signed roll, including the other players’ rolls. The game can continue while proofs are pending.

Coinopoly funds a virtual pool of 1,000.00 OPLY per seat. Each participant must finish every scheduled turn and sign the completed game. A full game lasts at least 600 seconds by chain time and at least 10 rounds, each with a turn per player. The bank buys back assets at closing. The pool is divided in proportion to final net worth. Leftover hundredths go to the largest fractional remainders in seat order. The service places each share in that player’s Coinopoly inbox. An abandoned or shorter game releases its allocation without issuing tokens, debiting players or changing scores.

Only a qualifying PoWeR Play finish adds your allocation minus 1,000.00 to your public score. At a two-player table, 1,200 and 800 in closing net worth earn 1,200 and 800 OPLY. With PoWeR Play their scores change by +200 and −200 respectively. Without PoWeR Play both scores stay unchanged.

Open **OPLY ranks** to see your pending balance at `@oply/yourname`. To withdraw, review the [OPLY play rules](services/terms/oply.txt), confirm your agreement and approve the withdrawal in Wallet. You can leave winnings there and keep playing. Withdrawals, gifts, practice, solo, funded tables and unfinished games have no effect on rank.

A search can use up to six workers. CPU load can increase heat and battery use. Pause or stop at any time. Missing work or signatures prevent the entire table from scoring. The local preview uses simulated rounds and pays no real PSI. Read [how mining works](MINING.md) and [what the signatures establish](PROTOCOL.md).

## Chat and computer players

Open **Game lobby** to read the public `oply/lobby` timeline from Chat. The first post creates it. **Open in Chat** follows the same messages in Chat. Public messages can remain in transaction history. At the table, conversation uses the existing WebRTC peer channels and never enters the room or the signed game proof.

The Coinopoly plugin uses the current account’s Vault K1 key for every lobby post and every peer text message, including signed-in practice tables. Guests can play and use game commands. Sign in to exchange text. The transaction authorizes a lobby post, and Chat checks the independent signature against Contacts. A peer verifies the sender’s account, application, session, seat, message ID and exact text before displaying a line. If the node becomes unavailable, an established WebRTC table can continue exchanging signed text while Vault has the verified keys available. Choosing **Report** opens Civility through Chat. Submitting evidence discloses that line and proof in transaction history, even after the table has closed.

The service calls Chat through its pinned `postAppRoom` interface. The `client/rooms.rs` binding uses the owner methods of `chat-client-api/src/rooms.rs`. Listings and chat use independent PQL LiveQueries. The original message table keeps its storage slot for upgrades. Historical posts stay in the original service and only the new room receives new messages.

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
