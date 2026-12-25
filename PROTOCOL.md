# Playing and verifying a match

**Solo** signs for two to four seats on one device. **WebRTC practice** connects two independent browsers. Both use simulated stakes. **PsiDE test wallet** uses disposable balances on the shared local test ledger. This release cannot move live PSI.

## Connect before accepting the ante

1. Choose **New game → Host**. Set a display name, piece, table type, turn idle timeout, ante and token. Send the private invite to the other player using a trusted channel. Connection codes can reveal network details.
2. On the second browser choose **New game → Join**, pick a piece, select the same table type and paste the invite. Return the answer to the host. The host pastes it and checks the connection.
3. Both browsers open an ordered WebRTC data channel and exchange fresh challenges. Each must return a valid signature with its registered seat key. Compare the table IDs, names, pieces, antes and rounds before proceeding.
4. Each player accepts separately. A fresh round trip checks the channel again immediately before accepting. A test wallet also checks the account, chain, token, amount and table. Play starts after both approvals, both deposits in a funded match, and two signatures on the starting position.

The default connection uses local ICE candidates with no signaling service or third-party relay. Start with two browser windows on the same machine or local network. Chrome on localhost was tested. Firewalls and some NATs can prevent a direct connection. A host integrating the library can set its own RTCPeerConnection `iceServers` on both peers. A failed check leaves the ante unavailable.

**Choosing pieces.** Lambo, Pizza, Doge and Rocket are unique within each game. The host keeps the first choice. If both players pick the same piece, the guest gets the first unused piece in that order. Computer opponents take the remaining pieces in order. The lobby shows each assignment before anyone accepts. Pieces do not change the dice, fees or payouts.

**Both players must use the same board.** The game fixes its market-cap snapshot before play. The 27 networks occupy nine color groups of three, starting with BitShares, Hive and EOS. The first signed state commits to all 40 spaces, including market data, ordering, prices, rents, color groups and board version. It also commits to the fee schedules for four exchanges and two mining pools. The rules calculate fees from the agreed board and game state. An actor cannot supply a fee in a move. The WebRTC challenge includes the starting state's hash. Even one changed price, fee or piece assignment blocks the connection check before either player can pay.

Use the shared sandbox for wallet tests. Independent PsiDE previews have separate ledgers. The test fixture supplies PSI. One whole test PSI is 10,000 indivisible units. Other available tokens are selected by numeric token ID and use ante amounts in indivisible units. All players use the same token and ante.

## How the dice and signatures work

New elimination games set `openingRoll: true` in the invitation and signed genesis state includes the initial order phase, empty roll history for each seat and the doubles count. Every opening roll, tie-break and bonus roll uses the usual signed roll action and advances the same sequence. The resulting `order` holds stable seat indices. No key, account, piece or payout changes seats. A proof from before this rule uses the original order and dice rules. Signal adjustments are deterministic functions of public signed state.

Each seat creates an ephemeral P-256 key with Web Crypto. A separate random 32-byte seed and random 32-byte salt start a chain of 256 SHA-256 links. Only the final commitment is published at setup. At each roll every seat reveals one preimage of its last commitment. Each device verifies those links before calculating the dice. A player cannot choose a different preimage for an unfavorable result in the ordinary protocol.

The input to SHA-256 includes the session, previous dice digest, previous pair of dice, zero-based roll number and every seat's new reveal in seat order. The first roll uses the session as its previous digest and two zeros for its previous pair. Bytes 252 through 255 are skipped. Each of the first two remaining bytes modulo six plus one gives a die. The renderer receives those two values after validation. Animation timing has no effect on gameplay.

The actor proposes an action against the preceding signed hash. Both browsers run the same rules, verify each contribution and sign the resulting state. The sequence advances on every action, including bids and offers. The browser keeps the latest fully signed checkpoint. A proposal without the second signature cannot displace it.

Staking uses game credits. A `stake` move locks half the network's price and increases its `level` by one, up to two. An `unstake` move releases one level and returns 80% of that stake. Both moves include the space ID. The rules derive their costs and refunds, and players sign the changed balances and levels. Exchanges and pools cannot be staked.

