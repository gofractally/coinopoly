# Testing settlement in PsiDE

**Use disposable test tokens in the local VM.** A network installation can transfer real assets. The local test chain creates Alice, Bob, Carol, Door and Other with 100.0000 test PSI each. The shared sandbox also gives Alice and Bob 1,000.00 test CHIPS each. Closing the local server discards the ledger. The wallet in a normal practice game is a score display.

## Open funded games

Choose **Lobby → Funded games → Host game**, select a token, two to four seats and the amount per player. Review the full pot, token ID, issuer and payout rule. Approve the first payment to list the game. Another player selects **Review** and approves the same amount in Wallet. The chain gives the first distinct paying accounts the seats. A rejected payment, changed terms or lost race for the last seat rolls back the entire transaction.

- **While open.** A listing lasts up to one hour. Any depositor may withdraw before it fills. This closes the listing and makes every remaining deposit independently refundable. Up to 64 public tables can be waiting for players or activations. Each account can have eight unresolved paid tables. Table IDs, accounts and payments are public. The chain retains a receipt for each used ID.
- **Once full.** The host selects **Connect players**. The roster is fixed in payment order. Join the connection, select **Ready up** and **Confirm paid seat**. Activation binds the exact paid roster, token, amounts, network, commitments and game keys to one session. It never transfers another ante. The first confirmation locks the session. If players do not all confirm within five minutes, each can obtain their own refund. A disconnected player cannot restore a discarded session key.
- **Recovery.** Reopen Lobby on the same account to see paid tables, or use **Find table by ID**. After activation, retain a signed backup for settlement or dispute. Deposits stop being refundable once the funded game begins.
- **Payout.** All eligible seats divide the whole pot in proportion to final signed cash. A 2 test PSI pot and balances of 1,200 and 800 credits yield 1.2 and 0.8 PSI. A sole eligible survivor receives the pot. Equal shares apply if all eligible balances are zero. Review the final amount and claim it. The dispute, forfeiture and rounding rules below apply.

## Private funded games

