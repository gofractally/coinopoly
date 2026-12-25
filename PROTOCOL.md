# Playing and verifying a match

| Mode | Seats | What changes hands |
| --- | --- | --- |
| Solo | 2–4 on one device | Simulated credits. One browser signs for all seats. |
| WebRTC practice | 2–4 named accounts or 2 manual codes | Simulated credits only. Each browser holds its own seat key. |
| Funded WebRTC | 2–4 named accounts or 2 manual codes with Wallet | One approved ante per seat, settled in the chosen eligible token. |
| Free PoWeR Play | 2–4 named accounts, when enabled | No deposit. Completion can earn CPL. Native PSI shares require a separately enabled network. |

**The supplied build uses disposable PsiDE balances.** No live PSI is earned or transferred. The standalone game has no account or wallet bridge. In the local launcher, use distinct views of one ledger at `/alice`, `/bob`, `/carol` and `/door`. Anyone with local access can use these test identities. Closing the disposable ledger loses its state.

## Before a match

Use **New game → Invite** for account play. Enter one to three distinct accounts, separated by commas or spaces, or pick contacts. For two seats without Home, use **Host code** and **Join code**, shown as **Host** and **Join** in the standalone game. Exchange both CP1 codes privately, then check the connection. Manual names have no Home authentication. Manual play cannot earn CPL.

Each pair establishes an ordered WebRTC channel and signs a challenge tied to the session, opening state and observed DTLS certificate fingerprints. Three seats need three connections and four seats need six. A host cannot sign for a missing seat. The [invitation protocol](INVITATIONS.md) covers signaling and its trust assumptions.

Check the roster, pieces, round count and amounts in the [waiting room](WAITING-ROOM.md). Named seats choose **Ready up** first. Each player then accepts practice, enables work or authorizes their own exact ante. The browser requires a fresh signed response from every other seat before accepting, enrolling or funding. All seats must confirm and sign the opening state. The ledger must also confirm every enrollment or deposit where applicable.

Piece IDs in seat order are recorded in `meta.pieces`. Choices are 0 Lambo, 1 Anon, 2 Doge, 3 Rocket, 4 Whale, 5 Bull and 6 Bear. The host chooses first. Each conflicting choice takes the lowest unused ID. Pieces have no financial or dice effect.

## What the signatures cover

Each browser generates a P-256 signing key per seat. A random seed and separate salt, each 32 bytes, start a 256-link SHA-256 chain. Setup publishes the terminal commitment. Every seat reveals one link per roll. The browsers check each reveal before using the ordered list, session, preceding dice digest, previous pair and zero-based roll index to derive both dice. They discard bytes 252–255 and map each of the first two remaining bytes modulo six, plus one. The renderer animates the verified values.

Every action, including bids, share trades and stake changes, references the previous signed hash. Every seat runs the [same game rules](RULES.md) and signs the result. The initial state commits to the 40-space board, market snapshot, fees, nine color groups, board version, pieces, roster and terms. The signed `boardHash` uses SHA-256 over `cryptopoly/board/v1|` followed by canonical JSON for `{version:BOARD_VERSION,board:BOARD,groups:GROUPS}`. Canonical JSON sorts object keys and preserves array order. Changed board data fails preflight.

The session ID is SHA-256 of the first line below. The second is the ordinary signed checkpoint. The third is a separate free-game completion certificate.

```text
cryptopoly/session/v1|network|accounts|tokenId|anteUnits|compressedKeys|commitments|nonce
cryptopoly/v1|session|sequence|hash|balances|flag
cryptopoly/completed/v1|session|rounds|hash|balances|rolls|windows|nonces
```

The encoding uses UTF-8, lowercase hex, unsigned decimal integers and comma-separated lists in seat or turn order. Public keys in terms use 33-byte compressed encoding. P-256 signatures use SHA-256 and 64 raw bytes in low-s form. A checkpoint's final flag is 0 or 1. A missing signature leaves the last unanimous checkpoint in force. A player can still disconnect after seeing a roll.

## Optional proof of work

Only an explicitly enabled **free** named match starts work. Each signed roll queues a proof on its actor's browser. One local worker runs the bundled PoWer Play WASM in short bursts targeting about 22% of one CPU core during search. It limits search to approximately 20 CPU seconds per roll. You can pause or stop. The worker never chooses dice or delays a normal game action. Stopping before completion, an early exit, loss of a required signature or a failed proof prevents rewards for the table. There is no starter grant.