A peer can still stop responding after learning a roll. The result does not become a signed checkpoint in that case. Players can settle the last agreed checkpoint through the response window. A connected player who chooses to stop and later responds on-chain can still receive a share. This protocol does not prevent strategic aborts. It does not provide an always-online watcher.

## Exiting and recovering

**Cooperative exit.** Both players must agree to close. Either can request it and the recipient may decline. The closing certificate signs the current balances and an explicit final flag at the next sequence. The host submits the certificate. Either account can retry submission. Each wallet claims its own proceeds. The scheduled end sells all holdings first. An early agreement uses current cash balances.

**Disputed exit.** Submit the highest fully signed checkpoint you have. If play never started after all deposits, respond using the initial equal balances. Each other seat must respond on-chain or submit a newer checkpoint before the deadline. Simply signing an earlier move does not register a response. A strictly newer checkpoint starts another 300 seconds on the test ledger. Earlier responses remain recorded. Duplicate evidence and responses cannot extend the window. An all-seat closing certificate can settle during an open window. After the window, finalize and claim. Seats that never responded receive zero. An unfilled table has a separate 300-second cancellation period after which deposited players can recover their own ante.

**Payouts.** Divide the full pot in proportion to eligible cash balances. This distributes bank funds and forfeitures as well. For example, a 2.0000 PSI pot with balances 900 and 700 pays 1.1250 and 0.8750 PSI. The calculation uses integer token units and awards leftover units to the largest fractional remainders, breaking ties by seat order. If every eligible seat has zero credits, split equally among those seats.

**Backups.** The browser attempts to save one public checkpoint per funded session in local storage before paying and after each agreement. Export a file as well. No private keys, unrevealed random links, wallet credentials or WebRTC descriptions are included. Backups do include account IDs, display names, public keys, moves and signatures. Recovery on the same test ledger with the matching account supports settlement only. Keep the original window open to continue playing. Closing the disposable ledger discards its balances. A backup cannot recreate that ledger.

The app checks open sandbox rooms every 20 seconds while running. Refresh manually after an interruption. The ledger's block time governs disputes. Browser suspension, clock changes or loss of connectivity can delay the displayed countdown. Practice disputes use the local browser clock for demonstration only.

## Integrating the browser modules

Use a secure context with Web Crypto. The following example takes an entire solo turn through the signed rules engine.

```js
import { practice, verifyProof } from './src/protocol.js'
import { botAction } from './src/engine.js'

const match = await practice({ names: ['Alice', 'Bot'], piece: 3, ante: 5, maxRounds: 8 })
await match.play({ type: 'roll' })
while (match.state.turn === 0 && match.state.phase !== 'over') {
  await match.play(botAction(match.state))
}
const checkpoint = match.export()
const verified = await verifyProof(checkpoint, match.sessionId)
console.log(verified.sequence, verified.balances)
```

Use numeric `piece` IDs 0 for Lambo, 1 for Pizza, 2 for Doge and 3 for Rocket. Omit the option to request Lambo. The example above gives Alice Rocket and the bot Lambo. Read the assigned IDs from `match.pieces` in seat order. The same list is exported in `meta.pieces`, signed in the initial state and checked during replay.

For a two-browser session, create `peer(options, {onChange})` on each device. Set `name` and `piece` on both and `token`, `ante`, `maxRounds` on the host. Supply `escrow: window.cryptopolyEscrow` on both sides for the shared PsiDE sandbox. Exchange the strings returned by `await host.invite()` and `await guest.join(invite)`, then call `await host.connect(answer)`. Wait for the `ready` event. Each user calls `accept()` for practice or `fund()` for the sandbox. On `start`, `move` and `exit`, read `state` and `evidence`. Only `state.actor` can submit a move. Call `play({type:'roll'})` without dice. Use `exit()` to request or agree to exit and `declineExit()` to decline a request.

Use `dispute()` to submit the local checkpoint or record a response. Use `submit(bundle)` for a newer exported file. In the sandbox use `refresh()`, `settle()`, `finalize()`, `claim()` and `cancel()` for the corresponding escrow operations. Use `backups()` to list saved records and `await recover(bundle, escrow, {onChange})` to open a settlement session. Close unused sessions with `close()`.