1. Open [Alice and Bob](README.md#play-together) on the same preview server. Arrange the tabs side by side. In Alice's tab, click **Invite**, enter Bob's account and choose **PsiDE test wallet** as the table type. Select the token and ante per seat, then send the invitation.
2. In Bob's tab, check the account, token and stake. Choose **Join room**. Select **Ready up** in both tabs. Account invitations need no pasted codes.
3. Wait for the WebRTC and peer checks. Approve each ante separately. The confirmation shows the account, test amount, recipient and session. A refusal leaves that player's funds in their wallet. If only one player paid, the funded seat can recover its deposit after the lobby expires.
4. Take turns, then request exit from both seats. Each player can claim their allocation from the settled room. To test a dispute, start a second game and submit a signed checkpoint from one seat. The other must respond or present newer evidence before the five-minute deadline.
5. Keep the server running until both withdrawals complete. Use Ctrl+C when done. Open [Carol and Door](README.md#play-together) for two more seats. Each test account needs its own tab.

The test harness binds only to 127.0.0.1. Anyone on this computer able to use either URL can select that disposable identity. These local URLs provide no authentication. A one-time browser confirmation forwards the actual approval request from the local Tokens plugin. The launcher uses no external node, local wallet profile or live signer.

## Wallet and Contacts

Check the **issuer**, **token ID** and **decimal places** before agreeing. Different issuers can use the same name. The sandbox offers `psi` (#1, four places) and `alice.chips` (#2, two places). An ante of 2.50 CHIPS commits 250 minimum units to the signed terms. The Wallet plugin supplies the label, precision and issuer for each selected ID.

Public token metadata is available without reading balances. The optional Wallet read request covers balances, pending transfers and accepted or rejected tokens on this device. With permission, Coinopoly lists the first 100 Wallet balances. The choice stays with the individual test identity for the session. Reading balances never authorizes a payment. Every ante gets a separate Wallet prompt.

For a named invitation, the Home client looks up the exact registered account spelling with `host::account_of`. The account number must match the peer identity. Game nicknames cannot substitute for account names. In Home, `contacts.pick` returns one account the player chose. `contacts.suggest` opens Contacts to review an encountered player's account and edit its nickname or decline. A successful result may mean the contact already existed. Coinopoly never receives the address book.

The pinned local lab has Wallet and no installed Contacts service. Preview contact approvals use disposable test entries, separate from the device's Contacts app. The compiled Home client uses the native Contacts plugin when installed. Saving a contact does not fund a seat.

## Funded tables

- Each wallet authorizes an ordered roster of two to four seats. Each seat includes its account number, ephemeral signing key and salted hash-chain commitment. The service derives the table ID from the entire ordered set of terms and a fresh nonce. It uses the chain ID from the native block context.
- In a private room, before opening a payment request the game requires WebRTC readiness. The chain checks deposits and signed evidence. It cannot observe a peer connection or prove that a player stayed online.
- For a private room, the Home plugin composes one transaction containing `oply.prepare`, the wallet-approved `tokens.transfer` and `oply.join`. The service checks sender, token, amount, both addresses, transfer flags, terms, empty data, memo and action adjacency. Each seat can pay once. A failure rolls back the transaction. A direct transfer outside this workflow creates no game credit.
- Token 1 must be native PSI from the PSI issuer with precision four. The service accepts other token IDs when the issuer has irrevocably disabled recall, freezing, cancellation and proxy controls. Cancelled tokens are rejected. The sole proxy exception is the exact game-issued OPLY token described below. The service checks the asset again during deposit and withdrawal.
- A private table begins on the last deposit. If a private lobby stays incomplete for 300 seconds after its first payment, anyone may cancel it and each funded seat may claim its own ante.
- Every move yields a checkpoint signed by every participant. The client verifies game transitions, successive seed reveals, resulting dice and signatures when replaying the exported transcript. The service verifies the compact certificate, the bound roster, credit limits and strictly increasing sequence. It trusts the unanimous signers for the underlying board transition. The project uses `verify-r1.verifySys` directly from the action service.
- A unanimously signed exit settles immediately. Otherwise a participant uses `submit` with the most recent certificate or `respond` to open a claim with equal starting credits before any proof exists. The submitter confirms that claim. The other players use `confirm(session, sequence, hash)` to accept exactly the displayed claim or submit newer evidence. Each newer submission clears older confirmations and resets the five-minute window. A confirmation alone never extends it. Unconfirmed seats at expiry are abandoned and forfeit their shares.
- The block timestamp is authoritative. At or after the deadline no evidence or response is accepted. Anyone can then call `finalize` to record the frozen result. A transaction is required because the chain has no background job for this game.
- The entire pot, including the bank's share and forfeited amounts, is split by the eligible seats' signed cash balances. If every eligible balance is zero they share equally. Integer division uses largest remainders, with lower seat index first on ties. Each eligible seat calls `claim` once to receive its allocation. Ordinary tokens require automatic acceptance at the destination. OPLY uses a beneficiary inbox. A failed withdrawal leaves its allocation claimable.

## Free games and OPLY

The game funds the table. No player receives spendable OPLY on joining, and no player authorizes a payment or accepts token terms to enter. Both historical faucet entry points reject requests.

Use `enroll(terms, rounds)` for PoWeR Play or `enroll(terms, rounds + 128)` for free OPLY without work. All participants must register the same mode. The wire values `token = 0` and `ante = "100000"` identify a virtual pool of 1,000.00 OPLY per seat. No wallet payment is made. Opening or accepting the token does not mint it. A funded game using the actual OPLY ID only redistributes its deposits and never counts for rank.

Two to four different accounts must enroll matching terms and a schedule of 1–32 rounds. Every roll needs one distinct post-roll state hash and, in ranked mode only, an independent proof from every enrolled account. Every seat must sign the same completion certificate. An early exit, failed lobby, incomplete match or dispute earns no game allocation and has no leaderboard effect. Only verified PoWeR Play matches change standings. The service authenticates accounts, signatures and work. It cannot prove separate human control or independently reconstruct an honest match from the hashes. Colluding account owners could sign fabricated states and perform the required work.

Coinopoly funds a virtual pool of 1,000.00 OPLY per seat. Each participant must finish every scheduled turn and sign the completed game. A full game lasts at least 600 seconds by chain time and at least 10 rounds, each with a turn per player. The bank buys back assets at closing. The pool is divided in proportion to final net worth. Leftover hundredths go to the largest fractional remainders in seat order. The service places each share in that player’s Coinopoly inbox. An abandoned or shorter game releases its allocation without issuing tokens, debiting players or changing scores.

Only a qualifying PoWeR Play finish adds your allocation minus 1,000.00 to your public score. At a two-player table, 1,200 and 800 in closing net worth earn 1,200 and 800 OPLY. With PoWeR Play their scores change by +200 and −200 respectively. Without PoWeR Play both scores stay unchanged.

The signed schedule covers each distinct roll in order. The completion domain uses game bits 0 with empty work vectors for unranked OPLY, and 13 for PoWeR Play. A short match signs zero payout weights. Settlement credits eligible inboxes and scores atomically, with delivery bits set only for positive amounts. Delayed retries cannot pay a sealed short result. No player balance is required to play.

### Issuer terms

Wallet links to `/token/oply/terms` or `/token/<id>/terms` at the issuer. The query service bundles the Psibase Tokens terms module and its native approval scripts under the license in `services/terms/LICENSE.txt`. It reads the real supply and issuer powers from Tokens, and publishes the issuer text at `/token/terms.txt`. Keep the game, listing and issuer copies identical. The in-game checkbox confirms the current screen. The native record persists independently of the page. It does not record a version hash. A material future change should add a separate versioned agreement before taking effect.

Transfers remain enabled for gifts. The hook blocks @ex, not every possible counterparty or off-platform arrangement. Never offer prizes, redemption, stakeable benefits or paid access for OPLY.

### Wallet and leaderboard

- `openOply` initializes `oply` under issuer `@oply` with two decimals, display name **OPLY · Coinopoly** and a chain-assigned token ID. The browser's `acceptOply()` initializes it if needed and requests Wallet acceptance. A new acceptance starts in Ask mode. It does not authorize outgoing payments.
- `sendOply(user, amount)` requests a Wallet transfer to the recipient's OPLY inbox. A player can receive before accepting the token. The native address uses trustee `oply`, beneficiary equal to the recipient, kind 16 and tag zero. Only the beneficiary can withdraw. `oplyInbox()` reports the amount and `collectOply()` requests its withdrawal to the wallet. A separately funded table claim requests withdrawal of the exact payout in the same transaction as delivery. Unrelated gifts remain untouched. A declined approval leaves the underlying claim available.
- The local VM shows the bundled game icon. It lacks the native Files service. A network supporting Files can store the exact `assets/oply.png` content under `bafkreiet2dzckyfudn2bxf2ymvo2c6mujh4vteibd5m2funzxxerz4yw54` and then invoke `iconOply`. The service fixes the content ID and calls Tokens' `setIcon`. Callers cannot substitute another image.
- The Tokens service invokes `onTransfer` for OPLY. Only Tokens can invoke the hook, and the game checks the exact issuer-bound token ID. It rejects `@ex` as sender, trustee or beneficiary on either side. Tokens handles payment authorization. The transfer hook never writes scores.
- At the final successful and eligible PoWeR Play `attest`, the service updates every participant’s signed net in table 5. For each player it adds the rounded payout in hundredths less 100,000, then increments the completed game count. The deltas sum to zero. Replaying the same settled result changes nothing. Ties and losses remain visible.
- Sending, receiving, collecting, burning, accepting and withdrawing OPLY have no effect on the index. Neither do deposits or withdrawals, other currencies, bot games, anonymous tables or partial proof batches.
- `leaderboard(after = "", first = 25)` returns `rows`, `next` and the caller’s `me` row. Each row has `user`, a numeric account ID string `account`, signed integer hundredths string `units`, decimal string `net` and integer `games`. Results sort by descending net with ascending account number for ties. Pass the opaque `next` cursor to continue, at most 100 rows per page. If no games have settled for an account, its own result has zero games and zero net and it has no public row.
- The native transfer proxy requires a token with issuer powers. OPLY uses only the transfer proxy and issuer visibility. The game offers no arbitrary issuer debits, freeze or cancellation actions. Review the issuer's upgrade authorities as well as the code. Other tokens named OPLY receive no exception to the standard asset checks.

## Wire format

All hashes and keys below are lowercase hexadecimal. Account IDs and token quantities use unsigned decimal strings. Message digests use SHA-256 of the UTF-8 text shown below, without a newline. Lists use commas in seat order.

```text
cryptopoly/session/v1|network|accounts|token|ante|keys|commitments|nonce
cryptopoly/v1|session|sequence|hash|balances|closing
cryptopoly/completed/v2|session|rounds|13|hash|balances|rolls|windows|nonces
```

Each seat signs the second message with ECDSA P-256 and SHA-256. The canonical signature contains 64 bytes of raw r and low s. Keys are compressed 33-byte points. The final flag is 1 for exit and 0 otherwise. The browser adapter maps the proof's `final` field to `closing`. Sequence zero is reserved for the equal starting balances.

For a free completion the seats also sign the third message with the same signature conventions. For `n` players, `rolls` contains `rounds × n` signed state hashes in turn order. Both `windows` and `nonces` contain `rounds × n × n` entries, up to 512. Slot `index × n + seat` belongs to the miner in that roster position on the given roll. Indices and seats start at zero. Each challenge includes the numeric account of that miner. Compute SHA-256 of the following UTF-8 bytes.

```text
cryptopoly/power/v1|session|postRollHash|index|account
```

The 64-bit nonce has the index in the high eight bits, the first four challenge bytes in big-endian order in the next 32 bits, and a 24-bit search counter. The high byte identifies the roll, even for slots above 255. The PoWeR Play ticket uses the miner’s numeric account. The game requires 13 leading zero bits, about 8,192 attempts per account per roll on average. Elapsed time varies with hardware and luck.

The disposable ledger uses 420-second windows measured from chain time, a fixed ticket difficulty of 14 and a synthetic seed equal to SHA-256 of `cryptopoly/pwp/fixture/v1|network|window`. The service runs the reference computation in `services/power.rs`. No fixture share is submitted for native PSI.

## Before use outside the sandbox

The ordinary bundle takes no chain parameter. The UI asks the Coinopoly plugin for the chain bound by Home. The plugin checks network-bearing terms against `host::chain()` before opening Wallet and the service rechecks them against `StatusRow.chainId` before registering a table. Signed games, chat preferences and cached deposits stay tied to the original chain. Reopen the view when changing networks.

Never point the test harness at real users. A live deployment needs reviewed account authorities for escrow, a verified asset policy, deployed action and query services, Wallet integration and independent review of signing and settlement rules.

Plan for durable evidence storage and deadline monitoring before relying on a five-minute window. The test environment assumes reachable peers and a user who can respond during a dispute. A participant may disconnect or withhold a reveal before a new checkpoint is signed. In that case only previously signed progress can be enforced. Losing contact or missing the deadline can forfeit an otherwise valid position. The design has no automatic adjudication of who caused a disconnect.

## Optional native PoWeR Play integration

The standard bundle disables mining and accepts free OPLY games without work. Run `node tools/power-mode.mjs --power-play --out ../coinopoly-power` for an integration build with the reviewed service, or use `--disposable-lab` for the synthetic work tests in an isolated VM. Neither option selects a chain.

The `--power-play` option in `tools/power-mode.mjs` adds the supplied `tools/optional/pwp/contract.json` schema and enables the native work path in the game and service. The offline dependency check compares local schemas only. The integration needs the reviewed `PowerPlay.psi` service on that network. The service compares the installed `pwp` WebAssembly SHA-256 to `480f0e8a013f5825ebe1c4d182471cd13e7a4aeca243db271d1a71fe63777d4a`. A different binary requires review and a fresh build. The game expects a round denominated in native PSI token 1.

1. Read `workRound()` or `workRound(window)` from the client. They use the pinned service's `workRound` and `workAt` methods. Only current or still-open previous rounds can accept new work.
2. Let `scope` be the raw SHA-256 of the ASCII string `coinopoly/miner/v1|session|index|account` using the lowercase hex session, zero-based decimal roll index and unsigned decimal account number. Use the challenge described above. Derive the ticket seed by SHA-256 over the prefix `powerplay/app-ticket/v1` followed by a zero byte, the raw round seed, the app account number in eight little-endian bytes, the raw scope and raw challenge digest. The round program still comes from the original round seed.
3. Each enrolled miner submits `prove({session,index,hash,window,nonce})` within the acceptance window. The game calls `pwp.proveWork`. A valid game proof may give zero native weight. For positive weight it calls `pwp.awardWork` with only the authenticated miner as recipient in that same transaction. Failure rolls back both operations. The service derives the seat from the caller. It stores one receipt per game, roll and miner. The query reports the combined slot as `shares[].index`. An exact retry returns the recorded weight without adding it again.
4. `attest` still checks every recorded proof for the separate OPLY distribution. The `winners` view reports top game scores only. The legacy `award` method returns zero on native builds and cannot change a beneficiary. If an older native installation has unallocated pooled work, settle it under its original rules before an upgrade. New and old native tickets are incompatible.
5. Use PoWeR Play to collect after a window and its following window have closed. The funded pot, accepted work across the whole round and whole-unit rounding determine payment. A miner keeps weight already credited even if a game never settles. Unsubmitted or expired proofs have no credit.

Neither project generation nor the test suite connects to a live chain or pays out real PSI.
