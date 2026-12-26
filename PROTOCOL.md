# Playing and verifying a Coinopoly match

[Market Mode](MARKET.md) adds a separate signed practice ruleset, simultaneous order commitments and signed reveals. Its market cards, rent distribution and early settlement follow the linked rules.

Each session exposes `tradeRemaining(seat)` in milliseconds. Omit the seat for the local player. In both game modes, every updated peer checks the five-second interval independently before signing another share trade involving that player. Market Mode version 2 also signs the interval and the sequence number of each returning trader’s previous fill. Replay checks these attestations. An independent observer needs a trusted time source to verify physical time. Older saves retain their original signed rules.

| Mode | Seats | What changes hands |
| --- | --- | --- |
| Solo | 2–4 on one device | Simulated credits. One browser signs for all seats. |
| WebRTC practice | 2–4 named or local LAN seats, or two seats via manual codes | Simulated credits only. Each browser holds its own seat key. |
| Funded WebRTC | 2–4 named accounts or 2 manual codes with Wallet | One approved ante per seat, settled in the chosen eligible token. |
| Ranked OPLY · PoWeR Play | 2–4 named accounts, when enabled | No deposit. Completion can earn OPLY. Native PSI shares require a separately enabled network. |

**The supplied build uses disposable PsiDE balances.** No live PSI is earned or transferred. The standalone game has no account or wallet bridge. In the local launcher, use distinct views of one ledger at `/alice`, `/bob`, `/carol` and `/door`. Anyone with local access can use these test identities. Closing the disposable ledger loses its state.

## Live agreements in solo practice

New solo games sign `meta.soloDeals: true` at creation. Older saves retain the rules they started with. Peer, wallet and reward sessions cannot opt in. An accepted offer produces one signed `{type:'deal', from, action}` record with the exact agreed lot and price. The solo host checks the current state, bid reservations and both trading clocks before committing. Replay validates the participants, available assets, fees and resulting balances. The turn, dice and pending decisions stay in place. Ordinary chat, unrevealed intentions, outstanding offers and withdrawals never enter the proof.

The local browser controls all practice seats. Its signatures verify the game history and cannot establish that separate people or models consented. The three-second chat interval is a per-seat messaging rule, independent of the five-second share-trading interval.

## Before a match

Use **New game → Invite** for account play. Enter one to three distinct accounts, separated by commas or spaces, or pick contacts. For two seats without Home, use **Host code** and **Join code**, shown as **Host** and **Join** in the standalone game. Exchange both CP1 codes privately, then check the connection. Manual names have no Home authentication. Manual play cannot earn OPLY.

Each pair establishes an ordered WebRTC channel and signs a challenge tied to the session, opening state and observed DTLS certificate fingerprints. Three seats need three connections and four seats need six. A host cannot sign for a missing seat. The [invitation protocol](INVITATIONS.md) covers signaling and its trust assumptions.

Check the roster, pieces, round count and amounts in the [waiting room](WAITING-ROOM.md). Named seats choose **Ready up** first. Each player then accepts practice, enables work or authorizes their own exact ante. The browser requires a fresh signed response from every other seat before accepting, enrolling or funding. All seats must confirm and sign the opening state. The ledger must also confirm every enrollment or deposit where applicable.

Piece IDs in seat order are recorded in `meta.pieces`. Choices are 0 Lambo, 1 Anon, 2 Doge, 3 Rocket, 4 Whale, 5 Bull and 6 Bear. The host chooses first. Each conflicting choice takes the lowest unused ID. Pieces have no financial or dice effect.

## What the signatures cover

Each browser generates a P-256 signing key per seat. A random seed and separate salt, each 32 bytes, start a 256-link SHA-256 chain. Setup publishes the terminal commitment. Every seat reveals one link per roll. The browsers check each reveal before using the ordered list, session, preceding dice digest, previous pair and zero-based roll index to derive both dice. They discard bytes 252–255 and map each of the first two remaining bytes modulo six, plus one. The renderer animates the verified values.

