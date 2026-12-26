# Testing settlement in PsiDE

**This build uses disposable test tokens.** No live service has been installed. The local test chain creates Alice, Bob, Carol, Door and Other with 100.0000 test PSI each. The shared sandbox also gives Alice and Bob 1,000.00 test CHIPS each. Closing the local server discards the ledger. The wallet in a normal practice game is a score display.

## Run a funded table in the sandbox

On the development Mac, keep `Open Coinopoly Sandbox.command` beside `Coinopoly-PsiDE.zip`. The launcher checks the ZIP digest, unpacks the verified build in a temporary directory and starts one local PsiDE ledger. It opens separate Alice and Bob tabs in your default browser. If the SDK moved, set `CLPSI_PSIDE_SDK` to the folder containing `native-profile.mjs`, `live.mjs` and `sdk/`.

1. Arrange the tabs side by side. In Alice's tab, click **Invite**, enter Bob's account and choose **PsiDE test wallet** as the table type. Select the token and ante per seat, then send the invitation.
2. In Bob's tab, check the account, token and stake. Choose **Join room**. Select **Ready up** in both tabs. Account invitations need no pasted codes.
3. Wait for the WebRTC and peer checks. Approve each ante separately. The confirmation shows the account, test amount, recipient and session. A refusal leaves that player's funds in their wallet. If only one player paid, the funded seat can recover its deposit after the lobby expires.
4. Take turns, then request exit from both seats. Each player can claim their allocation from the settled room. To test a dispute, start a second game and submit a signed checkpoint from one seat. The other must respond or present newer evidence before the five-minute deadline.
5. Keep the server running until both withdrawals complete. Use Ctrl+C when done. Visit the same local server at `/carol` and `/door` for two more seats. Each test account needs its own tab.

The test harness binds only to 127.0.0.1. Anyone on this computer able to use either URL can select that disposable identity. These local URLs provide no authentication. A one-time browser confirmation forwards the actual approval request from the local Tokens plugin. The launcher uses no external node, local wallet profile or live signer.

## Wallet and Contacts