### What verification proves

`verifyProof(bundle, expectedSession)` replays the entire signed history and returns the compact proof, or throws. Supply the session ID from an independent trusted source when verifying another person's file. Without it, verification establishes internal consistency only. A signed file alone cannot prove a deposit, the absence of a later checkpoint or a withdrawal.

The Rust service checks ordered signatures, balances, sequence and closure against the escrowed roster. It relies on unanimous signatures for game validity. The browser replay separately checks the rules and dice. Each game uses lowercase hexadecimal bytes, UTF-8 text, unsigned decimal integers, and comma-separated lists in seat order. The session is SHA-256 of the first line below. P-256 signs the second line with SHA-256. The flag is 0 for an ordinary checkpoint or 1 for a cooperative close.

```text
cryptopoly/session/v1|network|accounts|tokenId|anteUnits|compressedKeys|commitments|nonce
cryptopoly/v1|session|sequence|hash|balances|flag
```

Public keys in the terms use compressed 33-byte encoding. The file includes uncompressed public keys for browser import. Signatures use 64 raw bytes in r and s order with low s. The state hash commits to the previous hash, action, rules state, dice digest and current commitments. See `src/receipts.js` for the exact encoding.

The signed field `boardHash` is SHA-256 of the UTF-8 string `cryptopoly/board/v1|` followed by the canonical JSON encoding of `{version: BOARD_VERSION, board: BOARD, groups: GROUPS}`. Object keys sort lexicographically and array order is preserved. Proof replay recomputes this value from the installed game files. Keep the game version that created a backup if you need to verify or recover it after a board update. The compact settlement certificate can still be checked against its original escrow without loading the board.

## Checks

Run the protocol tests with a recent Node.js. The optional browser script requires Chrome and `playwright-core` available to Node. It pairs two browsers with different prices, exchange fees, mining multipliers and piece assignments in four separate trials. Each trial must fail before payment, and each altered board must reject a proof from the original board. Passing the SDK and a compiled release also exercises the actual PsiDE client plugin and service in one disposable VM. The script approves only its own local fixture payments and advances the VM clock for the response-window test.

```sh
node --test tests/protocol.test.mjs
node tests/protocol-browser.mjs
node tests/protocol-browser.mjs "$PSIDE_SDK" "$CRYPTOPOLY_RELEASE"
```

To exercise the rendered controls, launch a fresh disposable test server with `node tools/sandbox.mjs "$PSIDE_SDK" "$CRYPTOPOLY_RELEASE" 4873`. In a second terminal run `node tests/protocol-ui.mjs 4873`. This test accepts only the expected localhost test-wallet dialogs for Alice and Bob. It plays one round, declines the first exit request, agrees to a second, reloads the guest browser, recovers the game, claims both test payouts and checks the saved proof. An optional second argument names a folder for screenshots.

Use `node tests/protocol-ui.mjs 4873 --dispute` on a disposable instance to test the dispute screen instead. The host reloads an exported initial checkpoint after a turn and the guest submits newer evidence. The script checks that both browsers display the same updated estimates, and stops with the five-minute window open. The separate VM test above advances test time through finalization.

## Ongoing games

The current table signs an idle timeout and uses zero for the internal round limit. A round counts a pass through the active seats. Play ends when one player remains or the table agrees to close. Old fixed-length proofs retain their original rules. Before the current 256-roll sequence runs out, each seat supplies a new commitment in the signed history. No private seed is exchanged.

The chat and pause requests travel over the peer channel. Only a sent message by the acting player or a new decision resets inactivity. In practice an expired action rolls, auctions, passes, declines or ends as appropriate. In wallet play the idle warning alone never proposes a move. Each offer has a separate 30-second clock and expires by a regular decline from the recipient. Both peers can pause together. The response window for a ledger dispute cannot be paused. A sleeping, closed or modified client can delay a response. No browser can take another seat's signature or force an on-chain forfeiture by asserting its own clock.