Every committed action, including auction awards, share trades and stake changes, references the previous signed hash. Every seat runs the [same game rules](RULES.md) and signs the result. The initial state commits to the 40-space board, market snapshot, fees, nine color groups, board version, pieces, roster and terms. In standard play the signed `boardHash` uses SHA-256 over `cryptopoly/board/v1|` followed by canonical JSON for `{version:BOARD_VERSION,board:BOARD,groups:GROUPS}`. Canonical JSON sorts object keys and preserves array order. Changed board data fails preflight.

Market Mode includes `marketRules: 'relay/v1'` and `marketChance` in the board snapshot and uses the session prefix `cryptopoly/session/market/v1`. Standard play hashes the first line below with SHA-256 for its session ID. The second is the ordinary signed checkpoint. The third is a separate free-game completion certificate.

```text
cryptopoly/session/v1|network|accounts|tokenId|anteUnits|compressedKeys|commitments|nonce
cryptopoly/v1|session|sequence|hash|balances|flag
cryptopoly/completed/v2|session|rounds|13|hash|balances|rolls|windows|nonces
```

The encoding uses UTF-8, lowercase hex, unsigned decimal integers and comma-separated lists in seat or turn order. Public keys in terms use 33-byte compressed encoding. P-256 signatures use SHA-256 and 64 raw bytes in low-s form. A checkpoint's final flag is 0 or 1. A missing signature leaves the last unanimous checkpoint in force. A player can still disconnect after seeing a roll.

For a Market Mode integration, keep the quantity on the device while the player taps + or −. Only **Send** calls `game.submitOrder({seat:game.me, id, quantity, limit})`. Use the current `quoteOrder(game.state, id, game.me, quantity).limit` for the lot including fees. Negative quantities sell. Check `game.tradeRemaining()` and `game.orderPending` before submission.

## Live auctions

Coinopoly sets `liveAuction: true` in the callbacks for `practice`, `peer`, `lan` and `table`. The signed opening and connection challenge bind that choice before enrollment or payment. Clients that disagree cannot start. Omitting the flag creates a sequential simulation. Old saves keep sequential bid and pass actions.

