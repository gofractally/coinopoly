# Testing settlement in PsiDE

**The PsiDE sandbox uses disposable test tokens.** A network-targeted build uses its configured chain. The local test chain creates Alice, Bob, Carol, Door and Other with 100.0000 test PSI each. The shared sandbox also gives Alice and Bob 1,000.00 test CHIPS each. Closing the local server discards the ledger. The wallet in a normal practice game is a score display.

## Open funded games

Choose **Lobby → Funded games → Host game**, select a token, two to four seats and the amount per player. Review the full pot, token ID, issuer and payout rule. Approve the first payment to list the game. Another player selects **Review** and approves the same amount in Wallet. The chain gives the first distinct paying accounts the seats. A rejected payment, changed terms or lost race for the last seat rolls back the entire transaction.

- **While open.** A listing lasts up to one hour. Any depositor may withdraw before it fills. This closes the listing and makes every remaining deposit independently refundable. Up to 64 public tables can be waiting for players or activations. Each account can have eight unresolved paid tables. Table IDs, accounts and payments are public. The chain retains a receipt for each used ID.
- **Once full.** The host selects **Connect players**. The roster is fixed in payment order. Join the connection, select **Ready up** and **Confirm paid seat**. Activation binds the exact paid roster, token, amounts, network, commitments and game keys to one session. It never transfers another ante. The first confirmation locks the session. If players do not all confirm within five minutes, each can obtain their own refund. A disconnected player cannot restore a discarded session key.
- **Recovery.** Reopen Lobby on the same account to see paid tables, or use **Find table by ID**. After activation, retain a signed backup for settlement or dispute. Deposits stop being refundable once the funded game begins.
- **Payout.** All eligible seats divide the whole pot in proportion to final signed cash. A 2 PSI pot and balances of 1,200 and 800 credits yield 1.2 and 0.8 PSI. A sole eligible survivor receives the pot. Equal shares apply if all eligible balances are zero. Review the final amount and claim it. The dispute, forfeiture and rounding rules below apply.

## Run a private funded table in the sandbox

On the development Mac, keep `Open Cryptopoly Sandbox.command` beside `Cryptopoly-PsiDE.zip`. The launcher checks the ZIP digest, unpacks the verified build in a temporary directory and starts one local PsiDE ledger. It opens separate Alice and Bob tabs in your default browser. If the SDK moved, set `CLPSI_PSIDE_SDK` to the folder containing `native-profile.mjs`, `live.mjs` and `sdk/`.

1. Arrange the tabs side by side. In Alice's tab, click **Invite**, enter Bob's account and choose **PsiDE test wallet** as the table type. Select the token and ante per seat, then send the invitation.
2. In Bob's tab, check the account, token and stake. Choose **Join room**. Select **Ready up** in both tabs. Account invitations need no pasted codes.
3. Wait for the WebRTC and peer checks. Approve each ante separately. The confirmation shows the account, test amount, recipient and session. A refusal leaves that player's funds in their wallet. If only one player paid, the funded seat can recover its deposit after the lobby expires.
4. Take turns, then request exit from both seats. Each player can claim their allocation from the settled room. To test a dispute, start a second game and submit a signed checkpoint from one seat. The other must respond or present newer evidence before the five-minute deadline.
5. Keep the server running until both withdrawals complete. Use Ctrl+C when done. Visit the same local server at `/carol` and `/door` for two more seats. Each test account needs its own tab.

The test harness binds only to 127.0.0.1. Anyone on this computer able to use either URL can select that disposable identity. These local URLs provide no authentication. A one-time browser confirmation forwards the actual approval request from the local Tokens plugin. The launcher uses no external node, local wallet profile or live signer.

## Wallet and Contacts

