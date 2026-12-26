# Playing and verifying a match

| Mode | Seats | What changes hands |
| --- | --- | --- |
| Solo | 2–4 on one device | Simulated credits. One browser signs for all seats. |
| WebRTC practice | 2–4 named accounts, 2 manual codes, or 2–4 LAN players | Simulated credits only. Each browser holds its own seat key. |
| Funded WebRTC | 2–4 named accounts or 2 manual codes with Wallet | One approved ante per seat, settled in the chosen eligible token. |
| Free PoWeR Play | 2–4 named accounts, when enabled | No deposit. Completion can earn CPL. Native PSI shares require a separately enabled network. |

**The supplied build uses disposable PsiDE balances.** No live PSI is earned or transferred. The standalone game has no account or wallet bridge. In the local launcher, use distinct views of one ledger at `/alice`, `/bob`, `/carol` and `/door`. Anyone with local access can use these test identities. Closing the disposable ledger loses its state.

## Before a match

Use **New game → Invite** for account play. Enter one to three distinct accounts, separated by commas or spaces, or pick contacts. For two seats without Home, use **Host code** and **Join code**, shown as **Host** and **Join** in the standalone game. Exchange both CP1 codes privately, then check the connection. Manual names have no Home authentication. Manual play cannot earn CPL. **Host LAN** and **Join LAN** use separate invitation and answer files for two to four people. LAN practice requires no wallet or account authentication. The host exchanges files with each guest and WebRTC connects every pair. See [OFFLINE.md](OFFLINE.md).

Each pair establishes an ordered WebRTC channel and signs a challenge tied to the session, opening state and observed DTLS certificate fingerprints. Three seats need three connections and four seats need six. A host cannot sign for a missing seat. The [invitation protocol](INVITATIONS.md) covers signaling and its trust assumptions.

Check the roster, pieces, game length and amounts in the [waiting room](WAITING-ROOM.md). Named seats choose **Ready up** first. Each player then accepts practice, enables work or authorizes their own exact ante. The browser requires a fresh signed response from every other seat before accepting, enrolling or funding. All seats must confirm and sign the opening state. The ledger must also confirm every enrollment or deposit where applicable.

Piece IDs in seat order are recorded in `meta.pieces`. Choices are 0 Lambo, 1 Anon, 2 Doge, 3 Rocket, 4 Whale, 5 Bull and 6 Bear. The host chooses first. Each conflicting choice takes the lowest unused ID. Pieces have no financial or dice effect. Earlier signed games that reference retired ID 7 keep that ID for verification and use the lowest unused piece for display.

## What the signatures cover

Each browser generates a P-256 signing key per seat. The chain begins with a hash of two independent 32-byte random values. Setup publishes the terminal commitment of a 256-link SHA-256 chain. Each seat reveals one link per roll, including rolls for order and tiebreaks. At zero-based index 254 within each chain, each contribution is an object with the current link in `value` and the next chain’s commitment in `next`. The unanimous checkpoint commits the next heads before the last current link is consumed. The following roll uses those committed heads. This allows play beyond 256 rolls without replacing the session or seat keys.

Browsers verify each reveal before hashing the session, preceding dice digest, previous pair, zero-based roll index, and the revealed links in seat order. Only the current link enters the dice derivation at rollover. They discard bytes 252–255 and map each of the first two remaining bytes modulo six, plus one. If the first digest is exhausted, further bytes come from the domain-separated `cryptopoly/more/v1|digest|counter` stream. The renderer animates those verified dice. It uses the public checkpoint hash to vary launch delays, spin, impact times and landing positions independently. Both rendering paths finish with the authenticated faces up. No animation state enters the match protocol.

During the end phase the active player can send a temporary activity hint on the existing social channel. It contains the signed position hash and an allowed category. The receiver checks the sender against the current actor. No drafts, property IDs or prices travel with a hint. Each hint expires after 12 seconds without a refresh and clears on a signed change. Hints never extend a play clock or enter a receipt.