Check the **issuer**, **token ID** and **decimal places** before agreeing. Different issuers can use the same name. The sandbox offers `psi` (#1, four places) and `alice.chips` (#2, two places). An ante of 2.50 CHIPS commits 250 minimum units to the signed terms. The Wallet plugin supplies the label, precision and issuer for each selected ID.

Public token metadata is available without reading balances. The optional Wallet read request covers balances, pending transfers and accepted or rejected tokens on this device. With permission, Coinopoly lists the first 100 Wallet balances. The choice stays with the individual test identity for the session. Reading balances never authorizes a payment. Every ante gets a separate Wallet prompt.

For a named invitation, the Home client looks up the exact registered account spelling with `host::account_of`. The account number must match the peer identity. Game nicknames cannot substitute for account names. In Home, `contacts.pick` returns one account the player chose. `contacts.suggest` opens Contacts to review an encountered player's account and edit its nickname or decline. A successful result may mean the contact already existed. Coinopoly never receives the address book.

The pinned local lab has Wallet and no installed Contacts service. Preview contact approvals use disposable test entries, separate from the device's Contacts app. The compiled Home client uses the native Contacts plugin when installed. Saving a contact does not fund a seat.

## Build and reproduce

Use the PsiDE kit with the `service-v1` Cargo profile and a recent Node.js (22.13+). From the source folder, set `CLPSI_PSIDE_SDK` to the absolute path of the matching prepared kit. Choose a new build directory outside the source tree.

```sh
sdk="$CLPSI_PSIDE_SDK"
node "$sdk/pside.mjs" deps check .
node "$sdk/pside.mjs" build . --out ../Coinopoly-build
node "$sdk/pside.mjs" verify ../Coinopoly-build --report json
node tests/escrow.mjs "$sdk" ../Coinopoly-build
node tests/accounts.mjs "$sdk" ../Coinopoly-build
node tests/token.mjs "$sdk" ../Coinopoly-build
node tests/cpl.mjs "$sdk" ../Coinopoly-build
node tools/sandbox.mjs "$sdk" ../Coinopoly-build
```

Visit `http://127.0.0.1:4873/alice` and `http://127.0.0.1:4873/bob`. Pass another port as the last argument if needed. The sandbox loads services and schemas from the build directory, then uses PsiDE's preview compiler for the current UI. Restart it to see page changes. Rebuild the release after changing a Rust component. The browser IDE can open this same folder or the extracted `source/` tree from the release. Check the compiled actions in Application → Services → @cryptopoly → API docs.

In the updated editor, build the project, choose **Reset → Reset + CHIPS**, then **Peer → @bob** while signed in as Alice. Reset starts a fresh disposable ledger. Use the same invitation steps above. With Chrome and Playwright Core, run `node tests/pside-peer.mjs "$sdk"` to exercise two real previews. The test instruments a temporary source copy to find controls inside the isolated frames. It uses browser clicks to check balance permission, an invitation, consent, chat, a test contact, both Wallet approvals and the first signed roll. Set `CRYPTOPOLY_SCREENSHOTS` to an existing directory to save the steps.

The integration test executes the compiled action and query services and the Home client with the pinned local Tokens, Transact and verify-r1 services. It advances the test chain's block clock to check both boundaries of the 300-second window. It checks declined payments, duplicate-deposit rollback, forged or stale checkpoint rejection, later evidence, exit consent, non-response, failed lobbies, withdrawals, rounding and conservation. To include two real WebRTC browsers, run `node tests/protocol-browser.mjs "$sdk" ../Coinopoly-build` with Chrome and `playwright-core` available.

## Funded tables

- Each wallet authorizes an ordered roster of two to four seats. Each seat includes its account number, ephemeral signing key and salted hash-chain commitment. The service derives the table ID from the entire ordered set of terms and a fresh nonce. It uses the chain ID from the native block context.
- Before opening a wallet request the game requires WebRTC readiness. The chain checks deposits and signed evidence. It cannot observe a peer connection or prove that a player stayed online.
- The Home plugin composes one transaction containing `cryptopoly.prepare`, the wallet-approved `tokens.transfer` and `cryptopoly.join`. The service checks sender, token, amount, both addresses, transfer flags, terms, empty data, memo and action adjacency. Each seat can pay once. A failure rolls back the transaction. A direct transfer outside this workflow creates no game credit.
- Token 1 must be native PSI from the PSI issuer with precision four. The service accepts other token IDs when the issuer has irrevocably disabled recall, freezing, cancellation and proxy controls. Cancelled tokens are rejected. The sole proxy exception is the exact game-issued OPLY token described below. The service checks the asset again during deposit and withdrawal.
- `tests/accounts.mjs` checks account resolution, mismatched contact rejection, Wallet grants and a complete test CHIPS payment, signed settlement and withdrawal through the compiled client. On an independent disposable chain, `tests/token.mjs` checks unsupported assets, missing and mismatched payments, rollback and withdrawals directly against the compiled service.
- The table begins on the last deposit. If a lobby stays incomplete for 300 seconds after its first payment, anyone may cancel it and each funded seat may claim its own ante.
- Every move yields a checkpoint signed by every participant. The client verifies game transitions, successive seed reveals, resulting dice and signatures when replaying the exported transcript. The service verifies the compact certificate, the bound roster, credit limits and strictly increasing sequence. It trusts the unanimous signers for the underlying board transition. The project uses `verify-r1.verifySys` directly from the action service.
- A unanimously signed exit settles immediately. Otherwise a participant calls `submit` with the latest certificate or `respond` to open against equal initial credits when there is no certificate. Each participant must appear by submitting valid newer evidence or responding before the deadline. A response preserves eligibility across subsequent evidence upgrades. A repeated or older certificate is rejected. A valid newer checkpoint starts a fresh 300 seconds. An ordinary response leaves the deadline unchanged.
- The block timestamp is authoritative. At or after the deadline no evidence or response is accepted. Anyone can then call `finalize` to record the frozen result. A transaction is required because the chain has no background job for this game.
- The entire pot, including the bank's share and forfeited amounts, is split by the eligible seats' signed cash balances. If every eligible balance is zero they share equally. Integer division uses largest remainders, with lower seat index first on ties. Each eligible seat calls `claim` once to receive its allocation. Ordinary tokens require automatic acceptance at the destination. OPLY uses a beneficiary inbox. A failed withdrawal leaves its allocation claimable.

## Free games and OPLY

Issue 1,000.00 OPLY to your own inbox with `faucetOply()`. The action creates the token on first use and debits the issuer’s unissued supply. It takes no recipient, amount, deposit, proof or game ID. An authenticated player can repeat it on demand. The app itself and `@ex` cannot receive grants. Wallet collection is a separate approval. Faucet issuance works independently of PoWeR Play.

Ranked enrollment uses `enroll(terms, rounds)`. The wire values `token = 0` and `ante = "100000"` identify a virtual pool of 1,000.00 OPLY per seat. No wallet payment is made. Opening or accepting the token does not mint it. A funded game using the actual OPLY ID only redistributes its deposits and never counts for rank.

Two to four different accounts must enroll matching terms and a schedule of 1–32 rounds. Every roll needs one distinct post-roll state hash and an independent proof from every enrolled account. Every seat must sign the same completion certificate. An early exit, failed lobby, incomplete match or dispute earns no game allocation and has no leaderboard effect. The game only offers rewards to multiplayer participants. The service authenticates accounts, signatures and work. It cannot prove separate human control or independently reconstruct an honest match from the hashes. Colluding account owners could sign fabricated states and perform the required work.

The service verifies the disposable lab's proofs in batches of eight. Resubmitting the same certificate resumes verification. Only a fully verified certificate can settle the table. The final cash balances determine the split of the nominal pool by the same remainder rule as a funded table. Each player can claim their allocation once. Free OPLY is issued from the native unissued supply directly into the player's beneficiary inbox at claim time. It never uses another game's escrow. The game result counts as soon as the service settles it. A player cannot hide a loss by declining or delaying a claim.

### Wallet and leaderboard

- `openOply` initializes `cryptopoly.oply` under issuer `@cryptopoly` with two decimals, display name OPLY and a chain-assigned token ID. The browser's `acceptOply()` initializes it if needed and requests Wallet acceptance. A new acceptance starts in Ask mode. It does not authorize outgoing payments.
- `sendOply(user, amount)` requests a Wallet transfer to the recipient's OPLY inbox. A player can receive before accepting the token. The native address uses trustee `cryptopoly`, beneficiary equal to the recipient, kind 16 and tag zero. Only the beneficiary can withdraw. `oplyInbox()` reports the amount and `collectOply()` requests its withdrawal to the wallet. The game claim requests withdrawal of the exact payout in the same transaction as delivery. Unrelated gifts remain untouched. A declined approval leaves the underlying claim available.
- The local VM shows the bundled game icon. It lacks the native Files service. A network supporting Files can store the exact `assets/oply.png` content under `bafkreiet2dzckyfudn2bxf2ymvo2c6mujh4vteibd5m2funzxxerz4yw54` and then invoke `iconOply`. The service fixes the content ID and calls Tokens' `setIcon`. Callers cannot substitute another image.
- The Tokens service invokes `onTransfer` for OPLY. Only Tokens can invoke the hook, and the game checks the exact issuer-bound token ID. It rejects `@ex` as sender, receiving trustee or receiving beneficiary. The same restriction remains for any historical CPL token. Tokens handles payment authorization. The transfer hook never writes scores.
- At the final successful `attest`, the service updates every participant’s signed net in table 5. For each player it adds the rounded payout in hundredths less 100,000, then increments the completed game count. The deltas sum to zero. Replaying the same settled result changes nothing. Ties and losses remain visible. The former holding index stays reserved and is ignored.
- Sending, receiving, collecting, burning, accepting and minting OPLY have no effect on the index. Neither do deposits or withdrawals, other currencies, bot games, anonymous tables or partial proof batches.
- `leaderboard(after = "", first = 25)` returns `rows`, `next` and the caller’s `me` row. Each row has `user`, a numeric account ID string `account`, signed integer hundredths string `units`, decimal string `net` and integer `games`. Results sort by descending net with ascending account number for ties. Pass the opaque `next` cursor to continue, at most 100 rows per page. If no games have settled for an account, its own result has zero games and zero net and it has no public row.
- The native transfer proxy requires a token with issuer powers. OPLY uses only the transfer proxy and issuer visibility. The game offers no arbitrary issuer debits, freeze or cancellation actions. Review the issuer's upgrade authorities as well as the code. Other tokens named OPLY receive no exception to the standard asset checks.

`tests/cpl.mjs` exercises two and four enrolled accounts, partial verification, invalid work, tied winners, repeatable free minting, one-time game claims, transfers, custody, withdrawals, ranking and escrow isolation. The public vectors in `tests/cpl-vectors.mjs` use test certificates and actual work shares over synthetic state hashes.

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

`shared/cryptopoly_types.rs` pins `ALLOWED_NETWORK` to `PSIDE_FIXTURE`. Both the Rust service and the plugin enforce the pin. The browser checks `info().sandbox` separately. Never point the test harness at real users. A live deployment needs reviewed account authorities for the escrow, a verified chain and asset policy, deployed action and query services, fresh wallet integration and independent review of the signing and settlement rules. The network pin alone is insufficient.

Plan for durable evidence storage and deadline monitoring before relying on a five-minute window. The test environment assumes reachable peers and a user who can respond during a dispute. A participant may disconnect or withhold a reveal before a new checkpoint is signed. In that case only previously signed progress can be enforced. Losing contact or missing the deadline can forfeit an otherwise valid position. The design has no automatic adjudication of who caused a disconnect.

## Generate a chain-specific project for review

Keep the original folder intact. Set `CHAIN_ID` to the destination network's independently confirmed 64-digit hexadecimal ID. Choose a new sibling folder with an existing parent. The generator rejects an existing destination, the fixture ID, the practice ID, symbolic links and a destination inside the source tree.

```sh
node tools/target-network.mjs --chain-id "$CHAIN_ID" --out ../Coinopoly-network
node "$CLPSI_PSIDE_SDK/pside.mjs" build ../Coinopoly-network --out ../Coinopoly-network-build
node "$CLPSI_PSIDE_SDK/pside.mjs" verify ../Coinopoly-network-build
node tests/network-target.mjs "$CLPSI_PSIDE_SDK" ../Coinopoly-network-build
```

The first command writes an independent source tree with updated Rust and browser network constants, wallet disclosure labels and review metadata. The final check runs the generated build in the mismatched local test environment and verifies that no Wallet request or asset movement occurs. The build includes `@cryptopoly`, its `@cryptopoly+1` query service and the Home client plugin. The game, Home plugin and escrow service all enforce their own network checks. The Home plugin checks its host's chain before opening Wallet. Installing only the page would leave the ledger unavailable. Verify that all service authorities, dependency schemas, token policies and network-specific approval screens have been reviewed before considering a service installation.

A successful rebuild verifies the files. It cannot confirm that the selected chain exists, its contracts are compatible, its token has transferable value or the application is ready for real-money play. The source release includes no chain credentials, deployment step or automatic instruction to publish. Run fixture tests against the original project. A generated build correctly refuses the fixture's payment requests.

For the editor's interactive check, choose **Test UI** or run `node tests/pside-home.mjs "$CLPSI_PSIDE_SDK" ../Coinopoly-build` with Chrome and Playwright Core. It reads the compiled client plugin as Alice and Bob, imports the source, runs the editor build and exercises the same 16 Home steps. The browser check confirms the initial test balance and account switch through the editor controls. Some Playwright versions inject a service-worker registration override into sandboxed frames when launched with worker blocking. That override can raise an unrelated browser error in the stock command wrapper. The supplied browser check restricts HTTP traffic to the local editor and uses Chromium's default worker policy.

## Optional native PoWer Play integration

A chain-specific build disables reward games unless explicitly enabled at generation. A network with the reviewed PoWer Play extension can be targeted separately for integration testing.

```sh
node tools/target-network.mjs --chain-id "$CHAIN_ID" --power-play --out ../Coinopoly-work
node "$CLPSI_PSIDE_SDK/pside.mjs" deps check ../Coinopoly-work --source ../Coinopoly-work
node "$CLPSI_PSIDE_SDK/pside.mjs" build ../Coinopoly-work --out ../Coinopoly-work-build
node tests/network-target.mjs "$CLPSI_PSIDE_SDK" ../Coinopoly-work-build
```

This adds the supplied `deps/pwp/contract.json` schema and enables the native work path in the game and service. The offline dependency check compares local schemas only. The integration needs the reviewed `PowerPlay.psi` service on that network. The service compares the installed `pwp` WebAssembly SHA-256 to `480f0e8a013f5825ebe1c4d182471cd13e7a4aeca243db271d1a71fe63777d4a`. A different binary requires review and a fresh build. The game expects a round denominated in native PSI token 1.

1. Read `workRound()` or `workRound(window)` from the client. They use the pinned service's `workRound` and `workAt` methods. Only current or still-open previous rounds can accept new work.
2. Let `scope` be the raw SHA-256 of the ASCII string `coinopoly/miner/v1|session|index|account` using the lowercase hex session, zero-based decimal roll index and unsigned decimal account number. Use the challenge described above. Derive the ticket seed by SHA-256 over the prefix `powerplay/app-ticket/v1` followed by a zero byte, the raw round seed, the app account number in eight little-endian bytes, the raw scope and raw challenge digest. The round program still comes from the original round seed.
3. Each enrolled miner submits `prove({session,index,hash,window,nonce})` within the acceptance window. The game calls `pwp.proveWork`. A valid game proof may give zero native weight. For positive weight it calls `pwp.awardWork` with only the authenticated miner as recipient in that same transaction. Failure rolls back both operations. The service derives the seat from the caller. It stores one receipt per game, roll and miner. The query reports the combined slot as `shares[].index`. An exact retry returns the recorded weight without adding it again.
4. `attest` still checks every recorded proof for the separate OPLY distribution. The `winners` view reports top game scores only. The legacy `award` method returns zero on native builds and cannot change a beneficiary. If an older native installation has unallocated pooled work, settle it under its original rules before an upgrade. New and old native tickets are incompatible.
5. Use PoWeR Play to collect after a window and its following window have closed. The funded pot, accepted work across the whole round and whole-unit rounding determine payment. A miner keeps weight already credited even if a game never settles. Unsubmitted or expired proofs have no credit.

Neither project generation nor the test suite connects to a live chain or pays out real PSI.
