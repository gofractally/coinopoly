# Playing and verifying a match

| Mode | Seats | What changes hands |
| --- | --- | --- |
| Solo | 2–4 on one device | Simulated credits. One browser signs for all seats. |
| WebRTC practice | 2–4 named accounts, 2 manual codes, or 2–4 LAN players | Simulated credits only. Each browser holds its own seat key. |
| Funded WebRTC | 2–4 named accounts or 2 manual codes with Wallet | One approved ante per seat, settled in the chosen eligible token. |
| Free OPLY | 2–4 named accounts | No deposit or work required. Verified full games fund player inboxes. |
| Ranked OPLY | 2–4 named accounts, when enabled | No deposit. Completion can earn OPLY. Native PSI shares require a separately enabled network. |

**The supplied build uses disposable PsiDE balances.** No live PSI is earned or transferred. The standalone game has no account or wallet bridge. Use a [different local profile](README.md#play-together) for each seat. Anyone with local access can use these test identities. Closing the disposable ledger loses its state.

## Before a match

Use **New game → Invite** for account play. Enter one to three distinct accounts, separated by commas or spaces, or pick contacts. For two seats without Home, use **Host code** and **Join code**, shown as **Host** and **Join** in the standalone game. Exchange both connection codes privately, then check the connection. Manual names have no Home authentication. Manual games are unranked. **Host LAN** and **Join LAN** use separate invitation and answer files for two to four people. LAN practice requires no wallet or account authentication. The host exchanges files with each guest and WebRTC connects every pair. See [OFFLINE.md](OFFLINE.md).

Each pair establishes an ordered WebRTC channel and signs a challenge tied to the session, opening state and observed DTLS certificate fingerprints. Three seats need three connections and four seats need six. A host cannot sign for a missing seat. The [invitation protocol](INVITATIONS.md) covers signaling and its trust assumptions.

Check the roster, pieces, game length and amounts in the [waiting room](WAITING-ROOM.md). Named seats choose **Ready up** first. Each player then accepts practice, enables work or authorizes their own exact ante. Private rooms require a fresh signed response from every other seat before accepting, enrolling or funding. Public funded listings accept deposits first and require verified links before activation. See [public table refunds](ESCROW.md#open-funded-games). All seats must confirm and sign the opening state. The ledger must also confirm every enrollment or deposit where applicable.

Piece IDs in seat order are recorded in `meta.pieces`. Choices are 0 Lambo, 1 Anon, 2 Doge, 3 Rocket, 4 Whale, 5 Bull and 6 Bear. The host chooses first. Each conflicting choice takes the lowest unused ID. Pieces have no financial or dice effect. Earlier signed games that reference retired ID 7 keep that ID for verification and use the lowest unused piece for display.

## What the signatures cover

Each browser generates a P-256 signing key per seat. The chain begins with a hash of two independent 32-byte random values. Setup publishes the terminal commitment of a 256-link SHA-256 chain. Each seat reveals one link per roll, including rolls for order and tiebreaks. At zero-based index 254 within each chain, each contribution is an object with the current link in `value` and the next chain’s commitment in `next`. The unanimous checkpoint commits the next heads before the last current link is consumed. The following roll uses those committed heads. This allows play beyond 256 rolls without replacing the session or seat keys.

Browsers verify each reveal before hashing the session, preceding dice digest, previous pair, zero-based roll index, and the revealed links in seat order. Only the current link enters the dice derivation at rollover. They discard bytes 252–255 and map each of the first two remaining bytes modulo six, plus one. If the first digest is exhausted, further bytes come from the domain-separated `cryptopoly/more/v1|digest|counter` stream. The renderer animates those verified dice. It uses the public checkpoint hash to vary launch delays, spin, impact times and landing positions independently. Both rendering paths finish with the authenticated faces up. No animation state enters the match protocol.

During the end phase the active player can send a temporary activity hint on the existing social channel. It contains the signed position hash and an allowed category. The receiver checks the sender against the current actor. No drafts, property IDs or prices travel with a hint. Each hint expires after 12 seconds without a refresh and clears on a signed change. Hints never extend a play clock or enter a receipt.

Every action references the previous signed hash. Every seat runs the [same game rules](RULES.md) and signs the result. The initial state commits to the 40-space board, market snapshot, fees, color groups, board version, pieces, roster and terms. The signed `boardHash` uses SHA-256 over `cryptopoly/board/v1|` followed by canonical JSON for `{version,board,groups}` for the selected board version. The eight-set board also commits its clockwise `route` in the initial game state. Asset IDs remain stable when a network moves. Canonical JSON sorts object keys and preserves array order.

- The opening checkpoint carries the game length. A value of zero means elimination. Unranked matches use `meta.openingRoll` and start in phase `order`. Ranked matches use the same circuit with a fixed seat order and one roll per seat per round. The signed state records each seat’s opening totals, resolved play order and current doubles streak. The seat roster and signature order never change.
- The optional `meta.idleSeconds` is part of signed genesis. Accepted values are zero for off or an integer from 75 to 3,600. Elimination defaults to 120 seconds.
- Named introductions, the local Shares practice preset (`preset:'ipo'`) and selected settlement asset details are also bound to the opening checkpoint when present. Peers compare the opening hash before accepting, enrolling or funding.

The session ID is SHA-256 of the first line below. The second is the ordinary signed checkpoint. The third is a separate free-game completion certificate.

```text
cryptopoly/session/v1|network|accounts|tokenId|anteUnits|compressedKeys|commitments|nonce
cryptopoly/v1|session|sequence|hash|balances|flag
cryptopoly/completed/v2|session|rounds|13|hash|balances|rolls|windows|nonces
```

Within an ordinary checkpoint, `hash` is the SHA-256 digest of `cryptopoly/state/v1|` followed by canonical JSON for `{session,sequence,previous,action,data}`. The opening action and previous hash are null. An agreed `exit` sets the final flag. Playing the last board move alone does not sign the exit.

The encoding uses UTF-8, lowercase hex, unsigned decimal integers and comma-separated lists in seat or turn order. Public keys in terms use 33-byte compressed encoding. P-256 signatures use SHA-256 and 64 raw bytes in low-s form. A checkpoint's final flag is 0 or 1. A missing signature leaves the last unanimous checkpoint in force. A player can still disconnect after seeing a roll.

## Share accounting and turn order

On a signed eight-set `route`, a network purchase from the bank or a successful bank auction of a network issues 80 shares to the buyer and leaves 20 in a constant-product pool. `ipoPrice` is the actual winning price. `pool` records quarter-credits, initially equal to that price, so the reserve in credits is `Q = pool / 4`. The bank balance includes these earmarked credits. Pool inventory is `M = 100 − sum(shares)`. The bank receives dividends on this inventory separately.

New games sign `liveMarket: true` at setup. A `buyMarket` or `sellMarket` action names its `seat`, network `id`, whole `shares`, exact total `amount` and millisecond timestamp `at`. The seat clock applies across all networks and both sides of the pool. The older, turn-based form remains readable in historical receipts.

For an off-turn order the trader signs their quoted intent against the current parent. The current actor orders the next action. Peers verify authority, the quote and the resulting balances before signing a single successor. If another move commits first, the browser may retry the same terms against the new parent. It cannot accept a different amount. Each participant enforces a local five-second interval between completed trades per seat. Replay checks signed pool timestamps relative to the previous fill for that seat. The timestamp does not determine priority across players or prove the passage of real time.

 Every signer derives the cost `ceil(Q × n / (M − n))` or proceeds `floor(Q × n / (M + n))`. Both sides must retain a share and the transfer must be worth at least one credit. The pool receives 20% of each stake permanently. Unstaking returns the remaining 80%.

The operator’s **ICO** uses the existing `ipo` wire action with `id`, `shares` and the minimum total `price`. The operator may auction one lot of an unmortgaged network per turn, from one to all shares held, independently of set completion or stakes. The winner pays the seller and receives existing units. Peers recompute control and construction eligibility from the signed holdings.

Before movement, the acting browser proposes a normal signed roll after seven idle seconds, including for opening rolls and ties. Local input restarts that timer. Orders against a pool can commit independently of the roll. They preserve the actor, the turn’s management allowance and the clock for an open auction. During the purchase and end phases, signers validate each action against the resulting state.

## Live bids, offers and pause

The turn owner proposes auction checkpoints. Any eligible active seat other than the current high bidder or the seller of a share lot can tap the **exact ask**. The remote seat sends an intent over its authenticated WebRTC channel, bound to the current parent and price. The turn owner proposes `{type:'raise',bidder,price}`. The bidder checks its consent before signing. Everyone validates the bid against public state. A stale or losing tap cannot bid the next increment. Only a signed raise restarts the clock.

A live auction gets seven seconds when it opens and again after every unanimously signed raise. When the window expires, the turn owner can propose `{type:'closeAuction'}`. Other browsers can wait for their local countdown to finish before co-signing. If nobody can meet the ask, the engine settles in the last signed action without a separate close.

A trade offer or counter starts a 30-second countdown on commitment. The UI can submit a decline on expiry through the normal signing process. Local practice also handles bot recipients. Actor chat resets the practice idle clock. Auction and offer deadlines remain fixed. The longer practice idle timeout never triggers a purchase, bid, resignation or wallet transaction. Funded and reward tables skip that longer timeout.

Peer pause requires consent of all active seats. Solo pause takes effect immediately. Resume restarts the frozen gameplay clocks. Chat and pause messages are bound to the current checkpoint and kept outside the signed game history. The session stores up to 100 text messages, each limited to 240 characters on one line. On supported named tables the separate voice channel is optional and requires microphone permission. Wall-clock deadlines are not part of the game proof, and pause does not affect ledger deadlines. The funded dispute path remains available during a pause or disconnect.

### Signed table messages

The sender uses the Coinopoly client plugin to sign the PSSZ tuple `("VK02" as [u8; 4], session: [u8; 32], seat: u8, author: u64, nonce: [u8; 16], text: String)` with Vault context `oply.table-chat.v2`. The separate 68-byte receipt contains the root version and compact K1 signature. The receiving plugin checks the current account key via Contacts. For reports, append the receipt as a vector field in the same tuple and send those PSSZ bytes through Chat. The action `oply::explainChat` can verify this statement after a table closes, including signatures made with an earlier root. A historical key alone cannot establish the signing time. Game settlement continues to use the seat key.

### Private player offers

On connected tables, any two active seats can negotiate directly over their authenticated channel, including while another player takes a turn. Each pair has one open quote with a random ID and a 30-second lifetime. A counter replaces it. Either player can withdraw or decline before acceptance. Off-turn players can draft offers while waiting for a roll. On the circuit, acceptance requires a signed roll and the purchase or end phase.

An unanswered quote survives a new signed move only while both players remain active, each can still pay, and all included properties and share holdings remain unchanged. A pause, disconnect or dispute clears pending quotes. Each party checks the complete terms, expiry and current signed parent before approving. A Yes never carries forward to another parent. For a deal between two other seats, the current actor waits for identical approvals directly from both of them.

The turn owner proposes one `settleTrade` action. Both traders check it against their own recorded consent before signing. Every seat validates the assets and amounts and signs the resulting checkpoint. Settlement leaves the turn, phase and management allowance intact. A trade between two other seats leaves the actor's idle timer running. Only the accepted package enters the transcript. Replay checks its signed parent, the rules and every signature independently of the replay clock.

## Optional proof of work

Only an explicitly enabled **Ranked OPLY** match starts work. Every account confirms after the WebRTC check. Each browser independently starts a search as soon as it accepts a signed roll, including on another player’s turn. Moves never wait for these results. A bounded pool of up to six WebAssembly workers adapts to measured speed and backs off under load. Pause, resume or stop at any time. Stopping before completion, an early exit, loss of a required signature or a failed proof prevents OPLY rewards for the table. Each player retains any native weight already credited to them. Coinopoly funds the table with play credits. No Wallet authorization or OPLY balance is required.

The challenge hashes `cryptopoly/power/v1|session|postRollHash|index|account`. The nonce consists of an 8-bit index, the first 32 challenge bits and a 24-bit search offset. The account is the miner, and the index is the roll number. The signed invite and game state require `allSeatBits = 13`. Each peer checks the proof for that sender and roll. The certificate has one hash per roll and one window and nonce per player per roll. Entries use `slot = index × seatCount + seat`. The verifier can read historical v1 receipts. Only v2 can score a new game. After all scheduled turns, every seat signs the same final hash, balances and ordered lists of post-roll hashes, windows and nonces. The service verifies the certificate and proof schedule. It relies on the participants' signatures for the game outcome. This cannot establish that distinct accounts belong to different people.

* **PsiDE fixture.** Deterministic test rounds use 420-second windows and a ticket difficulty of 14. The service checks fixture work in batches of up to eight. The test ledger cannot credit native PSI.
* **Native build.** The active chain is bound at runtime. Mining stays off by default. The `--power-play` option in `tools/power-mode.mjs` also requires the matching interface and reviewed `pwp` service hash. Enrollment needs an open PSI round. Each player posts their own proof for every roll through `oply.prove` while that window or its successor is active. The program uses the native seed. The application ticket binds the caller, game and challenge. Only proofs meeting the native difficulty add reward weight. The service assigns each qualifying proof to the authenticated miner in the same transaction. Miners collect individually through PoWeR Play after closure, subject to the funded pot. The board result and OPLY certificate have no authority to redirect this weight. See [the work and settlement paths](MINING.md). A game may earn zero PSI.

Coinopoly funds a virtual pool of 1,000.00 OPLY per seat. Each participant must finish every scheduled turn and sign the completed game. A full game lasts at least 600 seconds by chain time and at least 10 rounds, each with a turn per player. The bank buys back assets at closing. The pool is divided in proportion to final net worth. Leftover hundredths go to the largest fractional remainders in seat order. The service places each share in that player’s Coinopoly inbox. An abandoned or shorter game releases its allocation without issuing tokens, debiting players or changing scores.

Only a qualifying PoWeR Play finish adds your allocation minus 1,000.00 to your public score. At a two-player table, 1,200 and 800 in closing net worth earn 1,200 and 800 OPLY. With PoWeR Play their scores change by +200 and −200 respectively. Without PoWeR Play both scores stay unchanged.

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

Use an independently trusted session ID for another person's file. Replay checks every action, reveal and signature. It also checks a supplied completion certificate against the transcript. The ledger separately checks work, deposits, newer evidence and claims. Exports contain public identities and game evidence. They omit private keys, unrevealed links, WebRTC descriptions and conversation. Exported proofs cannot resume signing. Local solo saves can resume on the original device.