Every action references the previous signed hash. Every seat runs the [same game rules](RULES.md) and signs the result. The initial state commits to the 40-space board, market snapshot, fees, color groups, board version, pieces, roster and terms. The signed `boardHash` uses SHA-256 over `cryptopoly/board/v1|` followed by canonical JSON for `{version,board,groups}` for the selected board version. The eight-set board also commits its clockwise `route` in the initial game state. Asset IDs remain stable when a network moves. Older openings replay with their original definitions. Canonical JSON sorts object keys and preserves array order.

- The opening checkpoint carries the game length. A value of zero means elimination. The optional `meta.openingRoll` selects modern or historical rules and the exact board snapshot. Modern play starts in phase `order`. The signed state records each seat’s opening totals, resolved play order and current doubles streak. The seat roster and signature order never change.
- The optional `meta.idleSeconds` is part of signed genesis. Accepted values are zero for off or an integer from 75 to 3,600. Elimination defaults to 120 seconds. Historical fixed-round files that omit these rule fields keep them absent.
- Named introductions, the local Shares practice preset (`preset:'ipo'`) and selected settlement asset details are also bound to the opening checkpoint when present. Peers compare the opening hash before accepting, enrolling or funding.

The session ID is SHA-256 of the first line below. The second is the ordinary signed checkpoint. The third is a separate free-game completion certificate.

```text
cryptopoly/session/v1|network|accounts|tokenId|anteUnits|compressedKeys|commitments|nonce
cryptopoly/v1|session|sequence|hash|balances|flag
cryptopoly/completed/v1|session|rounds|hash|balances|rolls|windows|nonces
```

Within an ordinary checkpoint, `hash` is the SHA-256 digest of `cryptopoly/state/v1|` followed by canonical JSON for `{session,sequence,previous,action,data}`. The opening action and previous hash are null. An agreed `exit` sets the final flag. Playing the last board move alone does not sign the exit.

The encoding uses UTF-8, lowercase hex, unsigned decimal integers and comma-separated lists in seat or turn order. Public keys in terms use 33-byte compressed encoding. P-256 signatures use SHA-256 and 64 raw bytes in low-s form. A checkpoint's final flag is 0 or 1. A missing signature leaves the last unanimous checkpoint in force. A player can still disconnect after seeing a roll.

## Share accounting and turn order

On a signed eight-set `route`, a network purchase from the bank or a successful bank auction of a network issues 80 shares to the buyer and leaves 20 in a constant-product pool. `ipoPrice` is the actual winning price. `pool` records quarter-credits, initially equal to that price, so the reserve in credits is `Q = pool / 4`. The bank balance includes these earmarked credits. Pool inventory is `M = 100 − sum(shares)`. The bank receives dividends on this inventory separately.

The wire actions `buyMarket` and `sellMarket` carry only `id` and a whole `shares` quantity. Every signer derives the cost `ceil(Q × n / (M − n))` or proceeds `floor(Q × n / (M + n))`. Both sides must retain a share and the transfer must be worth at least one credit. The pool receives 20% of each stake permanently. Unstaking returns the remaining 80%.

The operator’s **ICO** uses the existing `ipo` wire action with `id`, `shares` and the minimum total `price`. The operator may auction one lot of an unmortgaged network per turn, from one to all shares held, independently of set completion or stakes. The winner pays the seller and receives existing units. Peers recompute control and construction eligibility from the signed holdings. Pre-circuit proofs retain their original whole-asset and IPO rules.

Before movement, the acting browser proposes a normal signed roll after seven idle seconds, including for opening rolls and ties. Local input restarts that timer. No economic move can commit before the roll. During the purchase and end phases, signers validate each action against the resulting state.

## Live bids, offers and pause

On a modern table, the turn owner proposes auction checkpoints. Any eligible active seat other than the current high bidder or the seller of a share lot can tap the **exact ask**. The remote seat sends an intent over its authenticated WebRTC channel, bound to the current parent and price. The turn owner proposes `{type:'raise',bidder,price}`. The bidder checks its consent before signing. Everyone validates the bid against public state. A stale or losing tap cannot bid the next increment. Only a signed raise restarts the clock.

A live auction gets seven seconds when it opens and again after every unanimously signed raise. When the window expires, the turn owner can propose `{type:'closeAuction'}`. Other browsers can wait for their local countdown to finish before co-signing. If nobody can meet the ask, the engine settles in the last signed action without a separate close. Historical auctions still use signed `bid` and `pass` choices in turn order.