The challenge hashes `cryptopoly/power/v1|session|postRollHash|index|account`. The nonce consists of an 8-bit index, the first 32 challenge bits and a 24-bit search offset. The game target is 10 leading zero bits. Every client checks the proof. After all scheduled turns, every seat signs the same final hash, balances and ordered lists of post-roll hashes, windows and nonces. The service verifies the certificate and proof schedule. It relies on the participants' signatures for the game outcome. This cannot establish that distinct accounts belong to different people.

* **PsiDE fixture.** Deterministic test rounds use 420-second windows and a ticket difficulty of 14. The service checks fixture work in batches of up to eight. The test ledger cannot credit native PSI.
* **Native build.** A different chain pin alone leaves rewards disabled. The `--power-play` option in `tools/target-network.mjs` also requires the matching interface and reviewed `pwp` service hash. Enrollment needs an open PSI round. Each actor posts the proof through `cryptopoly.prove` while that window or its successor is active. The program uses the native seed. The application ticket binds the caller, game and challenge. Only proofs meeting the native difficulty add reward weight. After attestation, `award` assigns each window's reserved weight to the highest final cash balance, splitting ties. Winners collect through PoWer Play after closure, subject to the funded pot. A game may earn zero PSI.

A fully attested game makes **1,000 CPL per seat** available as a common pool. It is divided proportionally by final cash using the rounding rule below. The token-zero marker and 100,000 units per seat in free terms denote this reward schedule, with no player debit. Each recipient claims their allocation once into a native CPL inbox. No paid, solo or incomplete game qualifies. Keep every tab open through completion and settlement. A funded escrow backup cannot resume free work or replace missing signatures.

## Funded exit and recovery

Wallet confirms the chain, numeric account, token ID, issuer, precision and integer amount. A cooperative close requires all seats to sign. Scheduled completion liquidates holdings first. An agreed early close uses current cash. The host normally submits the final certificate and another participant can retry. Each account claims separately.

For a dispute, submit the highest unanimous checkpoint available. If deposits completed before the opening signature, use the equal starting balances. Every seat must respond on the ledger or submit evidence to stay eligible. A strictly newer checkpoint restarts the 300-second clock. Existing responses persist. Duplicate evidence cannot extend the window. After expiry, finalize and claim. A seat that never responds receives zero. A lobby that never filled can be cancelled after its separate 300-second deadline.

The service distributes the full funded pot, including bank funds and forfeitures, in proportion to eligible cash. It rounds down in indivisible units, then assigns remaining units by largest fractional remainder, breaking ties in seat order. If eligible cash totals zero, eligible seats split equally.

Save a lobby backup before paying and export the latest signed file. Automatic local storage can fail in private or sandboxed frames. A transaction in progress can still succeed after a disconnect. Use the matching account and ledger for recovery. It restores settlement options only. There is no background watcher. Ledger time controls deadlines, and a suspended tab may display stale data. See [ESCROW.md](ESCROW.md).

## Replay and integration

```js
import { practice, verifyProof } from './src/protocol.js'
const game = await practice({ names: ['Alice', 'Bot'], piece: 3, maxRounds: 8 })
await game.play({ type: 'roll' })
const checkpoint = await verifyProof(game.export(), game.sessionId)
console.log(checkpoint.sequence, checkpoint.balances)
```

Use an independently trusted session ID for another person's file. Replay checks every action, reveal and signature. It also checks a supplied completion certificate against the transcript. The ledger separately checks work, deposits, newer evidence and claims. Files contain public identities and game evidence. They omit private keys, unrevealed links, WebRTC descriptions and conversation. Keep the original board version for replay.

For two seats use `peer()` in `src/protocol.js`. For larger groups use `groupInvites()` and `table()` as described in [INVITATIONS.md](INVITATIONS.md). Call `checkIn()` for named readiness, then `accept()` for practice or free enrollment and `fund()` for escrow. Use `exit()` to request or agree to close. For funded recovery use `backups()` and `recover(bundle, escrow, callbacks)`. Local `practice({preset:'ipo'})` supports an immediate IPO demonstration.

Run `node --test tests/protocol.test.mjs tests/power.test.mjs` for local checks. Chrome and Playwright Core support `node tests/protocol-browser.mjs` and `node tests/protocol-mesh.mjs "$PSIDE_SDK"`. Use the disposable launcher only for wallet tests.