Check the **issuer**, **token ID** and **decimal places** before agreeing. Different issuers can use the same name. The sandbox offers `psi` (#1, four places) and `alice.chips` (#2, two places). An ante of 2.50 CHIPS commits 250 minimum units to the signed terms. The Wallet plugin supplies the label, precision and issuer for each selected ID.

Public token metadata is available without reading balances. The optional Wallet read request covers balances, pending transfers and accepted or rejected tokens on this device. With permission, Cryptopoly lists the first 100 Wallet balances. The choice stays with the individual test identity for the session. Reading balances never authorizes a payment. Every ante gets a separate Wallet prompt.

For a named invitation, the Home client looks up the exact registered account spelling with `host::account_of`. The account number must match the peer identity. Game nicknames cannot substitute for account names. In Home, `contacts.pick` returns one account the player chose. `contacts.suggest` opens Contacts to review an encountered player's account and edit its nickname or decline. A successful result may mean the contact already existed. Cryptopoly never receives the address book.

The pinned local lab has Wallet and no installed Contacts service. Preview contact approvals use disposable test entries, separate from the device's Contacts app. The compiled Home client uses the native Contacts plugin when installed. Saving a contact does not fund a seat.

## Build and reproduce

Use the PsiDE kit with the `service-v1` Cargo profile and a recent Node.js (22.13+). From the source folder, set `CLPSI_PSIDE_SDK` to the absolute path of the matching prepared kit. Choose a new build directory outside the source tree.

```sh
sdk="$CLPSI_PSIDE_SDK"
node "$sdk/pside.mjs" deps check .
node "$sdk/pside.mjs" build . --out ../Cryptopoly-build
node "$sdk/pside.mjs" verify ../Cryptopoly-build --report json
node tests/escrow.mjs "$sdk" ../Cryptopoly-build
node tests/ante-chain.mjs "$sdk" ../Cryptopoly-build
node tests/lobby-chain.mjs "$sdk" ../Cryptopoly-build
node tests/accounts.mjs "$sdk" ../Cryptopoly-build
node tests/token.mjs "$sdk" ../Cryptopoly-build
node tests/cpl.mjs "$sdk" ../Cryptopoly-build
node tools/sandbox.mjs "$sdk" ../Cryptopoly-build
```

Visit `http://127.0.0.1:4873/alice` and `http://127.0.0.1:4873/bob`. Pass another port as the last argument if needed. The sandbox loads services and schemas from the build directory, then uses PsiDE's preview compiler for the current UI. Restart it to see page changes. Rebuild the release after changing a Rust component. The browser IDE can open this same folder or the extracted `source/` tree from the release. Check the compiled actions in Application → Services → @cryptopoly → API docs.

In the updated editor, build the project, choose **Reset → Reset + CHIPS**, then **Peer → @bob** while signed in as Alice. Reset starts a fresh disposable ledger. Use the same invitation steps above. With Chrome and Playwright Core, run `node tests/pside-peer.mjs "$sdk"` to exercise two real previews. The test instruments a temporary source copy to find controls inside the isolated frames. It uses browser clicks to check balance permission, an invitation, consent, chat, a test contact, both Wallet approvals and the first signed roll. Set `CRYPTOPOLY_SCREENSHOTS` to an existing directory to save the steps.

The integration test executes the compiled action and query services and the Home client with the pinned local Tokens, Transact and verify-r1 services. It advances the test chain's block clock to check both boundaries of the 300-second window. It checks declined payments, duplicate-deposit rollback, forged or stale checkpoint rejection, later evidence, exit consent, non-response, failed lobbies, withdrawals, rounding and conservation. To include two real WebRTC browsers, run `node tests/protocol-browser.mjs "$sdk" ../Cryptopoly-build` with Chrome and `playwright-core` available.

## Funded tables

- Each wallet authorizes an ordered roster of two to four seats. Each seat includes its account number, ephemeral signing key and salted hash-chain commitment. The service derives the table ID from the entire ordered set of terms and a fresh nonce. It uses the chain ID from the native block context.
- Before opening a wallet request the game requires WebRTC readiness. The chain checks deposits and signed evidence. It cannot observe a peer connection or prove that a player stayed online.
- For a private room, the Home plugin composes one transaction containing `cryptopoly.prepare`, the wallet-approved `tokens.transfer` and `cryptopoly.join`. The service checks sender, token, amount, both addresses, transfer flags, terms, empty data, memo and action adjacency. Each seat can pay once. A failure rolls back the transaction. A direct transfer outside this workflow creates no game credit.
- Token 1 must be native PSI from the PSI issuer with precision four. The service accepts other token IDs when the issuer has irrevocably disabled recall, freezing, cancellation and proxy controls. Cancelled tokens are rejected. The sole proxy exception is the exact game-issued CPL token described below. The service checks the asset again during deposit and withdrawal.
- `tests/accounts.mjs` checks account resolution, mismatched contact rejection, Wallet grants and a complete test CHIPS payment, signed settlement and withdrawal through the compiled client. On an independent disposable chain, `tests/token.mjs` checks unsupported assets, missing and mismatched payments, rollback and withdrawals directly against the compiled service.
- A private table begins on the last deposit. If a lobby stays incomplete for 300 seconds after its first payment, anyone may cancel it and each funded seat may claim its own ante.
- Every move yields a checkpoint signed by every participant. The client verifies game transitions, successive seed reveals, resulting dice and signatures when replaying the exported transcript. The service verifies the compact certificate, the bound roster, credit limits and strictly increasing sequence. It trusts the unanimous signers for the underlying board transition. The project uses `verify-r1.verifySys` directly from the action service.
- A unanimously signed exit settles immediately. Otherwise a participant uses `submit` with the most recent certificate or `respond` to open a claim with equal starting credits before any proof exists. The submitter confirms that claim. The other players use `confirm(session, sequence, hash)` to accept exactly the displayed claim or submit newer evidence. Each newer submission clears older confirmations and resets the five-minute window. A confirmation alone never extends it. Unconfirmed seats at expiry are abandoned and forfeit their shares.
- The block timestamp is authoritative. At or after the deadline no evidence or response is accepted. Anyone can then call `finalize` to record the frozen result. A transaction is required because the chain has no background job for this game.
- The entire pot, including the bank's share and forfeited amounts, is split by the eligible seats' signed cash balances. If every eligible balance is zero they share equally. Integer division uses largest remainders, with lower seat index first on ties. Each eligible seat calls `claim` once to receive its allocation. Ordinary tokens require automatic acceptance at the destination. CPL uses a beneficiary inbox. A failed withdrawal leaves its allocation claimable.

## Free games and CPL

Free enrollment uses a separate action, `enroll(terms, rounds)`. The wire values `token = 0` and `ante = "100000"` identify a nominal pool of 1,000.00 CPL per seat. No wallet payment is made. Opening the token, accepting it, joining a room and practicing with bots all grant zero CPL. A funded game using the actual CPL ID only redistributes its deposits.

Two to four different accounts must enroll matching terms and a schedule of 1–32 rounds. A complete game needs one distinct post-roll state hash and one work proof for every scheduled turn, in roster order. Every seat must sign the same completion certificate. An early exit, failed lobby, incomplete match or dispute cannot create free CPL. The game only offers rewards to multiplayer participants. The service authenticates accounts, signatures and work. It cannot prove separate human control or independently reconstruct an honest match from the hashes. Colluding account owners could sign fabricated states and perform the required work.

The service verifies the disposable lab's proofs in batches of eight. Resubmitting the same certificate resumes verification. Only a fully verified certificate can settle the table. The final cash balances determine the split of the nominal pool by the same remainder rule as a funded table. Each player can claim their allocation once. Free CPL is issued from the native unissued supply directly into the player's beneficiary inbox at claim time. It never uses another game's escrow. A pending claim is absent from the leaderboard until issued.

### Wallet and leaderboard

- `openCpl` initializes `cryptopoly.cpl` under issuer `@cryptopoly` with two decimals, display name CPL and a chain-assigned token ID. The browser's `acceptCpl()` initializes it if needed and requests Wallet acceptance. A new acceptance starts in Ask mode. It does not authorize outgoing payments.
- `sendCpl(user, amount)` requests a Wallet transfer to the recipient's CPL inbox. A player can receive before accepting the token. The native address uses trustee `cryptopoly`, beneficiary equal to the recipient, kind 16 and tag zero. Only the beneficiary can withdraw. `cplInbox()` reports the amount and `collectCpl()` requests its withdrawal to the wallet. The game claim requests withdrawal of the exact payout in the same transaction as delivery. Unrelated gifts remain untouched. A declined approval leaves the underlying claim available.
- The local VM shows the bundled game icon. It lacks the native Files service. A network supporting Files can store the exact `assets/cpl.png` content under `bafkreiet2dzckyfudn2bxf2ymvo2c6mujh4vteibd5m2funzxxerz4yw54` and then invoke `iconCpl`. The service fixes the content ID and calls Tokens' `setIcon`. Callers cannot substitute another image.
- The Tokens service invokes `onTransfer` for CPL. Only Tokens can invoke the hook, and the game checks the exact issuer-bound token ID. It rejects `@ex` as sender, receiving trustee or receiving beneficiary. Other assets never use this filter. The hook always leaves authorization to Tokens. Failed transfers roll back the index changes too.
- The index counts native balances by beneficiary across wallets, inboxes and custody addresses. A transfer awaiting acceptance counts for its named beneficiary until cancelled or reversed. A change of trustee for the same beneficiary leaves the rank unchanged. Burns reduce totals. The game treasury, including escrowed antes, is excluded. Zero rows are removed.
- `leaderboard(after = "", first = 25)` returns `rows`, `next` and the caller's `me` row. Each row gives `user`, numeric `account`, integer `units` and decimal `balance` as strings. It sorts descending by units and ascending by numeric account for ties. Pass the previous `next` cursor to continue, at most 100 rows per page. Balances can change between requests.
- The native transfer proxy requires a token with issuer powers. CPL uses only the transfer proxy and public beneficiary visibility. The game offers no arbitrary issuer debits, freeze or cancellation actions. Review the issuer's upgrade authorities as well as the code. Other tokens named CPL receive no exception to the standard asset checks.

`tests/cpl.mjs` exercises two and four enrolled accounts, partial verification, invalid work, tied winners, one-time issuance, transfers, custody, withdrawals, ranking and escrow isolation. The public vectors in `tests/cpl-vectors.mjs` use test certificates and actual work shares over synthetic state hashes.

## Wire format

All hashes and keys below are lowercase hexadecimal. Account IDs and token quantities use unsigned decimal strings. Message digests use SHA-256 of the UTF-8 text shown below, without a newline. Lists use commas in seat order.

```text
cryptopoly/session/v1|network|accounts|token|ante|keys|commitments|nonce
cryptopoly/v1|session|sequence|hash|balances|closing
cryptopoly/completed/v1|session|rounds|hash|balances|rolls|windows|nonces
```

Each seat signs the second message with ECDSA P-256 and SHA-256. The canonical signature contains 64 bytes of raw r and low s. Keys are compressed 33-byte points. The final flag is 1 for exit and 0 otherwise. The browser adapter maps the proof's `final` field to `closing`. Sequence zero is reserved for the equal starting balances.

For a free completion the seats also sign the third message with the same signature conventions. The last three lists are in turn order. The roller is seat `index % seatCount`, starting at index zero. Its work challenge is SHA-256 of the following UTF-8 bytes.

```text
cryptopoly/power/v1|session|postRollHash|index|account
```

The 64-bit nonce has the index in the high eight bits, the first four challenge bytes in big-endian order in the next 32 bits, and a 24-bit search counter. The PoWer Play ticket uses the roller's numeric account. The game requires ten leading zero bits, about 1,024 attempts on average. This calibrates work per roll. Elapsed time varies with hardware and luck.

The disposable ledger uses 420-second windows measured from chain time, a fixed ticket difficulty of 14 and a synthetic seed equal to SHA-256 of `cryptopoly/pwp/fixture/v1|network|window`. The service runs the reference computation in `services/power.rs`. No fixture share is submitted for native PSI.

## Before use outside the sandbox

`shared/cryptopoly_types.rs` pins `ALLOWED_NETWORK` to `PSIDE_FIXTURE`. Both the Rust service and the plugin enforce the pin. The browser checks `info().sandbox` separately. Never point the test harness at real users. A live deployment needs reviewed account authorities for the escrow, a verified chain and asset policy, deployed action and query services, fresh wallet integration and independent review of the signing and settlement rules. The network pin alone is insufficient.

Plan for durable evidence storage and deadline monitoring before relying on a five-minute window. The test environment assumes reachable peers and a user who can respond during a dispute. A participant may disconnect or withhold a reveal before a new checkpoint is signed. In that case only previously signed progress can be enforced. Losing contact or missing the deadline can forfeit an otherwise valid position. The design has no automatic adjudication of who caused a disconnect.

## Generate a chain-specific project for review

Keep the original folder intact. Set `CHAIN_ID` to the destination network's independently confirmed 64-digit hexadecimal ID. Choose a new sibling folder with an existing parent. The generator rejects an existing destination, the fixture ID, the practice ID, symbolic links and a destination inside the source tree.

```sh
node tools/target-network.mjs --chain-id "$CHAIN_ID" --out ../Cryptopoly-network
node "$CLPSI_PSIDE_SDK/pside.mjs" build ../Cryptopoly-network --out ../Cryptopoly-network-build
node "$CLPSI_PSIDE_SDK/pside.mjs" verify ../Cryptopoly-network-build
node tests/network-target.mjs "$CLPSI_PSIDE_SDK" ../Cryptopoly-network-build
```

The first command writes an independent source tree with updated Rust and browser network constants, wallet disclosure labels and review metadata. The final check runs the generated build in the mismatched local test environment and verifies that no Wallet request or asset movement occurs. The build includes `@cryptopoly`, its `@cryptopoly+1` query service and the Home client plugin. The game, Home plugin and escrow service all enforce their own network checks. The Home plugin checks its host's chain before opening Wallet. Installing only the page would leave the ledger unavailable. Verify that all service authorities, dependency schemas, token policies and network-specific approval screens have been reviewed before considering a service installation.

A successful rebuild verifies the files. It cannot confirm that the selected chain exists, its contracts are compatible, its token has transferable value or the application is ready for real-money play. The source release includes no chain credentials, deployment step or automatic instruction to publish. Run fixture tests against the original project. A generated build correctly refuses the fixture's payment requests.

For the editor's interactive check, choose **Test UI** or run `node tests/pside-home.mjs "$CLPSI_PSIDE_SDK" ../Cryptopoly-build` with Chrome and Playwright Core. It reads the compiled client plugin as Alice and Bob, imports the source, runs the editor build and exercises the same 16 Home steps. The browser check confirms the initial test balance and account switch through the editor controls. Some Playwright versions inject a service-worker registration override into sandboxed frames when launched with worker blocking. That override can raise an unrelated browser error in the stock command wrapper. The supplied browser check restricts HTTP traffic to the local editor and uses Chromium's default worker policy.

## Optional native PoWer Play integration

A chain-specific build disables reward games unless explicitly enabled at generation. A network with the reviewed PoWer Play extension can be targeted separately for integration testing.

```sh
node tools/target-network.mjs --chain-id "$CHAIN_ID" --power-play --out ../Cryptopoly-work
node "$CLPSI_PSIDE_SDK/pside.mjs" deps check ../Cryptopoly-work --source ../Cryptopoly-work
node "$CLPSI_PSIDE_SDK/pside.mjs" build ../Cryptopoly-work --out ../Cryptopoly-work-build
node tests/network-target.mjs "$CLPSI_PSIDE_SDK" ../Cryptopoly-work-build
```

This adds the supplied `deps/pwp/contract.json` schema and enables the native work path in the game and service. The offline dependency check compares local schemas only. The integration needs the reviewed `PowerPlay.psi` service on that network. The service compares the installed `pwp` WebAssembly SHA-256 to `480f0e8a013f5825ebe1c4d182471cd13e7a4aeca243db271d1a71fe63777d4a`. A different binary requires review and a fresh build. The game expects a round denominated in native PSI token 1.

1. Read `workRound()` or `workRound(window)` from the client. They use the pinned service's `workRound` and `workAt` methods. Only current or still-open previous rounds can accept new work.
2. Derive the app ticket seed by SHA-256 over the UTF-8 prefix `powerplay/app-ticket/v1` followed by a zero byte, the raw round seed, the app account number in eight little-endian bytes, the raw session ID and the raw challenge digest.
3. The scheduled roller submits `prove({session,index,hash,window,nonce})` while the round accepts work. The game invokes `pwp.proveWork` and records the verified share. A valid game share grants zero native weight unless it also meets the round's native difficulty.
4. The final `attest` must match every recorded share. `winners(session)` and the settled room's `winners` identify the account numbers with the highest final cash balance. Only verified free games return winners.
5. Deliver `award(session, window)` for each proved window. The service sends only those winners to `pwp.awardWork`. A tie splits the credited work. The caller cannot choose other recipients or duplicate the award. Native payouts depend on winning work, round closure and an actually funded PoWer Play pot. Winners use the native PoWer Play claim process. CPL claims remain separate.

Neither project generation nor the test suite connects to a live chain or pays out real PSI.