A trade offer or counter starts a 30-second countdown on commitment. The UI can submit a decline on expiry through the normal signing process. Local practice also handles bot recipients. Actor chat resets the practice idle clock. Auction and offer deadlines remain fixed. The longer practice idle timeout never triggers a purchase, bid, resignation or wallet transaction. Funded and reward tables skip that longer timeout.

Peer pause requires consent of all active seats. Solo pause takes effect immediately. Resume restarts the frozen gameplay clocks. Chat and pause messages are bound to the current checkpoint and kept outside the signed game history. The session stores up to 100 text messages, each limited to 240 characters on one line. On supported named tables the separate voice channel is optional and requires microphone permission. Wall-clock deadlines are not part of the game proof, and pause does not affect ledger deadlines. The funded dispute path remains available during a pause or disconnect.

### Private player offers

On connected tables, any two active seats can negotiate directly over their authenticated channel, including while another player takes a turn. Each pair has one open quote with a random ID and a 30-second lifetime. A counter replaces it. Either player can withdraw or decline before acceptance. Off-turn players can draft offers while waiting for a roll. On the circuit, acceptance requires a signed roll and the purchase or end phase.

An unanswered quote survives a new signed move only while both players remain active, each can still pay, and all included properties and share holdings remain unchanged. A pause, disconnect or dispute clears pending quotes. Each party checks the complete terms, expiry and current signed parent before approving. A Yes never carries forward to another parent. For a deal between two other seats, the current actor waits for identical approvals directly from both of them.

The turn owner proposes one `settleTrade` action. Both traders check it against their own recorded consent before signing. Every seat validates the assets and amounts and signs the resulting checkpoint. Settlement leaves the turn, phase and management allowance intact. A trade between two other seats leaves the actor's idle timer running. Only the accepted package enters the transcript. Replay checks its signed parent, the rules and every signature independently of the replay clock.

## Optional proof of work

Only an explicitly enabled **free** named match starts work. This mode requires a fixed schedule without opening rolls or bonus turns. Each signed roll queues a proof on its actor's browser. One local worker runs the bundled PoWer Play WASM in short bursts targeting about 22% of one CPU core during search. It limits search to approximately 20 CPU seconds per roll. You can pause or stop. The worker never chooses dice or delays a normal game action. Stopping before completion, an early exit, loss of a required signature or a failed proof prevents rewards for the table. There is no starter grant.

The challenge hashes `cryptopoly/power/v1|session|postRollHash|index|account`. The nonce consists of an 8-bit index, the first 32 challenge bits and a 24-bit search offset. The game target is 10 leading zero bits. Every client checks the proof. After all scheduled turns, every seat signs the same final hash, balances and ordered lists of post-roll hashes, windows and nonces. The service verifies the certificate and proof schedule. It relies on the participants' signatures for the game outcome. This cannot establish that distinct accounts belong to different people.

* **PsiDE fixture.** Deterministic test rounds use 420-second windows and a ticket difficulty of 14. The service checks fixture work in batches of up to eight. The test ledger cannot credit native PSI.
* **Native build.** A different chain pin alone leaves rewards disabled. The `--power-play` option in `tools/target-network.mjs` also requires the matching interface and reviewed `pwp` service hash. Enrollment needs an open PSI round. Each actor posts the proof through `cryptopoly.prove` while that window or its successor is active. The program uses the native seed. The application ticket binds the caller, game and challenge. Only proofs meeting the native difficulty add reward weight. After attestation, `award` assigns each window's reserved weight to the highest final cash balance, splitting ties. Winners collect through PoWer Play after closure, subject to the funded pot. A game may earn zero PSI.

A fully attested game makes **1,000 CPL per seat** available as a common pool. It is divided proportionally by final cash using the rounding rule below. The token-zero marker and 100,000 units per seat in free terms denote this reward schedule, with no player debit. Each recipient claims their allocation once into a native CPL inbox. No paid, solo or incomplete game qualifies. Keep every tab open through completion and settlement. A funded escrow backup cannot resume free work or replace missing signatures.

## Funded exit and recovery