For a live lot, read `game.auction` and refresh on the `bids` event and signed moves. Call `game.bid(amount)` from any eligible seat or `game.bid(0)` to pass or hold the existing bid. The [auction rules](RULES.md#managing-assets) describe the timer and tie order. Only the auction controller can propose an award through the session.

Each direct channel identifies its seat. Interim bids refer to the session, opening sequence and opening hash even as signed market orders advance play. When every eligible seat has finalized, the current actor proposes `{type:'award', bids:[...]}` in seat order. Each peer compares all amounts against its own record and the latest signed budgets before signing. A late final message delays approval. A silent peer never becomes a pass by another device’s clock.

Replay verifies the agreed amounts, winner, payment and signatures. Interim raises and local timing are outside the transcript. A solo reload reopens an unfinished auction from the latest signed checkpoint with a fresh timer and no interim bids. Funded recovery uses the last unanimous balances, with no credit for an unsigned award.

## Optional proof of work

Only an explicitly enabled **Ranked OPLY** match starts work. Every account confirms after the WebRTC check. Each browser independently starts a search as soon as it accepts a signed roll, including on another player’s turn. Moves never wait for these results. A bounded pool of up to six WebAssembly workers adapts to measured speed and backs off under load. Pause, resume or stop at any time. Stopping before completion, an early exit, loss of a required signature or a failed proof prevents OPLY rewards for the table. Each player retains any native weight already credited to them. The separate OPLY faucet is always available on a configured online ledger and never requires work.

The challenge hashes `cryptopoly/power/v1|session|postRollHash|index|account`. The nonce consists of an 8-bit index, the first 32 challenge bits and a 24-bit search offset. The account is the miner, and the index is the roll number. The signed invite and game state require `allSeatBits = 13`. Each peer checks the proof for that sender and roll. The certificate has one hash per roll and one window and nonce per player per roll. Entries use `slot = index × seatCount + seat`. The verifier can read historical v1 receipts. Only v2 can score a new game. After all scheduled turns, every seat signs the same final hash, balances and ordered lists of post-roll hashes, windows and nonces. The service verifies the certificate and proof schedule. It relies on the participants' signatures for the game outcome. This cannot establish that distinct accounts belong to different people.

* **PsiDE fixture.** Deterministic test rounds use 420-second windows and a ticket difficulty of 14. The service checks fixture work in batches of up to eight. The test ledger cannot credit native PSI.
* **Native build.** A different chain pin alone leaves rewards disabled. The `--power-play` option in `tools/target-network.mjs` also requires the matching interface and reviewed `pwp` service hash. Enrollment needs an open PSI round. Each player posts their own proof for every roll through `cryptopoly.prove` while that window or its successor is active. The program uses the native seed. The application ticket binds the caller, game and challenge. Only proofs meeting the native difficulty add reward weight. The service assigns each qualifying proof to the authenticated miner in the same transaction. Miners collect individually through PoWeR Play after closure, subject to the funded pot. The board result and OPLY certificate have no authority to redirect this weight. See [the work and settlement paths](MINING.md). A game may earn zero PSI.

A fully attested game makes **1,000 OPLY per seat** available as a common pool. It is divided proportionally by final cash using the rounding rule below. The token-zero marker and 100,000 units per seat in free terms denote this reward schedule, with no player debit. Each recipient claims their allocation once into a native OPLY inbox. Scoring and redemption are independent. At final settlement, each account adds its allocation minus 100,000 hundredths to its cumulative net winnings. The signed ranking includes zero and negative results and ignores payment, mint and transfer events. No paid, solo or incomplete game qualifies. Keep every tab open through completion and settlement. A funded escrow backup cannot resume free work or replace missing signatures.

## Funded exit and recovery

Wallet confirms the chain, numeric account, token ID, issuer, precision and integer amount. A cooperative close requires all seats to sign. Scheduled completion liquidates holdings first. An agreed early close uses current cash. The host normally submits the final certificate and another participant can retry. Each account claims separately.

For a dispute, submit the highest unanimous checkpoint available. If deposits completed before the opening signature, use the equal starting balances. Every seat must respond on the ledger or submit evidence to stay eligible. A strictly newer checkpoint restarts the 300-second clock. Existing responses persist. Duplicate evidence cannot extend the window. After expiry, finalize and claim. A seat that never responds receives zero. A lobby that never filled can be cancelled after its separate 300-second deadline.

The service distributes the full funded pot, including bank funds and forfeitures, in proportion to eligible cash. It rounds down in indivisible units, then assigns remaining units by largest fractional remainder, breaking ties in seat order. If eligible cash totals zero, eligible seats split equally.

Save a lobby backup before paying and export the latest signed file. Automatic local storage can fail in private or sandboxed frames. A transaction in progress can still succeed after a disconnect. Use the matching account and ledger for recovery. It restores settlement options only. There is no background watcher. Ledger time controls deadlines, and a suspended tab may display stale data. See [ESCROW.md](ESCROW.md).

## Replay and integration

```js
import { practice, verifyProof } from './src/protocol.js'
const game = await practice({ names: ['Alice', 'Bot'], piece: 3, maxRounds: 8 }, { liveAuction: true })
await game.play({ type: 'roll' })
const checkpoint = await verifyProof(game.export(), game.sessionId)
console.log(checkpoint.sequence, checkpoint.balances)
```

Use an independently trusted session ID for another person's file. Replay checks every action, reveal and signature. It also checks a supplied completion certificate against the transcript. The ledger separately checks work, deposits, newer evidence and claims. Files contain public identities and game evidence. They omit private keys, unrevealed links, WebRTC descriptions and conversation. Keep the original board version for replay.

For two seats use `peer()` in `src/protocol.js`. For larger groups use `groupInvites()` and `table()` as described in [INVITATIONS.md](INVITATIONS.md). Call `checkIn()` for named readiness, then `accept()` for practice or free enrollment and `fund()` for escrow. Use `exit()` to request or agree to close. For funded recovery use `backups()` and `recover(bundle, escrow, callbacks)`. Local `practice({preset:'ipo'})` supports an immediate IPO demonstration.

Run `node --test tests/protocol.test.mjs tests/power.test.mjs` for local checks. Chrome and Playwright Core support `node tests/auction-peers.mjs`, `node tests/protocol-browser.mjs` and `node tests/protocol-mesh.mjs "$PSIDE_SDK"`. Use the disposable launcher only for wallet tests.