Wallet confirms the chain, numeric account, token ID, issuer, precision and integer amount. A cooperative close requires all seats to sign. Game completion liquidates holdings first, whether the table finished its scheduled rounds or reached its last surviving player. An agreed early close uses current cash. The host normally submits the final certificate and another participant can retry. Each account claims separately.

A client commits a move after verifying all seat signatures. Delivery can fail after a player signs. One player may hold a later unanimous checkpoint than another, and a missing signature does not identify who disconnected. The local backup contains the signed moves, not private signing keys. The ledger verifies a submitted certificate and records the session, sequence, state hash and balances. It does not replay the entire board.

For a dispute, submit the latest checkpoint. If no proof exists yet, open a claim using the equal starting balances. Each submitting account confirms its own claim. Every other seat must select **Confirm this claim** for the exact session, sequence and hash displayed, or submit a later unanimous checkpoint. A newer submission clears earlier confirmations and starts a new 300-second window. Confirmation alone does not extend the deadline. An earlier signature on a move does not count as confirming settlement.

At expiry, the ledger treats each unconfirmed seat as abandoned. That seat gets zero. This describes a missed deadline and makes no inference about intent. Anyone may finalize, after which each eligible seat can claim its payout. A closing proof already signed by all seats settles immediately.

The service distributes the full funded pot, including bank funds and forfeitures, in proportion to eligible cash. It rounds down in indivisible units, then assigns remaining units by largest fractional remainder, breaking ties in seat order. If eligible cash totals zero, eligible seats split equally.

Save a lobby backup before paying and export the latest signed file. Automatic local storage can fail in private or sandboxed frames. A transaction in progress can still succeed after a disconnect. Use the matching account and ledger for recovery. It restores settlement options only. There is no background watcher. Ledger time controls deadlines, and a suspended tab may display stale data. See [ESCROW.md](ESCROW.md).

## Replay and integration

```js
import { practice, verifyProof } from './src/protocol.js'
const game = await practice({ names: ['Alice', 'Bot'], piece: 3, maxRounds: 0, openingRoll: true, idleSeconds: 120 })
await game.play({ type: 'roll' })
const checkpoint = await verifyProof(game.export(), game.sessionId)
console.log(checkpoint.sequence, checkpoint.balances)
```

Use an independently trusted session ID for another person's file. Replay checks every action, reveal and signature. It also checks a supplied completion certificate against the transcript. The ledger separately checks work, deposits, newer evidence and claims. Exports contain public identities and game evidence. They omit private keys, unrevealed links, WebRTC descriptions and conversation. Replay checks the signed genesis against complete board editions. Pre-circuit opening rolls keep their old whole-asset rules. Earlier fixed-round editions retain the nine-card Chance deck and Validator Jail. Earlier exchange names are reproduced only when every opening signature verifies against that archived board. The saved file cannot choose arbitrary board data. Exported proofs cannot resume signing. An opted-in solo save can resume from private local storage on the original device.

For two seats use `peer()` in `src/protocol.js`. For named groups use `groupInvites()` and `table()` as described in [INVITATIONS.md](INVITATIONS.md). Call `checkIn()` for named readiness, then `accept()` for practice or free enrollment and `fund()` for escrow. Use `exit()` to request or agree to close. For funded recovery use `backups()` and `recover(bundle, escrow, callbacks)`. Local `practice({preset:'ipo',openingRoll:true})` selects Shares practice on the circuit. The preset owner starts with 80 shares and one node on each light-blue network. Run an ICO or trade with a pool after rolling to move. Use `lan()` from `src/lan.js` for local-network invitations. Table sessions expose `idleRemaining()`, `offerRemaining()`, `auctionRemaining()`, `raise(seat, price)`, `closeAuction()`, `requestPause()`, `declinePause()`, `resume()`, `expireTurn()`, `expireOffer()`, and `chat(text)`. Clock readings are remaining whole seconds rounded up.

Run `node --test tests/protocol.test.mjs tests/power.test.mjs` for local checks. Chrome and Playwright Core support `node tests/protocol-browser.mjs` and `node tests/protocol-mesh.mjs "$PSIDE_SDK"`. Use the disposable launcher only for wallet tests.
